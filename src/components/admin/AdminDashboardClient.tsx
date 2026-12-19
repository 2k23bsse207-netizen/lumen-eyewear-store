'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  DollarSign,
  Glasses,
  Package,
  Plus,
  RefreshCw,
  ShoppingBag,
  Users,
} from 'lucide-react';
import {
  formatAdminDate,
  getCustomerStatusBadgeStyle,
  getStatusBadgeStyle,
  type RevenuePeriod,
} from '@/lib/adminAnalytics';
import { useAdmin } from '@/context/AdminContext';
import { useStore } from '@/context/StoreContext';
import { useAdminAnalyticsQuery } from '@/hooks/useAdminOps';
import { useRestockAdminProductMutation } from '@/hooks/useAdminProducts';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';

export function AdminDashboardClient() {
  const router = useRouter();
  const { setInspectOrderNumber, isAdminAuthenticated } = useAdmin();
  const { refreshCatalog, showToast } = useStore();

  const [period, setPeriod] = useState<RevenuePeriod>('7d');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [restockingId, setRestockingId] = useState<string | null>(null);

  const analyticsQuery = useAdminAnalyticsQuery(period, isAdminAuthenticated);
  const restockMutation = useRestockAdminProductMutation();

  const data = analyticsQuery.data;
  const revenueSeries = useMemo(() => data?.revenueSeries ?? [], [data?.revenueSeries]);
  const maxRevenue = useMemo(
    () => Math.max(...revenueSeries.map((pt) => pt.revenue), 1),
    [revenueSeries]
  );
  const hasRevenueActivity = useMemo(
    () => revenueSeries.some((pt) => pt.orders > 0 || pt.revenue > 0),
    [revenueSeries]
  );

  const activeOrdersCount = useMemo(() => {
    if (!data) return 0;
    const cancelled =
      data.statusBreakdown.find((item) => item.status === 'Cancelled')?.count ?? 0;
    return Math.max(0, data.kpis.totalOrders - cancelled);
  }, [data]);

  return (
    <AdminGuardLayout>
      <div className="space-y-6">
        {/* Page Heading */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display font-extrabold text-2xl text-slate-950">
              Dashboard Overview
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Server-derived metrics calculated directly from persisted orders, catalog inventory, and customer accounts.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/admin/products"
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors whitespace-nowrap"
            >
              Manage Catalog
            </Link>
            <Link
              href="/admin/orders"
              onClick={() => setInspectOrderNumber(null)}
              className="px-4 py-2 rounded-lg bg-[#054A50] text-white text-xs font-semibold hover:bg-[#03373C] transition-colors whitespace-nowrap"
            >
              View All Orders
            </Link>
          </div>
        </div>

        {/* Error State */}
        {analyticsQuery.isError && !data && (
          <section className="rounded-xl border border-rose-200 bg-rose-50/70 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-rose-900">
                Unable to load dashboard analytics
              </p>
              <p className="text-xs text-rose-700">
                {analyticsQuery.error instanceof Error
                  ? analyticsQuery.error.message
                  : 'An unexpected error occurred while reading live metrics.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void analyticsQuery.refetch()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-300 bg-white text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </section>
        )}

        {/* Loading State */}
        {analyticsQuery.isLoading && !data ? (
          <div className="space-y-6" aria-busy="true" aria-label="Loading analytics">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-white p-5 h-28 animate-pulse"
                />
              ))}
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-8 rounded-xl border border-slate-200 bg-white p-6 h-80 animate-pulse" />
              <div className="xl:col-span-4 rounded-xl border border-slate-200 bg-white p-6 h-80 animate-pulse" />
            </div>
          </div>
        ) : data ? (
          <>
            {/* 4 KPI Statistics Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Total Revenue</span>
                  <DollarSign className="w-4 h-4 text-[#054A50]" />
                </div>
                <p className="font-display font-extrabold text-2xl text-slate-950 mt-2.5 tabular-nums">
                  ${data.kpis.totalRevenue.toFixed(2)}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {activeOrdersCount} non-cancelled {activeOrdersCount === 1 ? 'order' : 'orders'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Total Orders</span>
                  <ShoppingBag className="w-4 h-4 text-[#054A50]" />
                </div>
                <p className="font-display font-extrabold text-2xl text-slate-950 mt-2.5 tabular-nums">
                  {data.kpis.totalOrders}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {data.kpis.pendingFulfillmentCount} awaiting fulfillment
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Total Customers</span>
                  <Users className="w-4 h-4 text-[#054A50]" />
                </div>
                <p className="font-display font-extrabold text-2xl text-slate-950 mt-2.5 tabular-nums">
                  {data.kpis.totalCustomers}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Registered customer accounts
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Total Products</span>
                  <Glasses className="w-4 h-4 text-[#054A50]" />
                </div>
                <p className="font-display font-extrabold text-2xl text-slate-950 mt-2.5 tabular-nums">
                  {data.kpis.totalProducts}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {data.kpis.activeProducts} active · {data.kpis.lowStockProducts} low stock
                </p>
              </div>
            </section>

            {/* Analytics Row: Revenue Chart + Order Status Distribution */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Revenue Chart */}
              <section className="xl:col-span-8 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-base text-slate-950">
                      Revenue &amp; Orders Trend
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      Period total:{' '}
                      <strong className="text-slate-900">
                        ${data.kpis.periodRevenue.toFixed(2)}
                      </strong>{' '}
                      · {data.kpis.periodOrders}{' '}
                      {data.kpis.periodOrders === 1 ? 'order' : 'orders'} (UTC, excludes cancelled)
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 self-start sm:self-auto">
                    {[
                      { id: '7d' as const, label: '7 Days' },
                      { id: '30d' as const, label: '30 Days' },
                      { id: '90d' as const, label: '90 Days' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPeriod(opt.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          period === opt.id
                            ? 'bg-white text-slate-950 shadow-xs'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {!hasRevenueActivity ? (
                  <div className="h-60 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center px-4 space-y-2">
                    <BarChart3 className="w-8 h-8 text-slate-300" />
                    <p className="text-sm font-semibold text-slate-800">
                      No revenue recorded in this period
                    </p>
                    <p className="text-xs text-slate-500 max-w-sm">
                      Non-cancelled orders placed within the selected window will populate this chart automatically.
                    </p>
                  </div>
                ) : (
                  <div className="pt-2">
                    <div className="h-56 flex items-end gap-2 sm:gap-4 border-b border-slate-200 pb-2 relative">
                      {revenueSeries.map((point, idx) => {
                        const heightPct =
                          point.revenue > 0
                            ? Math.max(8, Math.round((point.revenue / maxRevenue) * 100))
                            : 0;
                        const isHovered = hoveredIdx === idx;
                        const isLatest = idx === revenueSeries.length - 1;
                        return (
                          <div
                            key={point.dateKey}
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            className="flex-1 h-full flex flex-col justify-end items-center group relative"
                          >
                            {isHovered && (
                              <div className="absolute -top-2 z-10 px-2.5 py-1.5 rounded-lg bg-slate-950 text-white text-[11px] whitespace-nowrap shadow-md pointer-events-none tabular-nums">
                                <span className="font-bold">${point.revenue.toFixed(2)}</span>
                                <span className="text-slate-300">
                                  {' '}
                                  · {point.orders} {point.orders === 1 ? 'order' : 'orders'}
                                </span>
                              </div>
                            )}
                            <div className="w-full max-w-[54px] h-full flex items-end">
                              {heightPct > 0 ? (
                                <div
                                  style={{ height: `${heightPct}%` }}
                                  className={`w-full rounded-t-md transition-colors ${
                                    isLatest
                                      ? 'bg-[#054A50] hover:bg-[#03373C]'
                                      : 'bg-[#7BB7C4] hover:bg-[#054A50]'
                                  }`}
                                />
                              ) : (
                                <div className="w-full h-1 rounded-full bg-slate-100" />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2 sm:gap-4 pt-2">
                      {revenueSeries.map((point) => (
                        <div key={point.dateKey} className="flex-1 text-center min-w-0">
                          <span className="block text-[11px] font-medium text-slate-600 truncate">
                            {point.label}
                          </span>
                          <span className="block text-[10px] text-slate-400 tabular-nums">
                            ${Math.round(point.revenue)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Order Status Distribution */}
              <section className="xl:col-span-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 flex flex-col justify-between space-y-5">
                <div>
                  <h2 className="font-display font-bold text-base text-slate-950">
                    Order Status Distribution
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Breakdown across {data.kpis.totalOrders}{' '}
                    {data.kpis.totalOrders === 1 ? 'order' : 'orders'}
                  </p>
                </div>

                <div className="space-y-3.5 flex-1">
                  {data.statusBreakdown.map((item) => {
                    const badge = getStatusBadgeStyle(item.status);
                    return (
                      <div key={item.status} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">{badge.label}</span>
                          <span className="font-semibold text-slate-950 tabular-nums">
                            {item.count} ({item.percentage}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            style={{ width: `${item.percentage}%` }}
                            className={`h-full rounded-full transition-all ${
                              item.status === 'Cancelled'
                                ? 'bg-rose-500'
                                : item.status === 'Delivered'
                                ? 'bg-emerald-600'
                                : item.status === 'Shipped'
                                ? 'bg-sky-600'
                                : item.status === 'Processing Optical Lab'
                                ? 'bg-amber-500'
                                : 'bg-[#054A50]'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <Link
                  href="/admin/orders"
                  onClick={() => setInspectOrderNumber(null)}
                  className="w-full py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <span>Open Order Queue</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </section>
            </div>

            {/* Best-Selling Eyewear & Low-Stock Alerts */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Best-Selling Eyewear */}
              <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display font-bold text-base text-slate-950">
                      Best-Selling Eyewear
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ranked strictly by units sold in non-cancelled orders
                    </p>
                  </div>
                  <Link
                    href="/admin/products"
                    className="text-xs font-semibold text-[#054A50] hover:underline"
                  >
                    View Catalog
                  </Link>
                </div>

                {data.bestSellers.length === 0 ? (
                  <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50 space-y-1.5">
                    <Glasses className="w-7 h-7 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800">
                      No sales data yet
                    </p>
                    <p className="text-xs text-slate-500">
                      Best-selling frames appear here once non-cancelled orders exist.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {data.bestSellers.map((entry, idx) => (
                      <div
                        key={entry.productId}
                        className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 text-xs font-semibold text-slate-400 tabular-nums shrink-0">
                            {idx + 1}.
                          </span>
                          <div className="w-16 h-11 rounded-lg bg-[#F5F9FA] border border-slate-200/80 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                            {entry.imageUrl ? (
                              <img
                                src={entry.imageUrl}
                                alt={entry.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <EyewearFrameSVG
                                shape={entry.shape}
                                swatch={
                                  entry.swatch ?? {
                                    id: 'default',
                                    name: 'Classic Black',
                                    hex: '#18181B',
                                    pattern: 'solid',
                                  }
                                }
                                lensType={entry.lensType || 'clear'}
                                variant="front"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-950 truncate">
                              {entry.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate tabular-nums">
                              SKU {entry.sku} · ${entry.price.toFixed(2)}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <p className="text-sm font-bold text-slate-950">
                            {entry.unitsSold} sold
                          </p>
                          <p className="text-xs text-slate-500">
                            ${entry.revenue.toFixed(2)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Low-Stock Alerts */}
              <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display font-bold text-base text-slate-950">
                      Low-Stock Product Alerts
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Frames with 10 or fewer units remaining
                    </p>
                  </div>
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                </div>

                {data.lowStockAlerts.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    All catalog frames have healthy inventory levels above 10 units.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {data.lowStockAlerts.slice(0, 5).map((item) => (
                      <div
                        key={item.id}
                        className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-950 truncate">
                            {item.name}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            SKU {item.sku} ·{' '}
                            <span
                              className={`font-semibold ${
                                item.stock <= 5 ? 'text-rose-700' : 'text-amber-700'
                              }`}
                            >
                              {item.stock} left
                            </span>
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={restockingId === item.id}
                          onClick={async () => {
                            setRestockingId(item.id);
                            try {
                              await restockMutation.mutateAsync({
                                id: item.id,
                                input: { delta: 15 },
                              });
                              await refreshCatalog();
                              showToast(`Added +15 units to ${item.name}`);
                            } catch (err) {
                              showToast(
                                err instanceof Error
                                  ? err.message
                                  : 'Unable to restock product.'
                              );
                            } finally {
                              setRestockingId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {restockingId === item.id ? 'Restocking...' : 'Restock +15'}
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Recent Activity Row */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Recent Orders Table */}
              <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display font-bold text-base text-slate-950">
                      Recent Orders
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Latest persisted checkout orders
                    </p>
                  </div>
                  {data.recentOrders.length > 0 && (
                    <Link
                      href="/admin/orders"
                      onClick={() => setInspectOrderNumber(null)}
                      className="text-xs font-semibold text-[#054A50] hover:underline"
                    >
                      Manage Orders
                    </Link>
                  )}
                </div>

                {data.recentOrders.length === 0 ? (
                  <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                    <Package className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800">
                      No orders placed yet
                    </p>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      Orders completed through checkout appear here with canonical fulfillment statuses.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                          <th className="py-2.5 pr-3">Order</th>
                          <th className="py-2.5 pr-3">Customer</th>
                          <th className="py-2.5 pr-3">Items</th>
                          <th className="py-2.5 pr-3">Status</th>
                          <th className="py-2.5 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.recentOrders.map((order) => {
                          const badge = getStatusBadgeStyle(order.status);
                          return (
                            <tr key={order.orderNumber} className="hover:bg-slate-50/80">
                              <td className="py-3 pr-3 font-semibold text-slate-950 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectOrderNumber(order.orderNumber);
                                    router.push('/admin/orders');
                                  }}
                                  className="hover:text-[#054A50] hover:underline cursor-pointer"
                                >
                                  #{order.orderNumber}
                                </button>
                              </td>
                              <td className="py-3 pr-3 text-slate-700 truncate max-w-[160px]">
                                {order.customerName}
                              </td>
                              <td className="py-3 pr-3 text-slate-600 tabular-nums">
                                {order.itemCount}
                              </td>
                              <td className="py-3 pr-3 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}
                                >
                                  {badge.label}
                                </span>
                              </td>
                              <td className="py-3 text-right font-bold text-slate-950 tabular-nums">
                                ${order.total.toFixed(2)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Recent Customer Registrations */}
              <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display font-bold text-base text-slate-950">
                      Recent Customers
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Newest registered customer accounts
                    </p>
                  </div>
                  <Link
                    href="/admin/customers"
                    className="text-xs font-semibold text-[#054A50] hover:underline"
                  >
                    View Directory
                  </Link>
                </div>

                {data.recentCustomers.length === 0 ? (
                  <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50 space-y-1.5">
                    <Users className="w-7 h-7 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800">
                      No customers registered yet
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {data.recentCustomers.map((cust) => {
                      const statusBadge = getCustomerStatusBadgeStyle(cust.status);
                      return (
                        <div
                          key={cust.id}
                          className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-semibold text-slate-950 truncate">
                                {cust.name}
                              </p>
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${statusBadge.bg} ${statusBadge.text} ${statusBadge.border}`}
                              >
                                {statusBadge.label}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 truncate">
                              {cust.email} · Joined {formatAdminDate(cust.createdAt)}
                            </p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <p className="text-xs font-bold text-slate-900">
                              ${cust.totalSpent.toFixed(2)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {cust.ordersCount} {cust.ordersCount === 1 ? 'order' : 'orders'}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </>
        ) : null}
      </div>
    </AdminGuardLayout>
  );
}
