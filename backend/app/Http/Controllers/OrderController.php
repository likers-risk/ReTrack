<?php

namespace App\Http\Controllers;

use App\Models\InventoryLog;
use App\Models\Notification;
use App\Models\Order;
use App\Models\Order_item;
use App\Models\Product;
use App\Models\Sale;
use App\Models\Setting;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class OrderController extends Controller
{
    public function purchaseProducts(Request $request)
    {
        try {
            $validatedData = $request->validate([
                'cart_items' => 'required|array|min:1',
                // Products must belong to this user's store
                'cart_items.*.product_id' => [
                    'required', 'uuid',
                    Rule::exists('products', 'id')->where('store_id', $request->user()->store_id),
                ],
                'cart_items.*.quantity' => 'required|numeric|gt:0|max:100000',
                'payment_method' => 'nullable|in:cash,gcash,card,other',
                // Sent by the offline queue: a unique id per sale + when it really happened
                'client_ref' => 'nullable|string|max:64',
                'sold_at' => 'nullable|date|before_or_equal:' . now()->addMinutes(10)->toDateTimeString(),
            ]);

            $user = $request->user();
            $clientRef = $validatedData['client_ref'] ?? null;
            $isOfflineSync = $clientRef !== null;

            // Already synced before? Return it instead of recording the sale twice.
            if ($clientRef && ($existing = Order::where('client_ref', $clientRef)->first())) {
                return response()->json([
                    'message' => 'This offline sale was already synced.',
                    'duplicate' => true,
                    'order' => $existing->load('orderItems.product'),
                ], Response::HTTP_OK);
            }

            $soldAt = isset($validatedData['sold_at'])
                ? Carbon::parse($validatedData['sold_at'])->setTimezone(config('app.timezone'))
                : now();
            $threshold = Setting::lowStockThreshold();

            DB::beginTransaction();

            $totalPrice = 0;
            $orderItems = [];
            $salesRecords = [];
            $lowStockNotifications = [];
            $logs = [];

            foreach ($validatedData['cart_items'] as $item) {
                $product = Product::withTrashed()->with('stocks')->findOrFail($item['product_id']);
                $quantity = ProductController::checkQuantity($item['quantity'], $product->unit, 'cart_items');
                $stockBefore = (float) ($product->stocks->quantity ?? 0);

                // Live sales can't sell more than what's in stock.
                // Offline sales already happened at the counter, so they are recorded anyway.
                if (!$isOfflineSync && $stockBefore + 0.0005 < $quantity) {
                    DB::rollBack();
                    return response()->json([
                        'message' => 'Insufficient stock for product: ' . $product->product_name
                    ], Response::HTTP_BAD_REQUEST);
                }

                // Bundle prices ("3 for ₱5") are applied here.
                $lineTotal = $product->lineTotal($quantity);
                $totalPrice += $lineTotal;

                $orderItems[] = [
                    'product_id' => $product->id,
                    'quantity' => $quantity,
                    'list_price' => $product->price,
                    'unit_cost' => $product->cost,
                    'line_total' => $lineTotal,
                    'created_at' => $soldAt,
                    'updated_at' => $soldAt,
                ];

                $salesRecords[] = [
                    'product' => $product->product_name,
                    'amount' => $lineTotal,
                    'date' => $soldAt,
                    'created_at' => $soldAt,
                    'updated_at' => $soldAt,
                ];

                $stockAfter = max(0, round($stockBefore - $quantity, 3));
                $product->stocks->update(['quantity' => $stockAfter]);

                $note = null;
                if ($isOfflineSync) {
                    $note = 'Offline sale synced';
                    if ($stockBefore < $quantity) {
                        $note .= ' (stock was only ' . Product::formatQty($stockBefore, $product->unit) . '; please recount)';
                    }
                }
                $logs[] = [$product, -$quantity, $stockAfter, $note];

                if ($stockAfter <= $threshold) {
                    $message = 'Stock of ' . $product->product_name . ' is low (only ' . Product::formatQty($stockAfter, $product->unit) . ' left).';
                    $lowStockNotifications[] = $message;
                }
            }

            $order = Order::create([
                'user_id' => $user->id,
                'total_price' => $totalPrice,
                'payment_method' => $validatedData['payment_method'] ?? 'cash',
                'client_ref' => $clientRef,
                'created_at' => $soldAt,
            ]);

            $order->orderItems()->createMany($orderItems);

            foreach ($salesRecords as $sale) {
                Sale::create($sale);
            }

            foreach ($logs as [$product, $change, $after, $note]) {
                InventoryLog::record($product, $user, 'sold', $change, $after, $note, ['created_at' => $soldAt]);
            }

            // Low-stock alerts go to everyone (Admin and Staff).
            if ($lowStockNotifications) {
                $userIds = User::where('status', 'approved')
                    ->where('store_id', $user->store_id)
                    ->pluck('id');
                foreach ($lowStockNotifications as $message) {
                    foreach ($userIds as $userId) {
                        Notification::create([
                            'user_id' => $userId,
                            'title' => 'Low stock',
                            'message' => $message,
                            'read' => false,
                        ]);
                    }
                }
            }

            DB::commit();

            return response()->json([
                'message' => 'Purchase completed successfully.',
                'order' => $order->load('orderItems.product'),
                'low_stock_notifications' => $lowStockNotifications,
            ], Response::HTTP_CREATED);
        } catch (ValidationException $e) {
            DB::rollBack();
            return response()->json([
                'message' => 'Validation failed.',
                'errors' => $e->errors()
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        } catch (\Exception $e) {
            DB::rollBack();
            report($e);
            return response()->json([
                'message' => 'An error occurred during the purchase.',
                'error' => $e->getMessage()
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }

    public function totalSales()
    {

        $totalSales = Sale::query()
            ->when(Setting::salesResetAt(), fn ($q, $at) => $q->where('date', '>=', $at))
            ->sum('amount');

        return response()->json([
            'total_sales' => round((float) $totalSales, 2),
        ]);
    }

    public function totalRevenue()
    {

        // Profit = what the customer paid - cost x quantity, for every item sold.
        // line_total includes bundle prices; older sales don't have it, so use price x quantity.
        $revenue = DB::table('order_items')
            ->join('orders', 'order_items.order_id', '=', 'orders.id')
            ->join('products', 'order_items.product_id', '=', 'products.id')
            ->where('orders.store_id', request()->user()->store_id)
            ->when(Setting::salesResetAt(), fn ($q, $at) => $q->where('orders.created_at', '>=', $at))
            ->sum(DB::raw('COALESCE(order_items.line_total, order_items.quantity * order_items.list_price) - order_items.quantity * COALESCE(order_items.unit_cost, products.cost)'));

        return response()->json([
            'revenue' => round((float) $revenue, 2),
        ]);
    }
}
