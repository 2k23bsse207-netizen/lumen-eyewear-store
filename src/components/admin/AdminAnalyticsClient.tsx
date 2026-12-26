'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Clock,
  DollarSign,
  Glasses,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import {
  getStatusBadgeStyle,
  type RevenuePeriod,
} from '@/lib/adminAnalytics';
import { useAdmin } from '@/context/AdminContext';
import { useAdminAnalyticsQuery } from '@/hooks/useAdminOps';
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

export function AdminAnalyticsClient() {
  const { isAdminAuthenticated } = useAdmin();
  const [period, setPeriod] = useState<RevenuePeriod>('30d');
  const [chartMetric, setChartMetric] = useState<'revenue' | 'orders'>('revenue');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const analyticsQuery = useAdminAnalyticsQuery(period, isAdminAuthenticated);
  const data = analyticsQuery.data;

  const series = useMemo(() => data?.revenueSeries ?? [], [data?.revenueSeries]);
  const maxVal = useMemo(() => {
    const values = series.map((pt) => (chartMetric === 'revenue' ? pt.revenue : pt.orders));
    return Math.max(...values, 1);
  }, [series, chartMetric]);

  const hasActivity = useMemo(
    () => series.some((pt) => pt.revenue > 0 || pt.orders > 0),
    [series]
  );

  const avgOrderValue = useMemo(() => {
    if (!data || data.kpis.periodOrders <= 0) return 0;
    return data.kpis.periodRevenue / data.kpis.periodOrders;
  }, [data]);

  return (
    <AdminGuardLayout>
      <div className="space-y-6">
        <AdminPageHeader
          title="Analytics"
          description="Server-derived sales, order velocity, and top-performing eyewear across your store."
          actions={
            <AdminSegmentedControl
              ariaLabel="Analytics timeframe"
              value={period}
              onChange={setPeriod}
              options={[
                { id: '7d', label: '7 days' },
                { id: '30d', label: '30 days' },
                { id: '90d', label: '90 days' },
              ]}
            />
          }
        />

        {analyticsQuery.isError && !data && (
          <section className="rounded-2xl border border-rose-200 bg-rose-50/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-rose-900">Unable to load analytics</p>
              <p className="text-xs text-rose-700 mt-0.5">
                {analyticsQuery.error instanceof Error
                  ? analyticsQuery.error.message
                  : 'Please try refreshing.'}
              </p>
            </div>
            <AdminButton
              size="sm"
              variant="secondary"
              onClick={() => void analyticsQuery.refetch()}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </AdminButton>
          </section>
        )}

        {analyticsQuery.isLoading && !data ? (
          <div className="space-y-6" aria-busy="true">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className={`${ADMIN_SURFACE_CLASS} h-[126px] animate-pulse`}
                />
              ))}
            </div>
            <div className={`${ADMIN_SURFACE_CLASS} h-[380px] animate-pulse`} />
          </div>
        ) : data ? (
          <>
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <AdminStatCard
                label={`Revenue (${period})`}
                value={`$${data.kpis.periodRevenue.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}`}
                hint={`All-time: $${data.kpis.totalRevenue.toFixed(2)}`}
                icon={<DollarSign className="w-4 h-4" />}
                emphasis="teal"
              />
              <AdminStatCard
                label={`Orders (${period})`}
                value={data.kpis.periodOrders}
                hint={`All-time: ${data.kpis.totalOrders} total orders`}
                icon={<ShoppingBag className="w-4 h-4" />}
              />
              <AdminStatCard
                label="Average order value"
                value={`$${avgOrderValue.toFixed(2)}`}
                hint={
                  data.kpis.periodOrders > 0
                    ? `Across ${data.kpis.periodOrders} non-cancelled orders`
                    : 'No non-cancelled orders in window'
                }
                icon={<TrendingUp className="w-4 h-4" />}
                emphasis="emerald"
              />
              <AdminStatCard
                label="Awaiting fulfillment"
                value={data.kpis.pendingFulfillmentCount}
                hint="Confirmed or in optical lab"
                icon={<Clock className="w-4 h-4" />}
                emphasis={data.kpis.pendingFulfillmentCount > 0 ? 'amber' : 'default'}
              />
            </section>

            {/* Primary Chart */}
            <AdminCard className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-semibold text-base text-[#0B1F22]">
                    {chartMetric === 'revenue' ? 'Daily revenue' : 'Daily orders'} ({period})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Excludes cancelled orders · UTC buckets
                  </p>
                </div>
                <AdminSegmentedControl
                  ariaLabel="Chart metric"
                  value={chartMetric}
                  onChange={setChartMetric}
                  options={[
                    { id: 'revenue', label: 'Revenue' },
                    { id: 'orders', label: 'Orders' },
                  ]}
                />
              </div>

              {!hasActivity ? (
                <AdminEmptyState
                  icon={<BarChart3 className="w-5 h-5" />}
                  title="No order activity in this period"
                  description="Switch to a wider timeframe or wait for completed checkout orders to populate this view."
                />
              ) : (
                <div>
                  <div className="h-72 flex items-end gap-1.5 sm:gap-2.5 border-b border-[#EAEFEF] pb-2 relative">
                    {series.map((pt, idx) => {
                      const val = chartMetric === 'revenue' ? pt.revenue : pt.orders;
                      const heightPct =
                        val > 0 ? Math.max(6, Math.round((val / maxVal) * 100)) : 0;
                      const isHovered = hoveredIdx === idx;
                      return (
                        <div
                          key={pt.dateKey}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                          className="flex-1 h-full flex flex-col justify-end items-center relative"
                        >
                          {isHovered && (
                            <div className="absolute -top-2 z-10 px-2.5 py-1.5 rounded-lg bg-[#0B1F22] text-white text-[11px] whitespace-nowrap shadow-md pointer-events-none tabular-nums">
                              <span className="font-semibold">{pt.label}:</span>{' '}
                              {chartMetric === 'revenue'
                                ? `$${pt.revenue.toFixed(2)}`
                                : `${pt.orders} orders`}
                            </div>
                          )}
                          <div className="w-full max-w-[44px] h-full flex items-end">
                            {heightPct > 0 ? (
                              <div
                                style={{ height: `${heightPct}%` }}
                                className={`w-full rounded-t-md transition-colors duration-150 ${
                                  isHovered ? 'bg-[#03373C]' : 'bg-[#054A50]/80'
                                }`}
                              />
                            ) : (
                              <div className="w-full h-1 rounded-full bg-[#EEF2F2]" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2.5 pt-2.5">
                    {series.map((pt, idx) => {
                      const showLabel =
                        series.length <= 14 || idx % Math.ceil(series.length / 10) === 0 || idx === series.length - 1;
                      return (
                        <div key={pt.dateKey} className="flex-1 text-center min-w-0">
                          <span className="block text-[10px] font-medium text-slate-500 truncate">
                            {showLabel ? pt.label : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </AdminCard>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Best Sellers Table */}
              <AdminCard padding="p-0" className="xl:col-span-8 overflow-hidden">
                <div className="px-6 py-4 border-b border-[#EAEFEF] flex items-center justify-between">
                  <div>
                    <h2 className="font-display font-semibold text-base text-[#0B1F22]">
                      Top frames by revenue
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Persisted line items across non-cancelled orders
                    </p>
                  </div>
                  <Link
                    href="/admin/products"
                    className="text-xs font-semibold text-[#054A50] hover:underline"
                  >
                    Open catalog
                  </Link>
                </div>

                {data.bestSellers.length === 0 ? (
                  <div className="p-6">
                    <AdminEmptyState
                      icon={<Glasses className="w-5 h-5" />}
                      title="No frame sales yet"
                      description="Product performance appears here after orders are placed."
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr>
                          <th className={ADMIN_TH_CLASS}>Frame</th>
                          <th className={ADMIN_TH_CLASS}>SKU</th>
                          <th className={`${ADMIN_TH_CLASS} text-right`}>Units sold</th>
                          <th className={`${ADMIN_TH_CLASS} text-right`}>Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F4F4]">
                        {data.bestSellers.map((entry) => (
                          <tr key={entry.productId} className="hover:bg-[#F9FBFB]">
                            <td className={ADMIN_TD_CLASS}>
                              <div className="flex items-center gap-3">
                                <div className="w-14 h-10 rounded-lg bg-[#F5F8F8] border border-[#E6ECEC] p-1 flex items-center justify-center shrink-0 overflow-hidden">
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
                                <span className="font-semibold text-[#0B1F22] truncate">
                                  {entry.name}
                                </span>
                              </div>
                            </td>
                            <td className={`${ADMIN_TD_CLASS} font-mono text-xs text-slate-500`}>
                              {entry.sku}
                            </td>
                            <td className={`${ADMIN_TD_CLASS} text-right tabular-nums`}>
                              {entry.unitsSold}
                            </td>
                            <td
                              className={`${ADMIN_TD_CLASS} text-right font-semibold text-[#0B1F22] tabular-nums`}
                            >
                              ${entry.revenue.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </AdminCard>

              {/* Status Distribution */}
              <AdminCard className="xl:col-span-4 space-y-4">
                <div>
                  <h2 className="font-display font-semibold text-base text-[#0B1F22]">
                    Fulfillment status mix
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {data.kpis.totalOrders} total orders
                  </p>
                </div>

                <div className="space-y-4">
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
              </AdminCard>
            </div>
          </>
        ) : null}
      </div>
    </AdminGuardLayout>
  );
}
