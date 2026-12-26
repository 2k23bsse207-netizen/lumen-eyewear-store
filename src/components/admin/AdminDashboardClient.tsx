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
import {
  ADMIN_SURFACE_CLASS,
  ADMIN_TD_CLASS,
  ADMIN_TH_CLASS,
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPageHeader,
  AdminSegmentedControl,
  AdminStatCard,
} from '@/components/admin/ui/AdminUI';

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
        <AdminPageHeader
          title="Dashboard"
          description="Live revenue, fulfillment queues, catalog inventory, and customer activity."
          actions={
            <>
              <Link
                href="/admin/analytics"
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-[#DCE3E3] bg-white text-[13px] font-semibold text-slate-800 hover:border-[#B9C9CB] hover:bg-[#F9FBFC] transition-colors whitespace-nowrap"
              >
                <BarChart3 className="w-4 h-4 text-slate-500" />
                <span>Analytics</span>
              </Link>
              <Link
                href="/admin/products"
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#054A50] text-white text-[13px] font-semibold hover:bg-[#03373C] shadow-[0_1px_2px_rgba(5,74,80,0.18)] transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Manage Catalog</span>
              </Link>
            </>
          }
        />

        {analyticsQuery.isError && !data && (
          <section className="rounded-2xl border border-rose-200 bg-rose-50/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-rose-900">
                Unable to load dashboard analytics
              </p>
              <p className="text-xs text-rose-700">
                {analyticsQuery.error instanceof Error
                  ? analyticsQuery.error.message
                  : 'An unexpected error occurred while reading live metrics.'}
              </p>
            </div>
            <AdminButton
              variant="secondary"
              size="sm"
              onClick={() => void analyticsQuery.refetch()}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </AdminButton>
          </section>
        )}

        {analyticsQuery.isLoading && !data ? (
          <div className="space-y-6" aria-busy="true" aria-label="Loading analytics">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className={`${ADMIN_SURFACE_CLASS} p-5 h-[126px] animate-pulse`}
                />
              ))}
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div
                className={`xl:col-span-8 ${ADMIN_SURFACE_CLASS} p-6 h-[340px] animate-pulse`}
              />
              <div
                className={`xl:col-span-4 ${ADMIN_SURFACE_CLASS} p-6 h-[340px] animate-pulse`}
              />
            </div>
          </div>
        ) : data ? (
          <>
            {/* KPI Strip */}
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <AdminStatCard
                label="Total revenue"
                value={`$${data.kpis.totalRevenue.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}`}
                hint={`${activeOrdersCount} non-cancelled ${
                  activeOrdersCount === 1 ? 'order' : 'orders'
                }`}
                icon={<DollarSign className="w-4 h-4" />}
                emphasis="teal"
              />
              <AdminStatCard
                label="Total orders"
                value={data.kpis.totalOrders}
                hint={`${data.kpis.pendingFulfillmentCount} awaiting fulfillment`}
                icon={<ShoppingBag className="w-4 h-4" />}
                onClick={() => {
                  setInspectOrderNumber(null);
                  router.push('/admin/orders');
                }}
              />
              <AdminStatCard
                label="Customers"
                value={data.kpis.totalCustomers}
                hint="Registered customer accounts"
                icon={<Users className="w-4 h-4" />}
                onClick={() => router.push('/admin/customers')}
              />
              <AdminStatCard
                label="Catalog products"
                value={data.kpis.totalProducts}
                hint={`${data.kpis.activeProducts} active · ${data.kpis.lowStockProducts} low stock`}
                icon={<Glasses className="w-4 h-4" />}
                emphasis={data.kpis.lowStockProducts > 0 ? 'amber' : 'default'}
                onClick={() => router.push('/admin/products')}
              />
            </section>

            {/* Revenue Chart + Status Distribution */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
              <AdminCard className="xl:col-span-8 flex flex-col space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-semibold text-base text-[#0B1F22]">
                      Revenue &amp; orders trend
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      Period total{' '}
                      <span className="font-semibold text-[#0B1F22]">
                        ${data.kpis.periodRevenue.toFixed(2)}
                      </span>{' '}
                      · {data.kpis.periodOrders}{' '}
                      {data.kpis.periodOrders === 1 ? 'order' : 'orders'} (UTC)
                    </p>
                  </div>

                  <AdminSegmentedControl
                    ariaLabel="Revenue period"
                    value={period}
                    onChange={setPeriod}
                    options={[
                      { id: '7d', label: '7 days' },
                      { id: '30d', label: '30 days' },
                      { id: '90d', label: '90 days' },
                    ]}
                  />
                </div>

                {!hasRevenueActivity ? (
                  <div className="flex-1 min-h-[240px] flex items-center justify-center">
                    <AdminEmptyState
                      icon={<BarChart3 className="w-5 h-5" />}
                      title="No revenue in this period"
                      description="Completed non-cancelled orders within this date window appear here automatically."
                    />
                  </div>
                ) : (
                  <div className="pt-2 flex-1 flex flex-col justify-end">
                    <div className="h-56 flex items-end gap-2 sm:gap-3.5 border-b border-[#EAEFEF] pb-2 relative">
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
                            className="flex-1 h-full flex flex-col justify-end items-center relative"
                          >
                            {isHovered && (
                              <div className="absolute -top-2 z-10 px-2.5 py-1.5 rounded-lg bg-[#0B1F22] text-white text-[11px] whitespace-nowrap shadow-md pointer-events-none tabular-nums">
                                <span className="font-semibold">
                                  ${point.revenue.toFixed(2)}
                                </span>
                                <span className="text-slate-300">
                                  {' '}
                                  · {point.orders} {point.orders === 1 ? 'order' : 'orders'}
                                </span>
                              </div>
                            )}
                            <div className="w-full max-w-[52px] h-full flex items-end">
                              {heightPct > 0 ? (
                                <div
                                  style={{ height: `${heightPct}%` }}
                                  className={`w-full rounded-t-md transition-colors duration-150 ${
                                    isLatest
                                      ? 'bg-[#054A50] hover:bg-[#03373C]'
                                      : 'bg-[#8AC0C7] hover:bg-[#054A50]'
                                  }`}
                                />
                              ) : (
                                <div className="w-full h-1 rounded-full bg-[#EDF1F1]" />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3.5 pt-2.5">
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
              </AdminCard>

              <AdminCard className="xl:col-span-4 flex flex-col justify-between space-y-5">
                <div>
                  <h2 className="font-display font-semibold text-base text-[#0B1F22]">
                    Order status breakdown
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Across {data.kpis.totalOrders}{' '}
                    {data.kpis.totalOrders === 1 ? 'order' : 'orders'}
                  </p>
                </div>

                <div className="space-y-4 flex-1">
                  {data.statusBreakdown.map((item) => {
                    const badge = getStatusBadgeStyle(item.status);
                    return (
                      <div key={item.status} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">{badge.label}</span>
                          <span className="font-semibold text-[#0B1F22] tabular-nums">
                            {item.count}{' '}
                            <span className="text-slate-400 font-normal">
                              ({item.percentage}%)
                            </span>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#EEF2F2] overflow-hidden">
                          <div
                            style={{ width: `${item.percentage}%` }}
                            className={`h-full rounded-full transition-all duration-300 ${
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
                  className="w-full h-9 rounded-lg border border-[#DCE3E3] bg-white text-xs font-semibold text-slate-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <span>Open Order Queue</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </AdminCard>
            </div>

            {/* Best Sellers & Low Stock */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <AdminCard className="xl:col-span-7 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-semibold text-base text-[#0B1F22]">
                      Best-selling eyewear
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ranked by units sold in non-cancelled orders
                    </p>
                  </div>
                  <Link
                    href="/admin/products"
                    className="text-xs font-semibold text-[#054A50] hover:underline whitespace-nowrap"
                  >
                    View catalog
                  </Link>
                </div>

                {data.bestSellers.length === 0 ? (
                  <AdminEmptyState
                    icon={<Glasses className="w-5 h-5" />}
                    title="No sales data yet"
                    description="Best-selling frames appear here once non-cancelled orders are placed."
                  />
                ) : (
                  <div className="divide-y divide-[#F0F4F4]">
                    {data.bestSellers.map((entry, idx) => (
                      <div
                        key={entry.productId}
                        className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 text-xs font-semibold text-slate-400 tabular-nums shrink-0">
                            {idx + 1}.
                          </span>
                          <div className="w-16 h-11 rounded-lg bg-[#F5F8F8] border border-[#E6ECEC] p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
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
                            <p className="text-[13px] font-semibold text-[#0B1F22] truncate">
                              {entry.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate tabular-nums">
                              SKU {entry.sku} · ${entry.price.toFixed(2)}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <p className="text-[13px] font-semibold text-[#0B1F22]">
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
              </AdminCard>

              <AdminCard className="xl:col-span-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-semibold text-base text-[#0B1F22]">
                      Low-stock alerts
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Active frames at or below reorder threshold
                    </p>
                  </div>
                  <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </span>
                </div>

                {data.lowStockAlerts.length === 0 ? (
                  <div className="py-10 text-center rounded-xl border border-dashed border-[#DCE3E3] bg-[#FAFCFC] text-xs text-slate-500">
                    All active catalog frames are above their reorder threshold.
                  </div>
                ) : (
                  <div className="divide-y divide-[#F0F4F4]">
                    {data.lowStockAlerts.slice(0, 5).map((item) => (
                      <div
                        key={item.id}
                        className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[#0B1F22] truncate">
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

                        <AdminButton
                          size="sm"
                          variant="secondary"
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
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {restockingId === item.id ? 'Adding...' : 'Restock +15'}
                          </span>
                        </AdminButton>
                      </div>
                    ))}
                  </div>
                )}
              </AdminCard>
            </div>

            {/* Recent Orders & Recent Customers */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <AdminCard padding="p-0" className="xl:col-span-7 overflow-hidden">
                <div className="px-6 py-4 border-b border-[#EAEFEF] flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-semibold text-base text-[#0B1F22]">
                      Recent orders
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Latest checkout orders
                    </p>
                  </div>
                  {data.recentOrders.length > 0 && (
                    <Link
                      href="/admin/orders"
                      onClick={() => setInspectOrderNumber(null)}
                      className="text-xs font-semibold text-[#054A50] hover:underline whitespace-nowrap"
                    >
                      Manage orders
                    </Link>
                  )}
                </div>

                {data.recentOrders.length === 0 ? (
                  <div className="p-6">
                    <AdminEmptyState
                      icon={<Package className="w-5 h-5" />}
                      title="No orders placed yet"
                      description="Completed checkout orders appear here with live fulfillment statuses."
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr>
                          <th className={ADMIN_TH_CLASS}>Order</th>
                          <th className={ADMIN_TH_CLASS}>Customer</th>
                          <th className={`${ADMIN_TH_CLASS} text-right`}>Items</th>
                          <th className={ADMIN_TH_CLASS}>Status</th>
                          <th className={`${ADMIN_TH_CLASS} text-right`}>Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F4F4]">
                        {data.recentOrders.map((order) => {
                          const badge = getStatusBadgeStyle(order.status);
                          return (
                            <tr
                              key={order.orderNumber}
                              className="hover:bg-[#F9FBFB] transition-colors"
                            >
                              <td className={`${ADMIN_TD_CLASS} whitespace-nowrap`}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectOrderNumber(order.orderNumber);
                                    router.push('/admin/orders');
                                  }}
                                  className="font-semibold text-[#0B1F22] hover:text-[#054A50] hover:underline cursor-pointer tabular-nums"
                                >
                                  #{order.orderNumber}
                                </button>
                              </td>
                              <td
                                className={`${ADMIN_TD_CLASS} truncate max-w-[180px] text-slate-700`}
                              >
                                {order.customerName}
                              </td>
                              <td className={`${ADMIN_TD_CLASS} text-right tabular-nums`}>
                                {order.itemCount}
                              </td>
                              <td className={`${ADMIN_TD_CLASS} whitespace-nowrap`}>
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}
                                >
                                  {badge.label}
                                </span>
                              </td>
                              <td
                                className={`${ADMIN_TD_CLASS} text-right font-semibold text-[#0B1F22] tabular-nums whitespace-nowrap`}
                              >
                                ${order.total.toFixed(2)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </AdminCard>

              <AdminCard className="xl:col-span-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-semibold text-base text-[#0B1F22]">
                      Recent customers
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Newest registered accounts
                    </p>
                  </div>
                  <Link
                    href="/admin/customers"
                    className="text-xs font-semibold text-[#054A50] hover:underline whitespace-nowrap"
                  >
                    View directory
                  </Link>
                </div>

                {data.recentCustomers.length === 0 ? (
                  <AdminEmptyState
                    icon={<Users className="w-5 h-5" />}
                    title="No customers yet"
                    description="Customer accounts created at registration or checkout appear here."
                  />
                ) : (
                  <div className="divide-y divide-[#F0F4F4]">
                    {data.recentCustomers.map((cust) => {
                      const statusBadge = getCustomerStatusBadgeStyle(cust.status);
                      return (
                        <div
                          key={cust.id}
                          className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-[13px] font-semibold text-[#0B1F22] truncate">
                                {cust.name}
                              </p>
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${statusBadge.bg} ${statusBadge.text} ${statusBadge.border}`}
                              >
                                {statusBadge.label}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {cust.email} · {formatAdminDate(cust.createdAt)}
                            </p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <p className="text-[13px] font-semibold text-[#0B1F22]">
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
              </AdminCard>
            </div>
          </>
        ) : null}
      </div>
    </AdminGuardLayout>
  );
}
