'use client';

import Link from 'next/link';
import { ArrowRight, Package, ShoppingBag } from 'lucide-react';
import { getItemPreviewTint } from '@/lib/checkout';
import { isOrderPaymentPending } from '@/lib/orderShared';
import { useOrdersQuery } from '@/hooks/useOrders';
import { useCustomerOrdersRealtime } from '@/hooks/useRealtimeOrders';
import { useAuth } from '@/context/AuthContext';
import { useShowToast } from '@/context/ToastContext';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';

export function AccountOrdersClient() {
  const { hasHydrated, currentUser } = useAuth();
  const showToast = useShowToast();
  const ordersQuery = useOrdersQuery(currentUser?.id ?? null, hasHydrated);
  useCustomerOrdersRealtime({
    userId: currentUser?.id ?? null,
    enabled: hasHydrated && Boolean(currentUser?.id),
    onStatusUpdated: (event) => {
      showToast(`Order #${event.orderNumber} updated to ${event.statusLabel}.`);
    },
  });
  const orderHistory = ordersQuery.data?.orders ?? [];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="font-display font-extrabold text-xl text-gray-950">
          Order History
        </h2>
        <p className="text-xs sm:text-sm text-gray-600 mt-1">
          Orders placed through checkout are saved to your account automatically with full frame and lens specifications.
        </p>
      </div>

      {!hasHydrated || ordersQuery.isPending ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
          Loading your order history...
        </div>
      ) : ordersQuery.isError ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center space-y-3"
        >
          <p className="text-sm font-bold text-rose-950">
            Unable to load your order history right now
          </p>
          <button
            type="button"
            onClick={() => void ordersQuery.refetch()}
            className="px-5 py-2 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : orderHistory.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-[#E3F2F6] text-[#054A50] flex items-center justify-center mx-auto">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-display font-extrabold text-lg text-gray-950">
              No orders in your history yet
            </h3>
            <p className="text-xs sm:text-sm text-gray-600 mt-1 max-w-md mx-auto">
              Customize a pair of frames and complete the checkout flow to see your order details appear here.
            </p>
          </div>
          <Link
            href="/"
            className="inline-block px-6 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors"
          >
            Browse Eyewear Frames
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orderHistory.map((order) => {
            const totalItems = order.items.reduce((sum, i) => sum + i.quantity, 0);
            const productNames = order.items
              .map((i) => `${i.product.name}${i.quantity > 1 ? ` (×${i.quantity})` : ''}`)
              .join(', ');
            const isPaymentPending = isOrderPaymentPending(order.paymentStatus);

            return (
              <article
                key={order.orderNumber}
                className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-base text-gray-950">
                        Order #{order.orderNumber}
                      </span>
                      <span aria-hidden="true" className="text-gray-300">·</span>
                      <span className="font-semibold text-[#054A50]">
                        {order.status || 'Confirmed (Demo)'}
                      </span>
                      {isPaymentPending && (
                        <>
                          <span aria-hidden="true" className="text-gray-300">·</span>
                          <span className="font-semibold text-sky-800">
                            Payment Pending (Demo)
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-gray-500">
                      Placed {order.placedAt} · {totalItems} {totalItems === 1 ? 'item' : 'items'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    <div className="sm:text-right">
                      <span className="block text-[11px] text-gray-500">
                        {isPaymentPending ? 'Order Total' : 'Total Paid'}
                      </span>
                      <span className="font-display font-extrabold text-lg text-gray-950 tabular-nums">
                        ${order.pricing.total.toFixed(2)}
                      </span>
                    </div>
                    <Link
                      href={`/account/orders/${encodeURIComponent(order.orderNumber)}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors whitespace-nowrap"
                    >
                      <span>View Details</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                {/* Product Thumbnails & Names */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    {order.items.slice(0, 4).map((item) => {
                      const key = `${item.product.id}-${item.swatch.id}-${
                        item.customization?.configKey || item.lensOption
                      }`;
                      return (
                        <div
                          key={key}
                          className="w-20 h-14 rounded-lg bg-[#F5F9FA] border border-gray-200/70 p-2 flex items-center justify-center shrink-0"
                        >
                          <EyewearFrameSVG
                            shape={item.product.shape}
                            swatch={item.swatch}
                            lensType={getItemPreviewTint(item)}
                            variant="front"
                          />
                        </div>
                      );
                    })}
                    {order.items.length > 4 && (
                      <span className="text-xs font-semibold text-gray-500 px-2">
                        +{order.items.length - 4} more
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 text-xs text-gray-700 space-y-1">
                    <p className="font-semibold text-gray-950 flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-[#054A50] shrink-0" />
                      <span className="truncate">{productNames}</span>
                    </p>
                    <p className="text-gray-500">
                      Ship to: {order.address.city}, {order.address.state} · {order.shippingMethod.label}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
