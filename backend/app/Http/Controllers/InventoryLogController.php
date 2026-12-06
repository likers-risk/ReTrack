<?php

namespace App\Http\Controllers;

use App\Models\InventoryLog;
use App\Models\Product;
use Illuminate\Http\Request;

class InventoryLogController extends Controller
{
    /** Admin: list stock changes, newest first. Optional filters: type, product_id, from, to. */
    public function index(Request $request)
    {
        $request->validate([
            'type' => 'nullable|in:added,sold,restocked,adjusted,expired,damaged,archived',
            'from' => 'nullable|date',
            'to' => 'nullable|date',
        ]);

        $query = InventoryLog::query()->orderByDesc('created_at')->orderByDesc('id');

        if ($request->filled('type')) {
            $query->where('type', $request->type);
        }
        if ($request->filled('product_id')) {
            $query->where('product_id', $request->product_id);
        }
        if ($request->filled('from')) {
            $query->whereDate('created_at', '>=', $request->from);
        }
        if ($request->filled('to')) {
            $query->whereDate('created_at', '<=', $request->to);
        }

        $logs = $query->limit(500)->get();

        // Add each product's unit (pc / kg / L) so amounts show as "1.5 kg".
        $units = Product::withTrashed()
            ->whereIn('id', $logs->pluck('product_id')->filter()->unique())
            ->pluck('unit', 'id');
        $logs->each(fn ($log) => $log->setAttribute('unit', $units[$log->product_id] ?? 'pc'));

        return response()->json(['logs' => $logs]);
    }
}
