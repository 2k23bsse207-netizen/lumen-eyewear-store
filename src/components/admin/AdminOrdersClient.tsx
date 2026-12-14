'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CreditCard,
  Eye,
  MapPin,
  Package,
  Search,
  Truck,
} from 'lucide-react';
import {
  getStatusBadgeStyle,
  ORDER_STATUS_OPTIONS,
} from '@/lib/adminAnalytics';
import { getItemPreviewTint } from '@/lib/checkout';
import { formatStructuredPrescriptionLines } from '@/lib/lensConfig';
import type { OrderStatusLabel } from '@/types/eyewear';
import { useAdmin } from '@/context/AdminContext';
import { useStore } from '@/context/StoreContext';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';

type DateFilter = 'all' | 'today' | '7d' | '30d';

function parseOrderDate(placedAt: string): Date | null {
  const parsed = new Date(placedAt);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function AdminOrdersClient() {
  const { inspectOrderNumber, setInspectOrderNumber } = useAdmin();
  const { allOrders: orders, updateOrderStatus } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatusLabel>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string | null>(
    inspectOrderNumber || null
  );

  useEffect(() => {
    if (inspectOrderNumber) {
      setSelectedOrderNumber(inspectOrderNumber);
    }
  }, [inspectOrderNumber]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();

    return orders.filter((order) => {
      const resolvedStatus = order.status || 'Confirmed (Demo)';
      if (statusFilter !== 'all' && resolvedStatus !== statusFilter) return false;

      if (dateFilter !== 'all') {
        const dt = parseOrderDate(order.placedAt);
        if (dt) {
          const diffDays = (now.getTime() - dt.getTime()) / (1000 * 60 * 60 * 24);
          if (dateFilter === 'today' && diffDays > 1.2) return false;
          if (dateFilter === '7d' && diffDays > 7) return false;
          if (dateFilter === '30d' && diffDays > 30) return false;
        }
      }

      if (q) {
        const customerName = `${order.contact.firstName} ${order.contact.lastName}`.toLowerCase();
        const matches =
          order.orderNumber.toLowerCase().includes(q) ||
          customerName.includes(q) ||
          order.contact.email.toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [orders, searchQuery, statusFilter, dateFilter]);

  const activeOrder = useMemo(
    () =>
      selectedOrderNumber
        ? orders.find(
            (o) => o.orderNumber.toLowerCase() === selectedOrderNumber.toLowerCase()
          ) || null
        : null,
    [orders, selectedOrderNumber]
  );

  return (
    <AdminGuardLayout>
      {activeOrder ? (
        (() => {
          const badge = getStatusBadgeStyle(activeOrder.status);
          const totalCount = activeOrder.items.reduce((sum, i) => sum + i.quantity, 0);

          return (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrderNumber(null);
                      setInspectOrderNumber(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#054A50] hover:underline cursor-pointer mb-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to All Orders</span>
                  </button>
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 className="font-display font-extrabold text-2xl text-slate-950">
                      Order #{activeOrder.orderNumber}
                    </h1>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Placed {activeOrder.placedAt} · {totalCount} {totalCount === 1 ? 'item' : 'items'} · {activeOrder.contact.firstName} {activeOrder.contact.lastName}
                  </p>
                </div>

                {/* Demo Status Updater */}
                <div className="flex items-center gap-2.5 shrink-0">
                  <label
                    htmlFor="admin-order-status-select"
                    className="text-xs font-semibold text-slate-700 whitespace-nowrap"
                  >
                    Demo Status:
                  </label>
                  <select
                    id="admin-order-status-select"
                    value={activeOrder.status || 'Confirmed (Demo)'}
                    onChange={(e) =>
                      updateOrderStatus(
                        activeOrder.orderNumber,
                        e.target.value as OrderStatusLabel
                      )
                    }
                    className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#054A50] cursor-pointer"
                  >
                    {ORDER_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Eyewear Items & Customizations */}
              <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                <h2 className="font-display font-bold text-base text-slate-950 border-b border-slate-100 pb-3">
                  Customized Eyewear Line Items ({totalCount})
                </h2>

                <div className="divide-y divide-slate-100">
                  {activeOrder.items.map((item) => {
                    const unitPrice = item.unitPrice ?? item.product.price;
                    const lineTotal = unitPrice * item.quantity;
                    const key = `${item.product.id}-${item.swatch.id}-${
                      item.customization?.configKey || item.lensOption
                    }`;

                    return (
                      <div
                        key={key}
                        className="py-5 first:pt-1 last:pb-0 flex flex-col sm:flex-row gap-4"
                      >
                        <div className="w-28 h-20 rounded-xl bg-[#F5F9FA] border border-slate-200/80 p-2.5 flex items-center justify-center shrink-0 overflow-hidden">
                          {item.product.imageUrl ? (
                            <img
                              src={item.product.imageUrl}
                              alt={item.product.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <EyewearFrameSVG
                              shape={item.product.shape}
                              swatch={item.swatch}
                              lensType={getItemPreviewTint(item)}
                              variant="front"
                            />
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-2.5">
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <h3 className="font-bold text-base text-slate-950">
                                {item.product.name}
                              </h3>
                              <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
                                <span
                                  className="inline-block w-2.5 h-2.5 rounded-full border border-slate-300"
                                  style={{ backgroundColor: item.swatch.hex }}
                                  aria-hidden="true"
                                />
                                <span>
                                  {item.swatch.name} · Qty {item.quantity} · SKU {item.product.sku}
                                </span>
                              </p>
                            </div>

                            <div className="text-right shrink-0 tabular-nums">
                              <p className="font-bold text-base text-slate-950">
                                ${lineTotal.toFixed(2)}
                              </p>
                              {item.quantity > 1 && (
                                <p className="text-[11px] text-slate-500">
                                  ${unitPrice.toFixed(2)} each
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-slate-600 bg-slate-50 rounded-xl p-3.5 border border-slate-200/70">
                            <p>
                              <strong className="text-slate-900">Lens Type:</strong>{' '}
                              {item.customization
                                ? `${item.customization.usageLabel} · ${item.customization.lensTypeLabel}`
                                : item.lensOption}
                            </p>
                            <div>
                              <strong className="text-slate-900">Prescription Status:</strong>{' '}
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
                              <strong className="text-slate-900">Lens Material:</strong>{' '}
                              {item.customization
                                ? item.customization.lensIndexLabel
                                : '1.57 Standard Mid-Index'}
                            </p>
                            <p>
                              <strong className="text-slate-900">Coatings:</strong>{' '}
                              {item.customization
                                ? item.customization.coatingLabel
                                : 'Anti-Scratch & UV400'}
                            </p>
                            {item.customization &&
                              item.customization.enhancementsSummary.length > 0 && (
                                <p className="sm:col-span-2">
                                  <strong className="text-slate-900">Add-Ons &amp; Engraving:</strong>{' '}
                                  {item.customization.enhancementsSummary.join(' · ')}
                                </p>
                              )}
                          </div>

                          {item.customization && item.customization.breakdown.length > 0 && (
                            <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
                              {item.customization.breakdown.map((b) => (
                                <span key={b.label} className="tabular-nums">
                                  {b.label}:{' '}
                                  <strong className="text-slate-700">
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

              {/* Customer Shipping & Pricing Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                  <h2 className="font-display font-bold text-base text-slate-950 flex items-center gap-2 border-b border-slate-100 pb-3">
                    <MapPin className="w-4 h-4 text-[#054A50]" />
                    <span>Customer &amp; Shipping Details</span>
                  </h2>
                  <div className="text-sm text-slate-700 space-y-1">
                    <p className="font-bold text-slate-950">
                      {activeOrder.contact.firstName} {activeOrder.contact.lastName}
                    </p>
                    <p className="text-xs text-slate-600">
                      {activeOrder.contact.email} · {activeOrder.contact.phone}
                    </p>
                    <div className="pt-2 space-y-0.5 text-xs">
                      <p>{activeOrder.address.street}</p>
                      {activeOrder.address.apartment && <p>{activeOrder.address.apartment}</p>}
                      <p>
                        {activeOrder.address.city}, {activeOrder.address.state}{' '}
                        {activeOrder.address.zipCode}
                      </p>
                      <p>{activeOrder.address.country}</p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-start gap-2.5 text-xs">
                    <Truck className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-slate-950">
                        {activeOrder.shippingMethod.label}
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        {activeOrder.shippingMethod.eta}
                      </p>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                  <h2 className="font-display font-bold text-base text-slate-950 flex items-center gap-2 border-b border-slate-100 pb-3">
                    <CreditCard className="w-4 h-4 text-[#054A50]" />
                    <span>Payment &amp; Pricing Summary</span>
                  </h2>

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Payment Method</span>
                      <span className="font-semibold text-slate-950">
                        {activeOrder.paymentSummary.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span className="font-semibold text-slate-950 tabular-nums">
                        ${activeOrder.pricing.subtotal.toFixed(2)}
                      </span>
                    </div>
                    {activeOrder.pricing.discountAmount > 0 && (
                      <div className="flex items-center justify-between text-emerald-700">
                        <span>Discount ({activeOrder.pricing.promoCode})</span>
                        <span className="font-semibold tabular-nums">
                          -${activeOrder.pricing.discountAmount.toFixed(2)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Shipping</span>
                      <span className="font-semibold text-slate-950 tabular-nums">
                        {activeOrder.pricing.shippingCost === 0
                          ? 'FREE'
                          : `$${activeOrder.pricing.shippingCost.toFixed(2)}`}
                      </span>
                    </div>
                    <div className="pt-3 border-t border-slate-200 flex items-baseline justify-between">
                      <span className="font-display font-extrabold text-sm text-slate-950">
                        Order Total (Demo)
                      </span>
                      <span className="font-display font-extrabold text-xl text-slate-950 tabular-nums">
                        ${activeOrder.pricing.total.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          );
        })()
      ) : (
        <div className="space-y-6">
          {/* Header */}
          <div>
            <h1 className="font-display font-extrabold text-2xl text-slate-950">
              Order Management
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Inspect customized eyewear checkout orders and update demo fulfillment status (synced with customer order history).
            </p>
          </div>

          {/* Filters Toolbar */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by order # or customer name/email..."
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#054A50]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | OrderStatusLabel)
                }
                aria-label="Filter by order status"
                className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#054A50] cursor-pointer"
              >
                <option value="all">All Statuses</option>
                {ORDER_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st.replace(' (Demo)', '')}
                  </option>
                ))}
              </select>

              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as DateFilter)}
                aria-label="Filter by date range"
                className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#054A50] cursor-pointer"
              >
                <option value="all">All Dates</option>
                <option value="today">Today</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
              </select>
            </div>
          </section>

          {/* Orders Table */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {orders.length === 0 ? (
              <div className="p-12 text-center space-y-2.5">
                <Package className="w-9 h-9 text-slate-300 mx-auto" />
                <p className="font-display font-bold text-base text-slate-950">
                  No orders created yet
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Orders placed through the storefront checkout appear here automatically with full lens, prescription, and add-on details.
                </p>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <p className="font-display font-bold text-base text-slate-900">
                  No orders match those filters
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                    setDateFilter('all');
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-semibold">
                      <th className="py-3 px-4">Order</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3">Customer</th>
                      <th className="py-3 px-3">Eyewear &amp; Rx Summary</th>
                      <th className="py-3 px-3 text-right">Total</th>
                      <th className="py-3 px-3">Demo Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.map((order) => {
                      const totalQty = order.items.reduce((s, i) => s + i.quantity, 0);
                      const firstItem = order.items[0];
                      const resolvedStatus = order.status || 'Confirmed (Demo)';
                      const badge = getStatusBadgeStyle(resolvedStatus);

                      return (
                        <tr key={order.orderNumber} className="hover:bg-slate-50/80">
                          <td className="py-3.5 px-4 font-bold text-slate-950 whitespace-nowrap">
                            #{order.orderNumber}
                          </td>
                          <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                            {order.placedAt}
                          </td>
                          <td className="py-3.5 px-3">
                            <p className="font-semibold text-slate-950 truncate max-w-[160px]">
                              {order.contact.firstName} {order.contact.lastName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate max-w-[180px]">
                              {order.contact.email}
                            </p>
                          </td>
                          <td className="py-3.5 px-3">
                            <p className="font-medium text-slate-800 truncate max-w-[220px]">
                              {totalQty} {totalQty === 1 ? 'pair' : 'pairs'} · {firstItem?.product.name}
                              {order.items.length > 1 ? ` +${order.items.length - 1}` : ''}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate max-w-[220px]">
                              {firstItem?.customization
                                ? `${firstItem.customization.usageLabel} · ${firstItem.customization.prescriptionSummary}`
                                : firstItem?.lensOption}
                            </p>
                          </td>
                          <td className="py-3.5 px-3 text-right font-bold text-slate-950 tabular-nums whitespace-nowrap">
                            ${order.pricing.total.toFixed(2)}
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <select
                              aria-label={`Update status for order ${order.orderNumber}`}
                              value={resolvedStatus}
                              onChange={(e) =>
                                updateOrderStatus(
                                  order.orderNumber,
                                  e.target.value as OrderStatusLabel
                                )
                              }
                              className={`h-8 px-2.5 rounded border text-[11px] font-semibold focus:outline-none cursor-pointer ${badge.bg} ${badge.text} ${badge.border}`}
                            >
                              {ORDER_STATUS_OPTIONS.map((opt) => (
                                <option key={opt} value={opt} className="bg-white text-slate-900">
                                  {opt.replace(' (Demo)', '')}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedOrderNumber(order.orderNumber)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Details</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </AdminGuardLayout>
  );
}
