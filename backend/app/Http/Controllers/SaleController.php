<?php

namespace App\Http\Controllers;

use App\Models\Sale;
use App\Models\Setting;
use Illuminate\Http\Request;

class SaleController extends Controller
{
   
    public function index(Request $request)
    {
        $query = Sale::query();

        // Optional date filter
        if ($request->has('date')) {
            $query->whereDate('date', $request->date);
        }

        // Sort by latest
        // Without a date filter, only show sales since the last "Reset totals".
        $resetAt = Setting::salesResetAt();
        if (!$request->filled('date') && $resetAt) {
            $query->where('date', '>=', $resetAt);
        }

        $sales = $query->orderBy('date', 'asc')->get();

        return response()->json(['sales' => $sales]);
    }

    // Create new sale
    public function store(Request $request)
    {
        $validated = $request->validate([
            'product' => 'required|string',
            'amount' => 'required|numeric',
            'date' => 'required|date',
        ]);

        $sale = Sale::create($validated);

        return response()->json(['sale' => $sale], 201);
    }

    // Get a single sale
    public function show($id)
    {
        $sale = Sale::findOrFail($id);
        return response()->json(['sale' => $sale]);
    }

    // Update a sale
    public function update(Request $request, $id)
    {
        $sale = Sale::findOrFail($id);

        $validated = $request->validate([
            'product' => 'sometimes|string',
            'amount' => 'sometimes|numeric',
            'date' => 'sometimes|date',
        ]);

        $sale->update($validated);

        return response()->json(['sale' => $sale]);
    }

    // Delete a sale
    public function destroy($id)
    {
        $sale = Sale::findOrFail($id);
        $sale->delete();

        return response()->json(['message' => 'Sale deleted']);
    }

    // Total sales
    public function totals()
    {
        $since = fn () => Sale::query()->when(Setting::salesResetAt(), fn ($q, $at) => $q->where('date', '>=', $at));
        $totalAmount = $since()->sum('amount');
        $todayAmount = $since()->whereDate('date', now())->sum('amount');
        $ordersCount = $since()->count();

        return response()->json([
            'total_amount' => round((float) $totalAmount, 2),
            'today_amount' => round((float) $todayAmount, 2),
            'orders_count' => $ordersCount,
        ]);
    }

    /**
     * Admin: start Total Sales / Total Revenue from zero again.
     * Nothing is deleted: older sales are still in the Sales Report.
     */
    public function resetTotals(Request $request)
    {
        Setting::setValue('sales_reset_at', now()->toDateTimeString());
        Setting::setValue('sales_reset_by', $request->user()->username);

        return response()->json([
            'message' => 'Totals reset. Sales are now counted from zero. Past sales are still in the Sales Report.',
            'sales_reset' => Setting::salesResetInfo(),
        ]);
    }

    /** Admin: undo the reset (count all sales again). */
    public function undoReset()
    {
        Setting::whereIn('key', ['sales_reset_at', 'sales_reset_by'])->delete();

        return response()->json([
            'message' => 'Reset undone. Totals include all sales again.',
            'sales_reset' => null,
        ]);
    }
}
