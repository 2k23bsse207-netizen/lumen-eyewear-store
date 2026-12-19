'use client';

import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import {
  formatAdminDate,
  getCustomerStatusBadgeStyle,
} from '@/lib/adminAnalytics';
import type { AdminCustomerStatus } from '@/lib/adminOpsShared';
import { useAdmin } from '@/context/AdminContext';
import { useAdminCustomersQuery } from '@/hooks/useAdminOps';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';

export function AdminCustomersClient() {
  const { isAdminAuthenticated } = useAdmin();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AdminCustomerStatus>('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const customersQuery = useAdminCustomersQuery(
    {
      q: debouncedQuery || undefined,
      status: statusFilter,
      page,
      limit: 20,
    },
    isAdminAuthenticated
  );

  const data = customersQuery.data;
  const customers = data?.items ?? [];
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const hasFilters = Boolean(debouncedQuery) || statusFilter !== 'all';

  return (
    <AdminGuardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display font-extrabold text-2xl text-slate-950">
              Customer Directory
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Privacy-safe view of registered customer accounts and order activity. Sensitive credentials and private settings are excluded.
            </p>
          </div>
          {data && (
            <div className="text-xs text-slate-500 tabular-nums">
              {data.summary.total} total · {data.summary.active} active
            </div>
          )}
        </div>

        {/* Summary Cards */}
        {data && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Total Customers</p>
              <p className="font-display font-extrabold text-2xl text-slate-950 mt-1 tabular-nums">
                {data.summary.total}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Active</p>
              <p className="font-display font-extrabold text-2xl text-emerald-700 mt-1 tabular-nums">
                {data.summary.active}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Inactive</p>
              <p className="font-display font-extrabold text-2xl text-slate-700 mt-1 tabular-nums">
                {data.summary.inactive}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Suspended</p>
              <p className="font-display font-extrabold text-2xl text-rose-700 mt-1 tabular-nums">
                {data.summary.suspended}
              </p>
            </div>
          </section>
        )}

        {/* Toolbar */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by customer name or email..."
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#054A50]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | AdminCustomerStatus);
              setPage(1);
            }}
            aria-label="Filter by customer status"
            className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#054A50] cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="suspended">Suspended</option>
          </select>
        </section>

        {/* Error State */}
        {customersQuery.isError && (
          <section className="rounded-xl border border-rose-200 bg-rose-50/70 p-5 flex items-center justify-between gap-4">
            <p className="text-xs font-medium text-rose-800">
              {customersQuery.error instanceof Error
                ? customersQuery.error.message
                : 'Unable to load customer directory.'}
            </p>
            <button
              type="button"
              onClick={() => void customersQuery.refetch()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </section>
        )}

        {/* Table */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {customersQuery.isLoading && !data ? (
            <div className="p-12 text-center text-sm text-slate-500" aria-busy="true">
              Loading customers...
            </div>
          ) : customers.length === 0 ? (
            <div className="p-12 text-center space-y-2.5">
              <Users className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="font-display font-bold text-base text-slate-950">
                {hasFilters
                  ? 'No customers match those filters'
                  : 'No registered customers yet'}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedQuery('');
                    setStatusFilter('all');
                    setPage(1);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-semibold">
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Joined</th>
                      <th className="py-3 px-3 text-right">Orders</th>
                      <th className="py-3 px-3 text-right">Total Spent</th>
                      <th className="py-3 px-4 text-right">Last Order</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customers.map((customer) => {
                      const badge = getCustomerStatusBadgeStyle(customer.status);
                      return (
                        <tr key={customer.id} className="hover:bg-slate-50/80">
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-950 truncate max-w-[200px]">
                              {customer.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate max-w-[240px]">
                              {customer.email}
                            </p>
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                            {formatAdminDate(customer.createdAt)}
                          </td>
                          <td className="py-3.5 px-3 text-right font-semibold text-slate-900 tabular-nums">
                            {customer.ordersCount}
                          </td>
                          <td className="py-3.5 px-3 text-right font-bold text-slate-950 tabular-nums">
                            ${customer.totalSpent.toFixed(2)}
                          </td>
                          <td className="py-3.5 px-4 text-right text-slate-600 whitespace-nowrap">
                            {formatAdminDate(customer.lastOrderAt)}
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
                  Page {data?.page ?? page} of {totalPages} ({data?.total ?? 0} customers)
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
    </AdminGuardLayout>
  );
}
