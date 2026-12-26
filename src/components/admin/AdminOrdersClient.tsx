'use client';

import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Eye,
  MapPin,
  Package,
  RefreshCw,
  Search,
  Truck,
} from 'lucide-react';
import {
  formatAdminDate,
  formatAdminDateTime,
  getStatusBadgeStyle,
  ORDER_STATUS_OPTIONS,
} from '@/lib/adminAnalytics';
import type { CanonicalOrderStatus } from '@/lib/orderStatus';
import { formatStructuredPrescriptionLines } from '@/lib/lensConfig';
import { useAdmin } from '@/context/AdminContext';
import { useStore } from '@/context/StoreContext';
import {
  useAdminOrderDetailQuery,
  useAdminOrdersQuery,
  useUpdateAdminOrderStatusMutation,
} from '@/hooks/useAdminOps';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import { resolveSwatchOwnCoverImage } from '@/lib/productMedia';
import { resolveVariantSku } from '@/lib/productVariants';

type DatePreset = 'all' | 'today' | '7d' | '30d';

function presetToFromDate(preset: DatePreset): string | undefined {
  if (preset === 'all') return undefined;
  const now = new Date();
  const utcDay = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  if (preset === '7d') utcDay.setUTCDate(utcDay.getUTCDate() - 6);
  else if (preset === '30d') utcDay.setUTCDate(utcDay.getUTCDate() - 29);
  return utcDay.toISOString().slice(0, 10);
}

export function AdminOrdersClient() {
  const { inspectOrderNumber, setInspectOrderNumber, isAdminAuthenticated } = useAdmin();
  const { showToast } = useStore();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CanonicalOrderStatus>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [page, setPage] = useState(1);
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string | null>(
    inspectOrderNumber || null
  );
  const [pendingNextStatus, setPendingNextStatus] = useState<CanonicalOrderStatus | ''>('');
  const [statusNote, setStatusNote] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (inspectOrderNumber) {
      setSelectedOrderNumber(inspectOrderNumber);
    }
  }, [inspectOrderNumber]);

  const fromDate = presetToFromDate(datePreset);
  const ordersQuery = useAdminOrdersQuery(
    {
      q: debouncedQuery || undefined,
      status: statusFilter,
      from: fromDate,
      page,
      limit: 20,
    },
    isAdminAuthenticated
  );

  const detailQuery = useAdminOrderDetailQuery(
    selectedOrderNumber,
    isAdminAuthenticated && Boolean(selectedOrderNumber)
  );
  const updateStatusMutation = useUpdateAdminOrderStatusMutation();

  const activeOrder = detailQuery.data?.order ?? null;

  useEffect(() => {
    setPendingNextStatus('');
    setStatusNote('');
    setStatusError(null);
  }, [selectedOrderNumber, activeOrder?.status]);

  const handleStatusUpdate = async (
    orderNumber: string,
    nextStatus: CanonicalOrderStatus,
    note?: string
  ) => {
    setStatusError(null);
    try {
      await updateStatusMutation.mutateAsync({
        orderNumber,
        input: {
          status: nextStatus,
          ...(note && note.trim() ? { note: note.trim() } : {}),
        },
      });
      setPendingNextStatus('');
      setStatusNote('');
      showToast(`Order #${orderNumber} updated to ${nextStatus}`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to update order status.';
      setStatusError(msg);
      showToast(msg);
    }
  };

  const ordersData = ordersQuery.data;
  const orders = ordersData?.items ?? [];
  const totalPages = Math.max(1, ordersData?.totalPages ?? 1);
  const hasFilters = Boolean(debouncedQuery) || statusFilter !== 'all' || datePreset !== 'all';

  return (
    <AdminGuardLayout>
      {selectedOrderNumber ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                setSelectedOrderNumber(null);
                setInspectOrderNumber(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#054A50] hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to All Orders</span>
            </button>
          </div>

          {detailQuery.isLoading ? (
            <div
              className="rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)] p-12 text-center text-[13px] text-slate-500"
              aria-busy="true"
            >
              Loading order #{selectedOrderNumber}...
            </div>
          ) : detailQuery.isError || !activeOrder ? (
            <section className="rounded-xl border border-rose-200 bg-rose-50/70 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-rose-900">
                  Unable to load order #{selectedOrderNumber}
                </p>
                <p className="text-xs text-rose-700 mt-0.5">
                  {detailQuery.error instanceof Error
                    ? detailQuery.error.message
                    : 'Order could not be found.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void detailQuery.refetch()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-300 bg-white text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </section>
          ) : (
            (() => {
              const badge = getStatusBadgeStyle(activeOrder.status);
              const totalCount = activeOrder.items.reduce(
                (sum, i) => sum + i.quantity,
                0
              );
              const canTransition = activeOrder.allowedNextStatuses.length > 0;

              return (
                <>
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-3">
                        <h1 className="font-display font-bold text-[26px] leading-tight tracking-[-0.02em] text-[#0B1F22]">
                          Order #{activeOrder.orderNumber}
                        </h1>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="text-[13px] text-slate-500 mt-1">
                        Placed {formatAdminDateTime(activeOrder.placedAt)} · {totalCount}{' '}
                        {totalCount === 1 ? 'item' : 'items'} ·{' '}
                        {activeOrder.contact.firstName} {activeOrder.contact.lastName}
                      </p>
                    </div>

                    {/* Validated Status Transition Controls */}
                    <div className="rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)] p-4 space-y-2.5 min-w-[290px]">
                      {canTransition ? (
                        <>
                          <div className="flex items-center gap-2">
                            <label
                              htmlFor="admin-order-status-select"
                              className="text-xs font-semibold text-slate-700 whitespace-nowrap"
                            >
                              Transition To:
                            </label>
                            <select
                              id="admin-order-status-select"
                              value={pendingNextStatus}
                              onChange={(e) =>
                                setPendingNextStatus(
                                  e.target.value as CanonicalOrderStatus | ''
                                )
                              }
                              className="flex-1 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#054A50] cursor-pointer"
                            >
                              <option value="">Select next status...</option>
                              {activeOrder.allowedNextStatuses.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>
                          <input
                            type="text"
                            maxLength={240}
                            value={statusNote}
                            onChange={(e) => setStatusNote(e.target.value)}
                            placeholder="Optional fulfillment note (logged to history)"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#054A50]"
                          />
                          <button
                            type="button"
                            disabled={
                              !pendingNextStatus || updateStatusMutation.isPending
                            }
                            onClick={() => {
                              if (!pendingNextStatus) return;
                              void handleStatusUpdate(
                                activeOrder.orderNumber,
                                pendingNextStatus,
                                statusNote
                              );
                            }}
                            className="w-full h-9 rounded-lg bg-[#054A50] text-white text-xs font-semibold hover:bg-[#03373C] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {updateStatusMutation.isPending
                              ? 'Updating...'
                              : 'Update Order Status'}
                          </button>
                        </>
                      ) : (
                        <p className="text-xs text-slate-500">
                          This order is in a terminal status ({activeOrder.status}) and cannot be transitioned further.
                        </p>
                      )}
                      {statusError && (
                        <p className="text-[11px] font-medium text-rose-700">
                          {statusError}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Eyewear Items & Customizations */}
                  <section className="rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)] p-5 sm:p-6 space-y-4">
                    <h2 className="font-display font-bold text-[15px] text-[#0B1F22] border-b border-[#EAEFEF] pb-3">
                      Customized Eyewear Line Items ({totalCount})
                    </h2>

                    <div className="divide-y divide-[#F0F4F4]">
                      {activeOrder.items.map((item) => {
                        const key = `${item.productId}-${item.swatch.id}-${
                          item.customization?.configKey || item.lensOption
                        }`;
                        const lineImageUrl =
                          resolveSwatchOwnCoverImage(item.swatch) || item.imageUrl;
                        const displaySku = resolveVariantSku(item.sku, item.swatch);

                        return (
                          <div
                            key={key}
                            className="py-5 first:pt-1 last:pb-0 flex flex-col sm:flex-row gap-4"
                          >
                            <div className="w-28 h-20 rounded-xl bg-[#F5F9FA] border border-slate-200/80 p-2.5 flex items-center justify-center shrink-0 overflow-hidden">
                              {lineImageUrl ? (
                                <img
                                  src={lineImageUrl}
                                  alt={item.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <EyewearFrameSVG
                                  shape={item.shape}
                                  swatch={item.swatch}
                                  lensType={item.lensType || 'clear'}
                                  variant="front"
                                />
                              )}
                            </div>

                            <div className="flex-1 min-w-0 space-y-2.5">
                              <div className="flex items-start justify-between gap-4">
                                <div>
                                  <h3 className="font-bold text-base text-slate-950">
                                    {item.name}
                                  </h3>
                                  <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
                                    <span
                                      className="inline-block w-2.5 h-2.5 rounded-full border border-slate-300"
                                      style={{ backgroundColor: item.swatch.hex }}
                                      aria-hidden="true"
                                    />
                                    <span>
                                      {item.swatch.name} · Qty {item.quantity} · SKU {displaySku}
                                    </span>
                                  </p>
                                </div>

                                <div className="text-right shrink-0 tabular-nums">
                                  <p className="font-bold text-base text-slate-950">
                                    ${item.lineTotal.toFixed(2)}
                                  </p>
                                  {item.quantity > 1 && (
                                    <p className="text-[11px] text-slate-500">
                                      ${item.unitPrice.toFixed(2)} each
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
                                  <strong className="text-slate-900">
                                    Prescription Status:
                                  </strong>{' '}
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
                                      <strong className="text-slate-900">
                                        Add-Ons &amp; Engraving:
                                      </strong>{' '}
                                      {item.customization.enhancementsSummary.join(' · ')}
                                    </p>
                                  )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Customer Shipping, Pricing & Status History */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <section className="rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)] p-5 sm:p-6 space-y-4">
                      <h2 className="font-display font-bold text-[15px] text-[#0B1F22] flex items-center gap-2 border-b border-[#EAEFEF] pb-3">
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
                          <p>{activeOrder.shippingAddress.street}</p>
                          {activeOrder.shippingAddress.apartment && (
                            <p>{activeOrder.shippingAddress.apartment}</p>
                          )}
                          <p>
                            {activeOrder.shippingAddress.city},{' '}
                            {activeOrder.shippingAddress.state}{' '}
                            {activeOrder.shippingAddress.zipCode}
                          </p>
                          <p>{activeOrder.shippingAddress.country}</p>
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

                    <section className="rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)] p-5 sm:p-6 space-y-4">
                      <h2 className="font-display font-bold text-[15px] text-[#0B1F22] flex items-center gap-2 border-b border-[#EAEFEF] pb-3">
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
                          <span>Payment Status</span>
                          <span className="font-semibold text-slate-950 capitalize">
                            {activeOrder.paymentSummary.status}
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
                            <span>
                              {!activeOrder.pricing.promoCode ||
                              activeOrder.pricing.promoCode.startsWith('AUTO_')
                                ? 'Automatic discount'
                                : `Discount (${activeOrder.pricing.promoCode})`}
                            </span>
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
                            Order Total
                          </span>
                          <span className="font-display font-extrabold text-xl text-slate-950 tabular-nums">
                            ${activeOrder.pricing.total.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </section>
                  </div>

                  {/* Status History Timeline */}
                  <section className="rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)] p-5 sm:p-6 space-y-4">
                    <h2 className="font-display font-bold text-[15px] text-[#0B1F22] flex items-center gap-2 border-b border-[#EAEFEF] pb-3">
                      <Clock className="w-4 h-4 text-[#054A50]" />
                      <span>Fulfillment Status History</span>
                    </h2>
                    <ol className="space-y-3">
                      {activeOrder.statusHistory.map((entry, idx) => {
                        const entryBadge = getStatusBadgeStyle(entry.status);
                        return (
                          <li
                            key={`${entry.status}-${entry.timestamp}-${idx}`}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs pb-3 last:pb-0 border-b last:border-b-0 border-slate-100"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${entryBadge.bg} ${entryBadge.text} ${entryBadge.border}`}
                              >
                                {entryBadge.label}
                              </span>
                              {entry.note && (
                                <span className="text-slate-600">{entry.note}</span>
                              )}
                            </div>
                            <span className="text-slate-500 whitespace-nowrap tabular-nums">
                              {formatAdminDateTime(entry.timestamp)}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                </>
              );
            })()
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h1 className="font-display font-bold text-[26px] leading-tight tracking-[-0.02em] text-[#0B1F22]">
                  Orders
                </h1>
                {ordersData && (
                  <span className="text-xs text-slate-500 tabular-nums">
                    {ordersData.statusCounts.total} total ·{' '}
                    {ordersData.statusCounts.confirmed + ordersData.statusCounts.processing}{' '}
                    pending fulfillment
                  </span>
                )}
              </div>
              <p className="text-[13px] text-slate-500 mt-1">
                Inspect persisted eyewear orders and advance fulfillment through validated status transitions.
              </p>
            </div>
          </div>

          {/* Filters Toolbar */}
          <section className="rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by order #, customer name/email, or SKU..."
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#DCE3E3] bg-white text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/12"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'all' | CanonicalOrderStatus);
                  setPage(1);
                }}
                aria-label="Filter by order status"
                className="h-10 px-3 pr-8 rounded-lg border border-[#DCE3E3] bg-white text-[13px] font-medium text-slate-800 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/12 cursor-pointer"
              >
                <option value="all">All Statuses</option>
                {ORDER_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <select
                value={datePreset}
                onChange={(e) => {
                  setDatePreset(e.target.value as DatePreset);
                  setPage(1);
                }}
                aria-label="Filter by date range"
                className="h-10 px-3 pr-8 rounded-lg border border-[#DCE3E3] bg-white text-[13px] font-medium text-slate-800 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/12 cursor-pointer"
              >
                <option value="all">All Dates</option>
                <option value="today">Today (UTC)</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
              </select>
            </div>
          </section>

          {/* Error State */}
          {ordersQuery.isError && (
            <section className="rounded-2xl border border-rose-200 bg-rose-50/80 p-5 flex items-center justify-between gap-4">
              <p className="text-xs font-medium text-rose-800">
                {ordersQuery.error instanceof Error
                  ? ordersQuery.error.message
                  : 'Unable to load orders.'}
              </p>
              <button
                type="button"
                onClick={() => void ordersQuery.refetch()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </section>
          )}

          {/* Orders Table */}
          <section className="rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)] overflow-hidden">
            {ordersQuery.isLoading && !ordersData ? (
              <div className="p-14 text-center text-[13px] text-slate-500" aria-busy="true">
                Loading orders...
              </div>
            ) : orders.length === 0 ? (
              <div className="p-12 text-center space-y-2.5 bg-[#FAFCFC]/50">
                <div className="w-11 h-11 rounded-xl bg-white border border-[#E5EAEA] text-slate-400 flex items-center justify-center mx-auto mb-1">
                  <Package className="w-5 h-5" />
                </div>
                <p className="font-display font-bold text-base text-slate-950">
                  {hasFilters ? 'No orders match those filters' : 'No orders created yet'}
                </p>
                {hasFilters ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setDebouncedQuery('');
                      setStatusFilter('all');
                      setDatePreset('all');
                      setPage(1);
                    }}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    Reset Filters
                  </button>
                ) : (
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Orders placed through the storefront checkout appear here automatically with full lens, prescription, and fulfillment details.
                  </p>
                )}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#EAEFEF] bg-[#FAFCFC] text-[11px] font-semibold tracking-[0.02em] text-slate-500">
                        <th className="py-3 px-4">Order</th>
                        <th className="py-3 px-3">Date</th>
                        <th className="py-3 px-3">Customer</th>
                        <th className="py-3 px-3">Eyewear Summary</th>
                        <th className="py-3 px-3 text-right">Total</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F4F4]">
                      {orders.map((order) => {
                        const badge = getStatusBadgeStyle(order.status);
                        return (
                          <tr key={order.orderNumber} className="hover:bg-[#F7FAFA] transition-colors">
                            <td className="py-3.5 px-4 font-bold text-slate-950 whitespace-nowrap">
                              #{order.orderNumber}
                            </td>
                            <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                              {formatAdminDate(order.placedAt)}
                            </td>
                            <td className="py-3.5 px-3">
                              <p className="font-semibold text-slate-950 truncate max-w-[160px]">
                                {order.customerName}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                {order.customerEmail}
                              </p>
                            </td>
                            <td className="py-3.5 px-3">
                              <p className="font-medium text-slate-800 truncate max-w-[230px]">
                                {order.itemCount} {order.itemCount === 1 ? 'pair' : 'pairs'} ·{' '}
                                {order.firstItemName}
                                {order.lineItemsCount > 1
                                  ? ` +${order.lineItemsCount - 1}`
                                  : ''}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate max-w-[230px]">
                                {order.firstItemSummary}
                              </p>
                            </td>
                            <td className="py-3.5 px-3 text-right font-bold text-slate-950 tabular-nums whitespace-nowrap">
                              ${order.total.toFixed(2)}
                            </td>
                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedOrderNumber(order.orderNumber)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Inspect</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                  <span className="tabular-nums">
                    Page {ordersData?.page ?? page} of {totalPages} ({ordersData?.total ?? 0}{' '}
                    orders)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </AdminGuardLayout>
  );
}
