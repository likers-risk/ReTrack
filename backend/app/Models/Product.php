<?php

namespace App\Models;

use App\Models\Concerns\BelongsToStore;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class Product extends Model
{
    // SoftDeletes: "deleting" a product archives it, so its sales history stays in reports.
    use HasUuids, SoftDeletes, BelongsToStore;

    protected $fillable = [
        'category_id',
        'product_name',
        'barcode',
        'description',
        'supplier',
        'price',
        'cost',
        'auto_price',
        'expiration_date',
        'image',
        'unit',
        'bundle_qty',
        'bundle_price',
    ];

    /** How an item is counted and sold. */
    public const UNITS = ['pc', 'kg', 'L'];

    /** Always include these computed values when a product is sent to the frontend. */
    protected $appends = ['category_name', 'suggested_price'];

    // Always send prices as numbers (Postgres returns decimals as text).
    protected $casts = [
        'price' => 'float',
        'cost' => 'float',
        'auto_price' => 'boolean',
        'bundle_qty' => 'integer',
        'bundle_price' => 'float',
    ];

    /** Suggested Retail Price = cost + markup% (markup is set by the Admin in Settings). */
    public static function srpFor(float $cost, ?float $markup = null): float
    {
        $markup = $markup ?? Setting::markup();
        return round($cost * (1 + $markup / 100), 2);
    }

    /** Pieces must be whole numbers; kilos and liters can have decimals. */
    public function isLoose(): bool
    {
        return in_array($this->unit, ['kg', 'L'], true);
    }

    public function hasBundle(): bool
    {
        return !$this->isLoose() && $this->bundle_qty >= 2 && $this->bundle_price !== null;
    }

    /**
     * What the customer pays for this many.
     * Bundle example: 3 for ₱5, single ₱2 → 7 pieces = 2 bundles (₱10) + 1 single (₱2) = ₱12.
     */
    public function lineTotal(float $quantity): float
    {
        if ($this->hasBundle()) {
            $bundles = intdiv((int) $quantity, $this->bundle_qty);
            $singles = (int) $quantity % $this->bundle_qty;
            return round($bundles * $this->bundle_price + $singles * (float) $this->price, 2);
        }
        return round((float) $this->price * $quantity, 2);
    }

    /** "2", "1.5 kg", "0.25 L" */
    public static function formatQty(float $quantity, ?string $unit = 'pc'): string
    {
        $n = rtrim(rtrim(number_format($quantity, 3, '.', ''), '0'), '.');
        return $unit && $unit !== 'pc' ? "{$n} {$unit}" : $n;
    }

    public function getSuggestedPriceAttribute(): float
    {
        return static::srpFor((float) $this->cost);
    }

    public function getCategoryNameAttribute(): ?string
    {
        return $this->categories?->category_name;
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function categories()
    {
        return $this->belongsTo(Category::class, 'category_id');
    }

    public function stocks()
    {
        return $this->hasOne(Stock::class);
    }

    public function order_items()
    {
        return $this->hasMany(Order_item::class);
    }
}
