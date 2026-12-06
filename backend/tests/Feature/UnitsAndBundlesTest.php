<?php

namespace Tests\Feature;

use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Loose items (rice per kilo, oil per liter) and bundle prices (candy 3 for ₱5). */
class UnitsAndBundlesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $store = Store::create(['name' => 'Sari-Sari']);
        Sanctum::actingAs(User::create([
            'username' => 'admin' . uniqid(), 'email' => uniqid() . '@x.com',
            'password' => Hash::make('secret123'), 'role' => 'Admin', 'status' => 'approved', 'store_id' => $store->id,
        ]));
    }

    private function addProduct(array $data): string
    {
        return $this->post('/api/products', array_merge(['category_name' => 'Store', 'description' => ''], $data),
            ['Accept' => 'application/json'])->assertCreated()->json('product.id');
    }

    private function buy(array $items)
    {
        return $this->postJson('/api/purchase', ['cart_items' => array_map(
            fn ($id, $qty) => ['product_id' => $id, 'quantity' => $qty], array_keys($items), $items
        )]);
    }

    public function test_rice_is_sold_by_the_kilo_with_decimals(): void
    {
        $rice = $this->addProduct(['product_name' => 'Dinorado', 'unit' => 'kg', 'cost' => 50, 'price' => 58, 'quantity' => 25]);

        $this->buy([$rice => 1.5])->assertCreated()->assertJsonPath('order.total_price', 87);
        $this->getJson("/api/products/{$rice}")->assertJsonPath('stocks.quantity', 23.5)->assertJsonPath('unit', 'kg');

        $this->buy([$rice => 0.25])->assertCreated();
        $this->getJson("/api/products/{$rice}")->assertJsonPath('stocks.quantity', 23.25);

        // Profit: 1.75 kg × (58 − 50) = 14
        $this->getJson('/api/sales-revenue')->assertJson(['revenue' => 14]);
        $this->getJson('/api/total-sales')->assertJson(['total_sales' => 101.5]);

        // A new sack arrives
        $this->postJson("/api/products/{$rice}/restock", ['quantity' => 25])->assertOk()
            ->assertJsonPath('message', 'Added 25 kg to Dinorado.')
            ->assertJsonPath('product.stocks.quantity', 48.25);
    }

    public function test_cannot_sell_more_kilos_than_in_stock(): void
    {
        $rice = $this->addProduct(['product_name' => 'Jasmine', 'unit' => 'kg', 'cost' => 50, 'price' => 60, 'quantity' => 2]);
        $this->buy([$rice => 2.5])->assertStatus(400);
        $this->buy([$rice => 2])->assertCreated();
    }

    public function test_pieces_must_be_whole_numbers(): void
    {
        $soap = $this->addProduct(['product_name' => 'Soap', 'cost' => 30, 'price' => 45, 'quantity' => 10]);
        $this->buy([$soap => 1.5])->assertStatus(422);
        $this->postJson("/api/products/{$soap}/restock", ['quantity' => 2.5])->assertStatus(422);
        $this->post('/api/products', ['product_name' => 'Shampoo', 'category_name' => 'H', 'cost' => 5, 'price' => 7, 'quantity' => 3.5],
            ['Accept' => 'application/json'])->assertStatus(422);
    }

    public function test_candy_three_for_five(): void
    {
        $candy = $this->addProduct([
            'product_name' => 'Candy', 'cost' => 1, 'price' => 2, 'quantity' => 100,
            'bundle_qty' => 3, 'bundle_price' => 5,
        ]);
        $this->getJson("/api/products/{$candy}")->assertJsonPath('bundle_qty', 3)->assertJsonPath('bundle_price', 5);

        $this->buy([$candy => 1])->assertJsonPath('order.total_price', 2);   // single
        $this->buy([$candy => 3])->assertJsonPath('order.total_price', 5);   // one bundle
        $this->buy([$candy => 7])->assertJsonPath('order.total_price', 12);  // 2 bundles + 1 single

        // 11 candies sold for ₱19 at ₱1 cost → ₱8 profit
        $this->getJson('/api/total-sales')->assertJson(['total_sales' => 19]);
        $this->getJson('/api/sales-revenue')->assertJson(['revenue' => 8]);
        $this->getJson('/api/products/' . $candy)->assertJsonPath('stocks.quantity', 89);

        $this->getJson('/api/reports?from=' . now()->subDay()->toDateString() . '&to=' . now()->addDay()->toDateString())
            ->assertOk()->assertJsonPath('totals.sales', 19)->assertJsonPath('totals.profit', 8);
    }

    public function test_bundle_needs_a_price_and_is_removed_for_loose_items(): void
    {
        $this->post('/api/products', ['product_name' => 'Gum', 'category_name' => 'C', 'cost' => 1, 'price' => 2, 'quantity' => 5, 'bundle_qty' => 3],
            ['Accept' => 'application/json'])->assertStatus(422);

        $sugar = $this->addProduct(['product_name' => 'Sugar', 'unit' => 'kg', 'cost' => 70, 'price' => 80, 'quantity' => 10,
            'bundle_qty' => 3, 'bundle_price' => 200]);
        $this->getJson("/api/products/{$sugar}")->assertJsonPath('bundle_qty', null);
    }

    public function test_update_keeps_or_clears_the_bundle(): void
    {
        $candy = $this->addProduct(['product_name' => 'Mints', 'cost' => 1, 'price' => 2, 'quantity' => 50, 'bundle_qty' => 3, 'bundle_price' => 5]);
        $base = ['cost' => 1, 'price' => 2, 'stocks' => ['quantity' => 50]];

        // Not sent → kept
        $this->putJson("/api/products/{$candy}", $base)->assertOk()->assertJsonPath('product.bundle_qty', 3);
        // Sent empty → removed
        $this->putJson("/api/products/{$candy}", $base + ['bundle_qty' => null, 'bundle_price' => null])
            ->assertOk()->assertJsonPath('product.bundle_qty', null);
    }
}
