'use client';

import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Info,
  MapPin,
  Printer,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { getItemPreviewTint } from '@/lib/checkout';
import { isLastOrderVisibleForUser } from '@/lib/customerIsolation';
import { formatStructuredPrescriptionLines } from '@/lib/lensConfig';
import { isOrderPaymentPending } from '@/lib/orderShared';
import { useLastOrderQuery, useOrderDetailQuery } from '@/hooks/useOrders';
import { useCustomerOrdersRealtime } from '@/hooks/useRealtimeOrders';
import { useAuth } from '@/context/AuthContext';
import { useShowToast } from '@/context/ToastContext';
import { EyewearThumbnail } from '@/components/ui/EyewearThumbnail';
import { resolveVariantSku } from '@/lib/productVariants';

export function OrderConfirmationPageClient({
  orderNumber,
}: {
  orderNumber?: string;
}) {
  const { hasHydrated: authHydrated, currentUser, setAuthRedirectPath } = useAuth();
  const showToast = useShowToast();
  const viewerId = currentUser?.id ?? null;

  const trimmedOrderNumber = orderNumber?.trim() || '';
  const detailQuery = useOrderDetailQuery(
    viewerId,
    trimmedOrderNumber,
    authHydrated && trimmedOrderNumber.length > 0
  );
  const lastOrderQuery = useLastOrderQuery(
    viewerId,
    authHydrated && trimmedOrderNumber.length === 0
  );

  const rawResolvedOrder = trimmedOrderNumber
    ? detailQuery.data?.order ?? null
    : lastOrderQuery.data?.order ?? null;
  const authorizedOrderNumber =
    rawResolvedOrder && isLastOrderVisibleForUser(rawResolvedOrder, viewerId)
      ? rawResolvedOrder.orderNumber
      : null;

  useCustomerOrdersRealtime({
    userId: viewerId,
    orderNumber: authorizedOrderNumber,
    enabled: authHydrated && Boolean(authorizedOrderNumber),
    onStatusUpdated: (event) => {
      showToast(`Order #${event.orderNumber} updated to ${event.statusLabel}.`);
    },
  });

  const isLoading =
    !authHydrated ||
    (trimmedOrderNumber ? detailQuery.isPending : lastOrderQuery.isPending);

  if (isLoading) {
    return (
      <section className="max-w-[820px] mx-auto px-4 lg:px-8 py-14 sm:py-20">
        <div className="rounded-2xl border border-gray-200 bg-[#F8FAFB] p-8 sm:p-12 text-center text-sm text-gray-500">
          Loading order confirmation...
        </div>
      </section>
    );
  }

  const resolvedOrder = trimmedOrderNumber
    ? detailQuery.data?.order ?? null
    : lastOrderQuery.data?.order ?? null;

  const visibleOrder =
    resolvedOrder && isLastOrderVisibleForUser(resolvedOrder, currentUser?.id)
      ? resolvedOrder
      : null;

  if (!visibleOrder) {
    return (
      <section className="max-w-[820px] mx-auto px-4 lg:px-8 py-14 sm:py-20">
        <div className="rounded-2xl border border-gray-200 bg-[#F8FAFB] p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-[#E3F2F6] text-[#054A50] flex items-center justify-center mx-auto">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-gray-950">
            {trimmedOrderNumber
              ? `Order #${trimmedOrderNumber.replace(/^#/, '').toUpperCase()} not found`
              : 'No recent order found'}
          </h1>
          <p className="text-sm text-gray-600 max-w-md mx-auto">
            {trimmedOrderNumber && !currentUser
              ? 'Sign in if this order belongs to your registered customer account, or place a new order from checkout.'
              : 'Your order confirmation details will appear here after placing a demonstration order from checkout.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {trimmedOrderNumber && !currentUser && (
              <Link
                href="/login"
                onClick={() =>
                  setAuthRedirectPath(
                    `/order-confirmation?orderNumber=${encodeURIComponent(trimmedOrderNumber)}`
                  )
                }
                className="inline-block px-6 py-3 rounded-full border border-[#054A50] text-[#054A50] bg-white text-sm font-bold hover:bg-[#F2F9FA] transition-colors"
              >
                Sign In to View Order
              </Link>
            )}
            <Link
              href="/"
              className="inline-block px-7 py-3 rounded-full bg-[#054A50] text-white text-sm font-bold hover:bg-[#03373C] transition-colors"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const order = visibleOrder;
  const isPaymentPending = isOrderPaymentPending(order.paymentStatus);

  return (
    <div className="bg-[#F8FAFB] border-t border-gray-200/80">
      <div className="max-w-[1040px] mx-auto px-4 lg:px-8 py-8 sm:py-12 space-y-6">
        {/* Confirmation Hero Card */}
        <section className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-gray-100 pb-5">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-full bg-[#EBF7F4] text-[#054A50] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#054A50]">
                  {isPaymentPending
                    ? 'Order Created — Payment Pending (Demo)'
                    : 'Demo Order Confirmed'}
                </p>
                <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-gray-950 mt-0.5">
                  Thank you, {order.contact.firstName}!
                </h1>
                <p className="text-xs sm:text-sm text-gray-600 mt-1">
                  Order <span className="font-bold text-gray-950">#{order.orderNumber}</span> · Placed {order.placedAt}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 print:hidden">
              <Link
                href={
                  currentUser
                    ? `/account/orders/${encodeURIComponent(order.orderNumber)}`
                    : '/login'
                }
                onClick={() => {
                  if (!currentUser) {
                    setAuthRedirectPath(
                      `/account/orders/${encodeURIComponent(order.orderNumber)}`
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-[#054A50]/30 bg-[#F2F9FA] text-xs font-bold text-[#054A50] hover:bg-[#E3F2F6] transition-colors"
              >
                <span>View in Account</span>
              </Link>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-gray-300 bg-white text-xs font-bold text-gray-800 hover:bg-gray-50 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Summary</span>
              </button>
              <Link
                href="/"
                className="px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors"
              >
                Continue Shopping
              </Link>
            </div>
          </div>

          {/* Explicit Payment Demo / Pending Verification Banner */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/90 px-4 py-3.5 flex items-start gap-3 text-xs text-slate-800">
            {isPaymentPending ? (
              <Clock className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-bold text-slate-950">
                {isPaymentPending
                  ? 'Payment Status: Pending Verification (Demo — No Real Charge)'
                  : 'Payment Status: Verified (Demo)'}
              </p>
              <p className="mt-0.5 text-slate-700 leading-relaxed">
                {isPaymentPending
                  ? 'Your order and custom eyewear specifications are saved on the server. Payment authorization remains pending in this demo phase—no real payment was processed and card numbers or CVV are never stored.'
                  : 'This demonstration order has been recorded. No real financial charge occurred and no card credentials were stored.'}
              </p>
            </div>
          </div>

          <div className="border-t border-gray-100 pt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Order Tracking Status
              </h2>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded bg-[#E3F2F6] text-[#054A50] text-xs font-bold">
                {order.status || 'Confirmed (Demo)'}
              </span>
            </div>
            {order.statusHistory && order.statusHistory.length > 0 && (
              <ul className="space-y-1.5 text-xs text-gray-700">
                {order.statusHistory.map((entry, idx) => (
                  <li
                    key={`${entry.status}-${entry.timestamp}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-gray-900">
                      {entry.status}
                      {entry.note ? ` — ${entry.note}` : ''}
                    </span>
                    <span className="text-gray-500">{entry.timestamp}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Shipping, Payment & Totals Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
            <h2 className="font-display font-extrabold text-base text-gray-950 flex items-center gap-2 border-b border-gray-100 pb-3">
              <MapPin className="w-4 h-4 text-[#054A50]" />
              <span>Delivery Address &amp; Contact</span>
            </h2>
            <div className="text-sm text-gray-700 space-y-1">
              <p className="font-bold text-gray-950">
                {order.contact.firstName} {order.contact.lastName}
              </p>
              <p>{order.address.street}</p>
              {order.address.apartment && <p>{order.address.apartment}</p>}
              <p>
                {order.address.city}, {order.address.state} {order.address.zipCode}
              </p>
              <p>{order.address.country}</p>
              <p className="text-xs text-gray-500 pt-2">
                {order.contact.email} · {order.contact.phone}
              </p>
            </div>

            <div className="pt-3 border-t border-gray-100 flex items-start gap-2.5 text-xs">
              <Truck className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-gray-950">{order.shippingMethod.label}</p>
                <p className="text-gray-600 mt-0.5">{order.shippingMethod.eta}</p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
            <h2 className="font-display font-extrabold text-base text-gray-950 flex items-center gap-2 border-b border-gray-100 pb-3">
              <CreditCard className="w-4 h-4 text-[#054A50]" />
              <span>Payment &amp; Order Totals</span>
            </h2>

            <div className="rounded-xl bg-[#F8FAFB] border border-gray-200/80 px-3.5 py-2.5 text-xs">
              <span className="text-gray-500 block">
                {isPaymentPending ? 'Payment Method (Pending Demo)' : 'Payment Method (Demo)'}
              </span>
              <span className="font-bold text-gray-950 mt-0.5 block">
                {order.paymentSummary.label}
              </span>
            </div>

            <div className="space-y-2 text-sm pt-1">
              <div className="flex items-center justify-between text-gray-600">
                <span>Subtotal</span>
                <span className="font-semibold text-gray-950 tabular-nums">
                  ${order.pricing.subtotal.toFixed(2)}
                </span>
              </div>
              {order.pricing.discountAmount > 0 && (
                <div className="flex items-center justify-between text-emerald-700">
                  <span>
                    Discount (
                    {order.pricing.promoCode?.startsWith('AUTO_')
                      ? 'Automatic Offer'
                      : order.pricing.promoCode}
                    )
                  </span>
                  <span className="font-semibold tabular-nums">
                    -${order.pricing.discountAmount.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-gray-600">
                <span>Shipping</span>
                <span className="font-semibold text-gray-950 tabular-nums">
                  {order.pricing.shippingCost === 0
                    ? 'FREE'
                    : `$${order.pricing.shippingCost.toFixed(2)}`}
                </span>
              </div>
              <div className="pt-3 border-t border-gray-200 flex items-baseline justify-between">
                <span className="font-display font-extrabold text-base text-gray-950">
                  {isPaymentPending ? 'Order Total (Pending Payment)' : 'Final Total'}
                </span>
                <span className="font-display font-extrabold text-2xl text-gray-950 tabular-nums">
                  ${order.pricing.total.toFixed(2)}
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Ordered Items */}
        <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
          <h2 className="font-display font-extrabold text-base text-gray-950 border-b border-gray-100 pb-3">
            Ordered Eyewear ({order.items.reduce((s, i) => s + i.quantity, 0)})
          </h2>

          <div className="divide-y divide-gray-100">
            {order.items.map((item) => {
              const unitPrice = item.unitPrice ?? item.product.price;
              const lineTotal = unitPrice * item.quantity;
              const itemKey = `${item.product.id}-${item.swatch.id}-${
                item.customization?.configKey || item.lensOption
              }`;
              return (
                <div key={itemKey} className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row gap-4">
                  <div className="w-28 h-20 rounded-xl bg-[#F5F9FA] border border-gray-200/70 p-2.5 flex items-center justify-center shrink-0 overflow-hidden">
                    <EyewearThumbnail
                      product={item.product}
                      swatch={item.swatch}
                      lensType={getItemPreviewTint(item)}
                      variant="front"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="font-bold text-base text-gray-950">
                          {item.product.name}
                        </h3>
                        <p className="text-xs text-gray-600 mt-0.5">
                          {item.swatch.name} · Qty {item.quantity} · SKU {resolveVariantSku(item.product.sku, item.swatch)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-bold text-base text-gray-950 tabular-nums">
                          ${lineTotal.toFixed(2)}
                        </span>
                        {item.quantity > 1 && (
                          <span className="block text-[11px] text-gray-500 tabular-nums">
                            ${unitPrice.toFixed(2)} each
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-gray-600 bg-[#F8FAFB] rounded-xl p-3 border border-gray-200/70">
                      <p>
                        <strong className="text-gray-800">Lens Type:</strong>{' '}
                        {item.customization
                          ? `${item.customization.usageLabel} · ${item.customization.lensTypeLabel}`
                          : item.lensOption}
                      </p>
                      <div>
                        <strong className="text-gray-800">Prescription:</strong>{' '}
                        {item.customization ? (
                          <div className="mt-0.5 space-y-0.5">
                            {formatStructuredPrescriptionLines(
                              item.customization.prescriptionData,
                              item.customization.prescriptionSummary
                            ).map((line) => (
                              <p key={line}>{line}</p>
                            ))}
                          </div>
                        ) : (
                          'Non-prescription / Standard'
                        )}
                      </div>
                      {item.customization && (
                        <>
                          <p>
                            <strong className="text-gray-800">Lens Material:</strong>{' '}
                            {item.customization.lensIndexLabel}
                          </p>
                          <p>
                            <strong className="text-gray-800">Coating:</strong>{' '}
                            {item.customization.coatingLabel}
                          </p>
                          {item.customization.enhancementsSummary.length > 0 && (
                            <p className="sm:col-span-2">
                              <strong className="text-gray-800">Enhancements &amp; Add-ons:</strong>{' '}
                              {item.customization.enhancementsSummary.join(' · ')}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
