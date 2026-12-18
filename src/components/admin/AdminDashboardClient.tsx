'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  DollarSign,
  Glasses,
  Package,
  Plus,
  ShoppingBag,
  Users,
} from 'lucide-react';
import {
  computeBestSellingProducts,
  computeCustomerDirectory,
  computeOrderStatusBreakdown,
  getRevenueChartSeries,
  getStatusBadgeStyle,
  RevenuePeriod,
} from '@/lib/adminAnalytics';
import { useAdmin } from '@/context/AdminContext';
import { useAuth } from '@/context/AuthContext';
import { useStore } from '@/context/StoreContext';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';

export function AdminDashboardClient() {
  const router = useRouter();
  const { setInspectOrderNumber } = useAdmin();
  const { currentUser } = useAuth();
  const { catalogProducts: products, allOrders: orders, quickRestockProduct } = useStore();

  const [period, setPeriod] = useState<RevenuePeriod>('7d');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const registeredCustomers = useMemo(
    () => (currentUser ? [currentUser] : []),
    [currentUser]
  );

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'Cancelled (Demo)'),
    [orders]
  );

  const totalLiveRevenue = useMemo(
    () => activeOrders.reduce((sum, o) => sum + o.pricing.total, 0),
    [activeOrders]
  );

  const activeProductsCount = useMemo(
    () => products.filter((p) => p.status !== 'inactive').length,
    [products]
  );

  const lowStockProducts = useMemo(
    () =>
      products
        .filter((p) => (p.stock ?? 25) <= 10)
        .sort((a, b) => (a.stock ?? 25) - (b.stock ?? 25)),
    [products]
  );

  const customerDirectory = useMemo(
    () => computeCustomerDirectory(registeredCustomers, orders),
    [registeredCustomers, orders]
  );

  const revenueSeries = useMemo(
    () => getRevenueChartSeries(period, orders),
    [period, orders]
  );

  const maxRevenue = useMemo(
    () => Math.max(...revenueSeries.map((pt) => pt.revenue), 100),
    [revenueSeries]
  );

  const periodTotalRevenue = useMemo(
    () => revenueSeries.reduce((sum, pt) => sum + pt.revenue, 0),
    [revenueSeries]
  );

  const periodTotalOrders = useMemo(
    () => revenueSeries.reduce((sum, pt) => sum + pt.orders, 0),
    [revenueSeries]
  );

  const statusBreakdown = useMemo(
    () => computeOrderStatusBreakdown(orders),
    [orders]
  );

  const bestSellers = useMemo(
    () => computeBestSellingProducts(products, orders, 5),
    [products, orders]
  );

  const recentOrders = orders.slice(0, 5);
  const pendingLabCount = orders.filter(
    (o) =>
      !o.status ||
      o.status === 'Confirmed (Demo)' ||
      o.status === 'Processing Optical Lab (Demo)'
  ).length;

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
              Live storefront metrics calculated from your catalog, checkout orders, and customer records.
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

        {/* 4 KPI Statistics Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Revenue</span>
              <DollarSign className="w-4 h-4 text-[#054A50]" />
            </div>
            <p className="font-display font-extrabold text-2xl text-slate-950 mt-2.5 tabular-nums">
              ${totalLiveRevenue.toFixed(2)}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {activeOrders.length} active checkout {activeOrders.length === 1 ? 'order' : 'orders'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Orders</span>
              <ShoppingBag className="w-4 h-4 text-[#054A50]" />
            </div>
            <p className="font-display font-extrabold text-2xl text-slate-950 mt-2.5 tabular-nums">
              {orders.length}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {pendingLabCount} awaiting fulfillment
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Customers</span>
              <Users className="w-4 h-4 text-[#054A50]" />
            </div>
            <p className="font-display font-extrabold text-2xl text-slate-950 mt-2.5 tabular-nums">
              {customerDirectory.length}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {registeredCustomers.length} registered accounts
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Products</span>
              <Glasses className="w-4 h-4 text-[#054A50]" />
            </div>
            <p className="font-display font-extrabold text-2xl text-slate-950 mt-2.5 tabular-nums">
              {products.length}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {activeProductsCount} active · {lowStockProducts.length} low stock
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
                  Period total: <strong className="text-slate-900">${periodTotalRevenue.toFixed(2)}</strong> · {periodTotalOrders} orders (baseline demo + live checkout)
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

            {/* Interactive Bar Chart */}
            <div className="pt-2">
              <div className="h-56 flex items-end gap-2 sm:gap-4 border-b border-slate-200 pb-2 relative">
                {revenueSeries.map((point, idx) => {
                  const heightPct = Math.max(8, Math.round((point.revenue / maxRevenue) * 100));
                  const isHovered = hoveredIdx === idx;
                  const isLatest = idx === revenueSeries.length - 1;
                  return (
                    <div
                      key={point.label}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      className="flex-1 h-full flex flex-col justify-end items-center group relative"
                    >
                      {isHovered && (
                        <div className="absolute -top-2 z-10 px-2.5 py-1.5 rounded-lg bg-slate-950 text-white text-[11px] whitespace-nowrap shadow-md pointer-events-none tabular-nums">
                          <span className="font-bold">${point.revenue.toFixed(2)}</span>
                          <span className="text-slate-300"> · {point.orders} orders</span>
                        </div>
                      )}
                      <div className="w-full max-w-[54px] h-full flex items-end">
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full rounded-t-md transition-colors ${
                            isLatest
                              ? 'bg-[#054A50] hover:bg-[#03373C]'
                              : 'bg-[#7BB7C4] hover:bg-[#054A50]'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 sm:gap-4 pt-2">
                {revenueSeries.map((point) => (
                  <div key={point.label} className="flex-1 text-center min-w-0">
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
          </section>

          {/* Order Status Distribution */}
          <section className="xl:col-span-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 flex flex-col justify-between space-y-5">
            <div>
              <h2 className="font-display font-bold text-base text-slate-950">
                Order Status Distribution
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Breakdown across {orders.length} checkout {orders.length === 1 ? 'order' : 'orders'}
              </p>
            </div>

            <div className="space-y-3.5 flex-1">
              {statusBreakdown.map((item) => {
                const badge = getStatusBadgeStyle(item.status);
                return (
                  <div key={item.status} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{item.shortLabel}</span>
                      <span className="font-semibold text-slate-950 tabular-nums">
                        {item.count} ({item.percentage}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        style={{ width: `${item.percentage}%` }}
                        className={`h-full rounded-full transition-all ${
                          item.status === 'Cancelled (Demo)'
                            ? 'bg-rose-500'
                            : item.status === 'Delivered (Demo)'
                            ? 'bg-emerald-600'
                            : item.status === 'Shipped (Demo)'
                            ? 'bg-sky-600'
                            : item.status === 'Processing Optical Lab (Demo)'
                            ? 'bg-amber-500'
                            : 'bg-[#054A50]'
                        }`}
                      />
                    </div>
                    <span className="sr-only">{badge.label}</span>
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
                  {orders.length > 0
                    ? 'Ranked by live order units and top catalog ratings'
                    : 'Ranked by customer catalog rating until checkout orders arrive'}
                </p>
              </div>
              <Link
                href="/admin/products"
                className="text-xs font-semibold text-[#054A50] hover:underline"
              >
                View Catalog
              </Link>
            </div>

            <div className="divide-y divide-slate-100">
              {bestSellers.map((entry, idx) => (
                <div
                  key={entry.product.id}
                  className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-5 text-xs font-semibold text-slate-400 tabular-nums shrink-0">
                      {idx + 1}.
                    </span>
                    <div className="w-16 h-11 rounded-lg bg-[#F5F9FA] border border-slate-200/80 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                      {entry.product.imageUrl ? (
                        <img
                          src={entry.product.imageUrl}
                          alt={entry.product.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <EyewearFrameSVG
                          shape={entry.product.shape}
                          swatch={entry.product.swatches[0]}
                          lensType={entry.product.lensType || 'clear'}
                          variant="front"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-950 truncate">
                        {entry.product.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        SKU {entry.product.sku} · ${entry.product.price.toFixed(2)} · ★ {entry.product.rating.toFixed(1)}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    {entry.fromLiveOrders ? (
                      <>
                        <p className="text-sm font-bold text-slate-950">
                          {entry.unitsSold} sold
                        </p>
                        <p className="text-xs text-slate-500">
                          ${entry.revenue.toFixed(2)}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-xs font-semibold text-slate-700">
                          {entry.product.reviewCount} reviews
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {entry.product.stock ?? 25} in stock
                        </p>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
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

            {lowStockProducts.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                All catalog frames have healthy inventory levels above 10 units.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {lowStockProducts.slice(0, 5).map((item) => {
                  const stockQty = item.stock ?? 0;
                  return (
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
                              stockQty <= 5 ? 'text-rose-700' : 'text-amber-700'
                            }`}
                          >
                            {stockQty} left
                          </span>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => quickRestockProduct(item.id, 15)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Restock +15</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Recent Activity Row: Recent Orders Table + Recent Customer Registrations */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Recent Orders Table */}
          <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-base text-slate-950">
                  Recent Orders
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Live checkout orders stored in browser history
                </p>
              </div>
              {orders.length > 0 && (
                <Link
                  href="/admin/orders"
                  onClick={() => setInspectOrderNumber(null)}
                  className="text-xs font-semibold text-[#054A50] hover:underline"
                >
                  Manage Orders
                </Link>
              )}
            </div>

            {recentOrders.length === 0 ? (
              <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                <Package className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">No checkout orders yet</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Complete a checkout order on the storefront to watch live orders, lens prescriptions, and revenue update here.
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
                    {recentOrders.map((order) => {
                      const count = order.items.reduce((s, i) => s + i.quantity, 0);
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
                            {order.contact.firstName} {order.contact.lastName}
                          </td>
                          <td className="py-3 pr-3 text-slate-600 tabular-nums">{count}</td>
                          <td className="py-3 pr-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3 text-right font-bold text-slate-950 tabular-nums">
                            ${order.pricing.total.toFixed(2)}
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
                  Recent Customer Registrations
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Registered demo accounts &amp; checkout buyers
                </p>
              </div>
              <Users className="w-4 h-4 text-[#054A50] shrink-0" />
            </div>

            <div className="divide-y divide-slate-100">
              {customerDirectory.slice(0, 5).map((cust) => (
                <div
                  key={cust.id}
                  className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-950 truncate">
                      {cust.name}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {cust.email} · Joined {cust.memberSince}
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
              ))}
            </div>
          </section>
        </div>
      </div>
    </AdminGuardLayout>
  );
}
