<?php

namespace Tests\Feature;

use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** "Reset totals" on the Sales page: totals start from zero, but no sale is deleted. */
class SalesResetTest extends TestCase
{
    use RefreshDatabase;

    private function user(string $role, Store $store): User
    {
        return User::create([
            'username' => strtolower($role) . uniqid(), 'email' => uniqid() . '@x.com',
            'password' => Hash::make('secret123'), 'role' => $role, 'status' => 'approved', 'store_id' => $store->id,
        ]);
    }

    private function sell(string $productId, int $qty): void
    {
        $this->postJson('/api/purchase', ['cart_items' => [['product_id' => $productId, 'quantity' => $qty]]])->assertCreated();
    }

    public function test_reset_starts_totals_from_zero_and_keeps_history(): void
    {
        Http::fake();
        $store = Store::create(['name' => 'A']);
        $admin = $this->user('Admin', $store);
        Sanctum::actingAs($admin);

        $id = $this->post('/api/products', ['product_name' => 'Soap', 'category_name' => 'H', 'cost' => 30, 'price' => 50, 'quantity' => 100],
            ['Accept' => 'application/json'])->json('product.id');
        $this->sell($id, 2); // ₱100 sales, ₱40 profit

        $this->getJson('/api/total-sales')->assertJson(['total_sales' => 100]);
        $this->getJson('/api/sales-revenue')->assertJson(['revenue' => 40]);

        $this->travel(1)->minutes();
        $this->postJson('/api/sales/reset')->assertOk()->assertJsonPath('sales_reset.by', $admin->username);

        // Everything starts from zero...
        $this->getJson('/api/total-sales')->assertJson(['total_sales' => 0]);
        $this->getJson('/api/sales-revenue')->assertJson(['revenue' => 0]);
        $this->getJson('/api/sales/totals')->assertJson(['total_amount' => 0, 'orders_count' => 0]);
        $this->getJson('/api/sales')->assertJsonCount(0, 'sales');
        $this->getJson('/api/top-products')->assertJsonCount(0, 'top_products');

        // ...new sales count normally...
        $this->travel(1)->minutes();
        $this->sell($id, 1); // ₱50 sales, ₱20 profit
        $this->getJson('/api/total-sales')->assertJson(['total_sales' => 50]);
        $this->getJson('/api/sales-revenue')->assertJson(['revenue' => 20]);
        $this->getJson('/api/sales')->assertJsonCount(1, 'sales');

        // ...and nothing was deleted: the report still has all of it.
        $this->getJson('/api/reports?from=' . now()->subDay()->toDateString() . '&to=' . now()->toDateString())
            ->assertJsonPath('totals.sales', 150)->assertJsonPath('totals.profit', 60);
        $this->assertDatabaseCount('sales', 2);
        $this->assertDatabaseCount('orders', 2);

        // Stock is unchanged by the reset: 100 - 2 - 1
        $this->getJson("/api/products/{$id}")->assertJsonPath('stocks.quantity', 97);

        // Undo: all sales count again.
        $this->deleteJson('/api/sales/reset')->assertOk();
        $this->getJson('/api/total-sales')->assertJson(['total_sales' => 150]);
        $this->getJson('/api/sales-revenue')->assertJson(['revenue' => 60]);
        $this->getJson('/api/settings')->assertJson(['sales_reset' => null]);
    }

    public function test_staff_cannot_reset(): void
    {
        $store = Store::create(['name' => 'A']);
        Sanctum::actingAs($this->user('Staff', $store));
        $this->postJson('/api/sales/reset')->assertForbidden();
        $this->deleteJson('/api/sales/reset')->assertForbidden();
    }

    public function test_reset_in_one_store_does_not_affect_another(): void
    {
        Http::fake();
        $storeA = Store::create(['name' => 'A']);
        $storeB = Store::create(['name' => 'B']);

        $adminB = $this->user('Admin', $storeB);
        Sanctum::actingAs($adminB);
        $id = $this->post('/api/products', ['product_name' => 'Rice', 'category_name' => 'F', 'cost' => 40, 'price' => 50, 'quantity' => 10],
            ['Accept' => 'application/json'])->json('product.id');
        $this->sell($id, 3);

        Sanctum::actingAs($this->user('Admin', $storeA));
        $this->travel(1)->minutes();
        $this->postJson('/api/sales/reset')->assertOk();

        Sanctum::actingAs($adminB);
        $this->getJson('/api/total-sales')->assertJson(['total_sales' => 150]);
        $this->getJson('/api/settings')->assertJson(['sales_reset' => null]);
    }
}
