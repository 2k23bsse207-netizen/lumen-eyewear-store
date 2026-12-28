'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  Clock,
  CreditCard,
  Info,
  MapPin,
  Package,
  Printer,
  Truck,
} from 'lucide-react';
import { getItemPreviewTint } from '@/lib/checkout';
import { formatStructuredPrescriptionLines } from '@/lib/lensConfig';
import { isOrderPaymentPending } from '@/lib/orderShared';
import { useOrderDetailQuery } from '@/hooks/useOrders';
import { useCustomerOrdersRealtime } from '@/hooks/useRealtimeOrders';
import { useAuth } from '@/context/AuthContext';
import { useShowToast } from '@/context/ToastContext';
import { EyewearThumbnail } from '@/components/ui/EyewearThumbnail';
import { resolveVariantSku } from '@/lib/productVariants';

export function AccountOrderDetailClient({ orderId }: { orderId: string }) {
  const { hasHydrated, currentUser } = useAuth();
  const showToast = useShowToast();
  const detailQuery = useOrderDetailQuery(
    currentUser?.id ?? null,
    orderId,
    hasHydrated
  );
  const loadedOrderNumber = detailQuery.data?.order?.orderNumber ?? null;
  useCustomerOrdersRealtime({
    userId: currentUser?.id ?? null,
    orderNumber: loadedOrderNumber,
    enabled: hasHydrated && Boolean(loadedOrderNumber),
    onStatusUpdated: (event) => {
      showToast(`Order #${event.orderNumber} updated to ${event.statusLabel}.`);
    },
  });

  if (!hasHydrated || detailQuery.isPending) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
        Loading order details...
      </div>
    );
  }

  const order = detailQuery.data?.order ?? null;

  if (!order) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center space-y-4">
        <Package className="w-10 h-10 text-gray-300 mx-auto" />
        <div>
          <h2 className="font-display font-extrabold text-xl text-gray-950">
            Order #{orderId} not found
          </h2>
          <p className="text-xs sm:text-sm text-gray-600 mt-1">
            This order could not be found in your account order history.
          </p>
        </div>
        <Link
          href="/account/orders"
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Order History</span>
        </Link>
      </div>
    );
  }

  const totalCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const isPaymentPending = isOrderPaymentPending(order.paymentStatus);

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-gray-100 pb-4">
          <div>
            <Link
              href="/account/orders"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#054A50] hover:underline mb-2 print:hidden"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Order History</span>
            </Link>
            <h2 className="font-display font-extrabold text-2xl text-gray-950">
              Order #{order.orderNumber}
            </h2>
            <p className="text-xs sm:text-sm text-gray-600 mt-0.5">
              Placed {order.placedAt} · {order.status || 'Confirmed (Demo)'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-gray-300 bg-white text-xs font-bold text-gray-800 hover:bg-gray-50 transition-colors cursor-pointer print:hidden"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Order Summary</span>
          </button>
        </div>

        <div className="rounded-xl border border-sky-200 bg-sky-50/90 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-800">
          {isPaymentPending ? (
            <Clock className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-bold text-slate-950">
              {isPaymentPending
                ? `Payment Status: Pending Verification (${order.paymentSummary.label})`
                : `Payment Status: ${order.paymentSummary.label}`}
            </p>
            <p className="mt-0.5 text-slate-700">
              {isPaymentPending
                ? 'This order record is persisted with payment authorization pending in this demo workflow. No real charge occurred and no card credentials are stored.'
                : 'This order was placed using the demonstration checkout. No real financial charge occurred.'}
            </p>
          </div>
        </div>

        {order.statusHistory && order.statusHistory.length > 0 && (
          <div className="border-t border-gray-100 pt-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
              Order Activity
            </h3>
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
          </div>
        )}
      </section>

      {/* Eyewear Line Items */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
        <h3 className="font-display font-extrabold text-base text-gray-950 border-b border-gray-100 pb-3">
          Items in Order ({totalCount})
        </h3>

        <div className="divide-y divide-gray-100">
          {order.items.map((item) => {
            const unitPrice = item.unitPrice ?? item.product.price;
            const lineTotal = unitPrice * item.quantity;
            const itemKey = `${item.product.id}-${item.swatch.id}-${
              item.customization?.configKey || item.lensOption
            }`;

            return (
              <div
                key={itemKey}
                className="py-5 first:pt-1 last:pb-0 flex flex-col sm:flex-row gap-4"
              >
                <div className="w-28 h-20 rounded-xl bg-[#F5F9FA] border border-gray-200/70 p-2.5 flex items-center justify-center shrink-0 overflow-hidden">
                  <EyewearThumbnail
                    product={item.product}
                    swatch={item.swatch}
                    lensType={getItemPreviewTint(item)}
                    variant="front"
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h4 className="font-bold text-base text-gray-950">
                        {item.product.name}
                      </h4>
                      <p className="text-xs text-gray-600 mt-0.5 flex items-center gap-1.5">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full border border-gray-300"
                          style={{ backgroundColor: item.swatch.hex }}
                          aria-hidden="true"
                        />
                        <span>
                          {item.swatch.name} · Qty {item.quantity} · SKU {resolveVariantSku(item.product.sku, item.swatch)}
                        </span>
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-gray-600 bg-[#F8FAFB] rounded-xl p-3.5 border border-gray-200/70">
                    <p>
                      <strong className="text-gray-800">Lens Type:</strong>{' '}
                      {item.customization
                        ? `${item.customization.usageLabel} · ${item.customization.lensTypeLabel}`
                        : item.lensOption}
                    </p>
                    <div>
                      <strong className="text-gray-800">Prescription Status:</strong>{' '}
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
                        'Non-prescription / Frame Standard'
                      )}
                    </div>
                    <p>
                      <strong className="text-gray-800">Lens Material:</strong>{' '}
                      {item.customization
                        ? item.customization.lensIndexLabel
                        : '1.57 Standard Mid-Index'}
                    </p>
                    <p>
                      <strong className="text-gray-800">Coatings:</strong>{' '}
                      {item.customization
                        ? item.customization.coatingLabel
                        : 'Anti-Scratch & UV400'}
                    </p>
                    {item.customization &&
                      item.customization.enhancementsSummary.length > 0 && (
                        <p className="sm:col-span-2">
                          <strong className="text-gray-800">Add-Ons &amp; Engraving:</strong>{' '}
                          {item.customization.enhancementsSummary.join(' · ')}
                        </p>
                      )}
                  </div>

                  {item.customization && item.customization.breakdown.length > 0 && (
                    <div className="text-[11px] text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
                      {item.customization.breakdown.map((b) => (
                        <span key={b.label} className="tabular-nums">
                          {b.label}:{' '}
                          <strong className="text-gray-700">
                            {b.price === 0 ? 'Included' : `$${b.price.toFixed(2)}`}
                          </strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Shipping & Totals */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
          <h3 className="font-display font-extrabold text-base text-gray-950 flex items-center gap-2 border-b border-gray-100 pb-3">
            <MapPin className="w-4 h-4 text-[#054A50]" />
            <span>Shipping Address &amp; Method</span>
          </h3>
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
            <p className="text-xs text-gray-500 pt-1">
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
          <h3 className="font-display font-extrabold text-base text-gray-950 flex items-center gap-2 border-b border-gray-100 pb-3">
            <CreditCard className="w-4 h-4 text-[#054A50]" />
            <span>Payment &amp; Pricing Summary</span>
          </h3>
          <div className="space-y-2 text-sm">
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
                {isPaymentPending ? 'Order Total (Pending Payment)' : 'Total Paid (Demo)'}
              </span>
              <span className="font-display font-extrabold text-2xl text-gray-950 tabular-nums">
                ${order.pricing.total.toFixed(2)}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
