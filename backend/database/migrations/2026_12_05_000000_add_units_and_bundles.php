<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Loose items and bundle prices:
 * - products.unit: how the item is counted and sold (pc = piece, kg = kilo, L = liter)
 * - products.bundle_qty / bundle_price: e.g. candy "3 for ₱5" (pieces only)
 * - quantities can now have decimals (1.5 kg of rice)
 * - order_items.line_total: what the customer actually paid for that line (bundles included)
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->string('unit', 5)->default('pc');
            $table->unsignedInteger('bundle_qty')->nullable();
            $table->decimal('bundle_price', 10, 2)->nullable();
        });

        Schema::table('stocks', function (Blueprint $table) {
            $table->decimal('quantity', 12, 3)->default(0)->change();
        });

        Schema::table('order_items', function (Blueprint $table) {
            $table->decimal('quantity', 12, 3)->change();
            $table->decimal('line_total', 12, 2)->nullable();
        });

        Schema::table('inventory_logs', function (Blueprint $table) {
            $table->decimal('quantity_change', 12, 3)->default(0)->change();
            $table->decimal('quantity_after', 12, 3)->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn(['unit', 'bundle_qty', 'bundle_price']);
        });
        Schema::table('order_items', function (Blueprint $table) {
            $table->dropColumn('line_total');
        });
        // Quantities stay as decimals: turning them back into whole numbers could lose data.
    }
};
