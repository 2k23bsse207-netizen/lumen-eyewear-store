'use client';

import { useEffect, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Mail,
  RefreshCw,
  Search,
  ShoppingBag,
  UserCheck,
  UserMinus,
  Users,
  UserX,
} from 'lucide-react';
import {
  formatAdminDate,
  getCustomerStatusBadgeStyle,
} from '@/lib/adminAnalytics';
import type {
  AdminCustomerStatus,
  AdminCustomerSummary,
} from '@/lib/adminOpsShared';
import { useAdmin } from '@/context/AdminContext';
import { useAdminCustomersQuery } from '@/hooks/useAdminOps';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import {
  ADMIN_TD_CLASS,
  ADMIN_TH_CLASS,
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminDrawer,
  AdminEmptyState,
  AdminInput,
  AdminPageHeader,
  AdminSelect,
  AdminStatCard,
  type AdminBadgeTone,
} from '@/components/admin/ui/AdminUI';

function customerInitials(customer: AdminCustomerSummary): string {
  const first = customer.firstName?.trim()?.[0] ?? customer.name?.trim()?.[0] ?? '';
  const last =
    customer.lastName?.trim()?.[0] ??
    customer.name?.trim()?.split(/\s+/)[1]?.[0] ??
    '';
  const combined = `${first}${last}`.toUpperCase();
  return combined || 'C';
}

function customerBadgeTone(status: AdminCustomerStatus): AdminBadgeTone {
  if (status === 'active') return 'emerald';
  if (status === 'suspended') return 'rose';
  return 'slate';
}

export function AdminCustomersClient() {
  const { isAdminAuthenticated } = useAdmin();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AdminCustomerStatus>('all');
  const [page, setPage] = useState(1);
  const [selectedCustomer, setSelectedCustomer] =
    useState<AdminCustomerSummary | null>(null);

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

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setStatusFilter('all');
    setPage(1);
  };

  return (
    <AdminGuardLayout>
      <div className="space-y-6">
        <AdminPageHeader
          title="Customers"
          description="Privacy-safe directory of registered customer accounts and order activity. Sensitive credentials and private settings are excluded."
          meta={
            data
              ? `${data.summary.total.toLocaleString('en-US')} total · ${data.summary.active.toLocaleString('en-US')} active`
              : undefined
          }
        />

        {/* Summary KPI Strip */}
        {data && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <AdminStatCard
              label="Total Customers"
              value={data.summary.total.toLocaleString('en-US')}
              icon={<Users className="w-4 h-4" />}
              emphasis="teal"
              onClick={() => {
                setStatusFilter('all');
                setPage(1);
              }}
            />
            <AdminStatCard
              label="Active"
              value={data.summary.active.toLocaleString('en-US')}
              icon={<UserCheck className="w-4 h-4" />}
              emphasis="emerald"
              onClick={() => {
                setStatusFilter('active');
                setPage(1);
              }}
            />
            <AdminStatCard
              label="Inactive"
              value={data.summary.inactive.toLocaleString('en-US')}
              icon={<UserMinus className="w-4 h-4" />}
              emphasis="default"
              onClick={() => {
                setStatusFilter('inactive');
                setPage(1);
              }}
            />
            <AdminStatCard
              label="Suspended"
              value={data.summary.suspended.toLocaleString('en-US')}
              icon={<UserX className="w-4 h-4" />}
              emphasis="rose"
              onClick={() => {
                setStatusFilter('suspended');
                setPage(1);
              }}
            />
          </section>
        )}

        {/* Toolbar */}
        <AdminCard padding="p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <AdminInput
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by customer name or email..."
                className="pl-9"
              />
            </div>

            <div className="flex items-center gap-2">
              <AdminSelect
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'all' | AdminCustomerStatus);
                  setPage(1);
                }}
                aria-label="Filter by customer status"
                className="cursor-pointer font-medium"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="suspended">Suspended</option>
              </AdminSelect>

              {hasFilters && (
                <AdminButton variant="ghost" size="sm" onClick={resetFilters}>
                  Reset
                </AdminButton>
              )}
            </div>
          </div>
        </AdminCard>

        {/* Error State */}
        {customersQuery.isError && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50/80 px-5 py-4 flex items-center justify-between gap-4"
          >
            <p className="text-[13px] font-medium text-rose-800">
              {customersQuery.error instanceof Error
                ? customersQuery.error.message
                : 'Unable to load customer directory.'}
            </p>
            <AdminButton
              variant="secondary"
              size="sm"
              onClick={() => void customersQuery.refetch()}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </AdminButton>
          </div>
        )}

        {/* Table Surface */}
        <AdminCard padding="p-0" className="overflow-hidden">
          {customersQuery.isLoading && !data ? (
            <div className="p-14 text-center text-[13px] text-slate-500" aria-busy="true">
              Loading customers...
            </div>
          ) : customers.length === 0 ? (
            <div className="p-6">
              <AdminEmptyState
                icon={<Users className="w-5 h-5" />}
                title={
                  hasFilters
                    ? 'No customers match those filters'
                    : 'No registered customers yet'
                }
                description={
                  hasFilters
                    ? 'Try adjusting your search query or clearing the status filter.'
                    : 'Registered storefront customer accounts will appear here automatically.'
                }
                action={
                  hasFilters ? (
                    <AdminButton variant="secondary" size="sm" onClick={resetFilters}>
                      Reset Filters
                    </AdminButton>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr>
                      <th className={ADMIN_TH_CLASS}>Customer</th>
                      <th className={ADMIN_TH_CLASS}>Status</th>
                      <th className={ADMIN_TH_CLASS}>Joined</th>
                      <th className={`${ADMIN_TH_CLASS} text-right`}>Orders</th>
                      <th className={`${ADMIN_TH_CLASS} text-right`}>Total Spent</th>
                      <th className={`${ADMIN_TH_CLASS} text-right`}>Last Order</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F4F4]">
                    {customers.map((customer) => {
                      const badge = getCustomerStatusBadgeStyle(customer.status);
                      return (
                        <tr
                          key={customer.id}
                          onClick={() => setSelectedCustomer(customer)}
                          className="hover:bg-[#F7FAFA] transition-colors cursor-pointer"
                        >
                          <td className={ADMIN_TD_CLASS}>
                            <div className="flex items-center gap-3 min-w-[200px]">
                              <div className="w-9 h-9 rounded-full bg-[#EDF5F6] border border-[#D3E5E7] text-[#054A50] text-xs font-bold flex items-center justify-center shrink-0">
                                {customerInitials(customer)}
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-[#0B1F22] truncate max-w-[200px]">
                                  {customer.name}
                                </p>
                                <p className="text-[11.5px] text-slate-500 truncate max-w-[240px]">
                                  {customer.email}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className={`${ADMIN_TD_CLASS} whitespace-nowrap`}>
                            <AdminBadge tone={customerBadgeTone(customer.status)}>
                              {badge.label}
                            </AdminBadge>
                          </td>
                          <td className={`${ADMIN_TD_CLASS} text-slate-600 whitespace-nowrap tabular-nums`}>
                            {formatAdminDate(customer.createdAt)}
                          </td>
                          <td
                            className={`${ADMIN_TD_CLASS} text-right font-semibold text-[#0B1F22] tabular-nums whitespace-nowrap`}
                          >
                            {customer.ordersCount}
                          </td>
                          <td
                            className={`${ADMIN_TD_CLASS} text-right font-bold text-[#0B1F22] tabular-nums whitespace-nowrap`}
                          >
                            ${customer.totalSpent.toFixed(2)}
                          </td>
                          <td
                            className={`${ADMIN_TD_CLASS} text-right text-slate-600 whitespace-nowrap tabular-nums`}
                          >
                            {customer.lastOrderAt
                              ? formatAdminDate(customer.lastOrderAt)
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="px-4 py-3 border-t border-[#EAEFEF] bg-[#FAFCFC] flex items-center justify-between text-xs text-slate-600">
                <span className="tabular-nums">
                  Page {data?.page ?? page} of {totalPages} ({data?.total ?? 0}{' '}
                  {(data?.total ?? 0) === 1 ? 'customer' : 'customers'})
                </span>
                <div className="flex items-center gap-2">
                  <AdminButton
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </AdminButton>
                  <AdminButton
                    variant="secondary"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </AdminButton>
                </div>
              </div>
            </>
          )}
        </AdminCard>
      </div>

      {/* Customer Details Drawer (privacy-safe fields only) */}
      <AdminDrawer
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedCustomer(null)}
        title={selectedCustomer?.name ?? 'Customer Details'}
        subtitle={selectedCustomer?.email}
        width="max-w-md"
        footer={
          <AdminButton variant="secondary" onClick={() => setSelectedCustomer(null)}>
            Close
          </AdminButton>
        }
      >
        {selectedCustomer && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-[#E5EAEA] bg-white p-5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-[#EDF5F6] border border-[#D3E5E7] text-[#054A50] text-sm font-bold flex items-center justify-center shrink-0">
                {customerInitials(selectedCustomer)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display font-bold text-base text-[#0B1F22] truncate">
                  {selectedCustomer.name}
                </p>
                <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 truncate">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{selectedCustomer.email}</span>
                </div>
                <div className="mt-2">
                  <AdminBadge tone={customerBadgeTone(selectedCustomer.status)}>
                    {getCustomerStatusBadgeStyle(selectedCustomer.status).label}
                  </AdminBadge>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#E5EAEA] bg-white p-4">
                <p className="text-[11.5px] font-medium text-slate-500 flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-[#054A50]" />
                  Orders Placed
                </p>
                <p className="font-display font-bold text-2xl text-[#0B1F22] mt-2 tabular-nums">
                  {selectedCustomer.ordersCount}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E5EAEA] bg-white p-4">
                <p className="text-[11.5px] font-medium text-slate-500">Total Spent</p>
                <p className="font-display font-bold text-2xl text-[#0B1F22] mt-2 tabular-nums">
                  ${selectedCustomer.totalSpent.toFixed(2)}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5EAEA] bg-white divide-y divide-[#F0F4F4] text-[13px]">
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-slate-500 flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Member since
                </span>
                <span className="font-semibold text-[#0B1F22] tabular-nums">
                  {formatAdminDate(selectedCustomer.createdAt)}
                </span>
              </div>
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-slate-500">Last order</span>
                <span className="font-semibold text-[#0B1F22] tabular-nums">
                  {selectedCustomer.lastOrderAt
                    ? formatAdminDate(selectedCustomer.lastOrderAt)
                    : 'No orders yet'}
                </span>
              </div>
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-slate-500">Average order value</span>
                <span className="font-semibold text-[#0B1F22] tabular-nums">
                  {selectedCustomer.ordersCount > 0
                    ? `$${(
                        selectedCustomer.totalSpent / selectedCustomer.ordersCount
                      ).toFixed(2)}`
                    : '—'}
                </span>
              </div>
            </div>

            <p className="text-[11.5px] leading-relaxed text-slate-500 px-1">
              Passwords, payment methods, saved prescriptions, and private account
              preferences are never exposed in the admin directory.
            </p>
          </div>
        )}
      </AdminDrawer>
    </AdminGuardLayout>
  );
}
