<?php

namespace App\Models;

use App\Models\Concerns\BelongsToStore;
use Illuminate\Database\Eloquent\Model;

/**
 * Simple key/value store for store-wide settings set by the Admin.
 */
class Setting extends Model
{
    use BelongsToStore;

    protected $fillable = ['key', 'value'];

    public const DEFAULTS = [
        'markup_percent' => 20,      // SRP = cost + markup%
        'low_stock_threshold' => 5,  // alert when stock is at or below this
        'expiry_alert_days' => 30,   // alert when expiring within this many days
    ];

    public static function getValue(string $key)
    {
        $value = static::where('key', $key)->value('value');
        return $value === null ? (static::DEFAULTS[$key] ?? null) : $value;
    }

    public static function setValue(string $key, $value): void
    {
        static::updateOrCreate(['key' => $key], ['value' => (string) $value]);
    }

    /** All settings as numbers, with defaults filled in. */
    public static function allValues(): array
    {
        $stored = static::pluck('value', 'key')->all();
        $out = [];
        foreach (static::DEFAULTS as $key => $default) {
            $out[$key] = (float) ($stored[$key] ?? $default);
        }
        return $out;
    }

    /**
     * When the Admin last pressed "Reset totals" (null = never).
     * Totals and top products only count sales from this moment on; older sales stay in reports.
     */
    public static function salesResetAt(): ?\Carbon\Carbon
    {
        $value = static::where('key', 'sales_reset_at')->value('value');
        return $value ? \Carbon\Carbon::parse($value) : null;
    }

    public static function salesResetInfo(): ?array
    {
        $at = static::salesResetAt();
        if (!$at) {
            return null;
        }
        return [
            'at' => $at->toIso8601String(),
            'by' => static::where('key', 'sales_reset_by')->value('value'),
        ];
    }

    public static function markup(): float
    {
        return (float) static::getValue('markup_percent');
    }

    public static function lowStockThreshold(): int
    {
        return (int) static::getValue('low_stock_threshold');
    }

    public static function expiryAlertDays(): int
    {
        return (int) static::getValue('expiry_alert_days');
    }
}
