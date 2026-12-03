<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Product photos: saved permanently on Cloudinary when CLOUDINARY_URL is set,
 * and on the local disk otherwise (laptop). Cloudinary is simulated with Http::fake().
 */
class PhotoStorageTest extends TestCase
{
    use RefreshDatabase;

    private const CLOUD = 'cloudinary://111222333444555:s3cr3tValue@demo-cloud';

    protected function setUp(): void
    {
        parent::setUp();
        $store = Store::create(['name' => 'Photo Store']);
        Sanctum::actingAs(User::create([
            'username' => 'owner', 'email' => 'o@example.com', 'password' => Hash::make('secret123'),
            'role' => 'Admin', 'status' => 'approved', 'store_id' => $store->id,
        ]));
    }

    private function addProduct(array $extra = [])
    {
        return $this->post('/api/products', array_merge([
            'product_name' => 'Coke 1.5L', 'category_name' => 'Drinks',
            'cost' => 60, 'price' => 75, 'quantity' => 12,
            'image' => UploadedFile::fake()->image('coke.jpg', 400, 400),
        ], $extra), ['Accept' => 'application/json']);
    }

    public function test_photo_goes_to_cloudinary_and_the_full_address_is_saved(): void
    {
        config(['services.cloudinary.url' => self::CLOUD]);
        Http::fake([
            'api.cloudinary.com/*' => Http::response([
                'secure_url' => 'https://res.cloudinary.com/demo-cloud/image/upload/v1/retrack/images/abc.jpg',
            ]),
        ]);

        $this->addProduct()->assertCreated();

        $product = Product::first();
        $this->assertSame('https://res.cloudinary.com/demo-cloud/image/upload/v1/retrack/images/abc.jpg', $product->image);
        $this->getJson('/api/products')->assertJsonPath('products.0.image_url', $product->image);

        Http::assertSent(function ($request) {
            if ($request->url() !== 'https://api.cloudinary.com/v1_1/demo-cloud/image/upload') {
                return false;
            }
            $fields = collect($request->data())->pluck('contents', 'name');
            // Cloudinary's rule: sha1("folder=...&timestamp=..." + API secret)
            $expected = sha1("folder=retrack/images&timestamp={$fields['timestamp']}" . 's3cr3tValue');
            return $fields['api_key'] === '111222333444555'
                && $fields['folder'] === 'retrack/images'
                && $fields['signature'] === $expected
                && !str_contains(json_encode($fields->except('file')), 's3cr3tValue'); // secret never sent
        });
    }

    public function test_replacing_a_photo_on_update_uses_cloudinary_too(): void
    {
        Storage::fake('public');
        $this->addProduct()->assertCreated(); // first photo saved locally (no Cloudinary yet)
        $product = Product::first();
        $this->assertStringStartsWith('images/', $product->image);

        config(['services.cloudinary.url' => self::CLOUD]);
        Http::fake(['api.cloudinary.com/*' => Http::response(['secure_url' => 'https://res.cloudinary.com/demo-cloud/new.jpg'])]);

        $this->post("/api/products/{$product->id}", [
            '_method' => 'PUT', 'product_name' => 'Coke 1.5L', 'category_name' => 'Drinks',
            'cost' => 60, 'price' => 75, 'stocks' => ['quantity' => 12],
            'image' => UploadedFile::fake()->image('new.jpg'),
        ], ['Accept' => 'application/json'])->assertOk();

        $this->assertSame('https://res.cloudinary.com/demo-cloud/new.jpg', $product->fresh()->image);
    }

    public function test_without_cloudinary_photos_are_saved_on_the_local_disk(): void
    {
        Storage::fake('public');
        config(['services.cloudinary.url' => null]);
        Http::fake();

        $this->addProduct()->assertCreated();

        $path = Product::first()->image;
        $this->assertStringStartsWith('images/', $path);
        Storage::disk('public')->assertExists($path);
        $this->getJson('/api/products')->assertJsonPath('products.0.image_url', asset('storage/' . $path));
        Http::assertNothingSent();
    }

    public function test_if_cloudinary_fails_nothing_is_saved_and_a_clear_message_is_shown(): void
    {
        config(['services.cloudinary.url' => self::CLOUD]);
        Http::fake(['api.cloudinary.com/*' => Http::response(['error' => ['message' => 'Invalid Signature']], 401)]);

        $this->addProduct()
            ->assertStatus(502)
            ->assertJson(['message' => 'Could not save the photo right now. Please try again, or save without a photo.']);

        $this->assertSame(0, Product::count());
    }

    public function test_products_without_a_photo_do_not_contact_cloudinary(): void
    {
        config(['services.cloudinary.url' => self::CLOUD]);
        Http::fake();

        $this->addProduct(['image' => null])->assertCreated();

        $this->assertNull(Product::first()->image);
        Http::assertNothingSent();
    }

    public function test_profile_photo_also_goes_to_cloudinary(): void
    {
        config(['services.cloudinary.url' => self::CLOUD]);
        Http::fake(['api.cloudinary.com/*' => Http::response(['secure_url' => 'https://res.cloudinary.com/demo-cloud/me.jpg'])]);

        $this->post('/api/edit-profile', [
            'username' => 'owner', 'email' => 'o@example.com',
            'image' => UploadedFile::fake()->image('me.jpg'),
        ], ['Accept' => 'application/json'])->assertSuccessful();

        $this->assertSame('https://res.cloudinary.com/demo-cloud/me.jpg', User::first()->image);
    }
}
