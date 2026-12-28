'use client';

import { ReactNode, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAdmin } from '@/context/AdminContext';
import { useShowToast } from '@/context/ToastContext';
import { useAdminAnalyticsQuery } from '@/hooks/useAdminOps';
import {
  useAdminNotificationsQuery,
  useAdminNotificationsRealtime,
  useMarkAdminNotificationReadMutation,
  useMarkAllAdminNotificationsReadMutation,
} from '@/hooks/useAdminNotifications';
import { useAdminInventoryRealtime } from '@/hooks/useRealtimeInventory';
import { useAdminOrdersRealtime } from '@/hooks/useRealtimeOrders';
import {
  AdminLayout,
  AdminNavTab,
  AdminNotificationItem,
} from '@/components/admin/AdminLayout';

function resolveAdminTab(pathname: string | null): AdminNavTab {
  if (!pathname) return 'dashboard';
  if (pathname.startsWith('/admin/analytics')) return 'analytics';
  if (pathname.startsWith('/admin/products')) return 'products';
  if (pathname.startsWith('/admin/customization')) return 'customization';
  if (pathname.startsWith('/admin/discounts')) return 'discounts';
  if (pathname.startsWith('/admin/coupons')) return 'coupons';
  if (pathname.startsWith('/admin/promotions')) return 'coupons';
  if (pathname.startsWith('/admin/campaigns')) return 'campaigns';
  if (pathname.startsWith('/admin/inventory')) return 'inventory';
  if (pathname.startsWith('/admin/orders')) return 'orders';
  if (pathname.startsWith('/admin/customers')) return 'customers';
  return 'dashboard';
}

export function AdminGuardLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const showToast = useShowToast();
  const {
    hasHydrated: adminHydrated,
    currentAdmin,
    isAdminAuthenticated,
    setInspectOrderNumber,
    setAdminRedirectPath,
    consumeAdminRedirectSuppression,
    signOutAdmin,
  } = useAdmin();

  const adminEnabled = adminHydrated && isAdminAuthenticated;
  const analyticsQuery = useAdminAnalyticsQuery('7d', adminEnabled);
  const notificationsQuery = useAdminNotificationsQuery(20, adminEnabled);
  const markReadMutation = useMarkAdminNotificationReadMutation(20);
  const markAllReadMutation = useMarkAllAdminNotificationsReadMutation(20);

  useAdminNotificationsRealtime(adminEnabled, {
    limit: 20,
    onIncoming: (notification) => {
      showToast(notification.title);
    },
  });
  useAdminInventoryRealtime(adminEnabled);
  useAdminOrdersRealtime(adminEnabled);

  useEffect(() => {
    if (!adminHydrated) return;
    if (!isAdminAuthenticated) {
      if (consumeAdminRedirectSuppression()) {
        router.replace('/admin/login');
        return;
      }
      if (pathname) setAdminRedirectPath(pathname);
      router.replace('/admin/login');
    }
  }, [
    adminHydrated,
    isAdminAuthenticated,
    pathname,
    setAdminRedirectPath,
    consumeAdminRedirectSuppression,
    router,
  ]);

  if (!adminHydrated || !currentAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F9F9] px-4">
        <div className="w-full max-w-sm rounded-2xl border border-[#E5EAEA] bg-white p-10 text-center text-[13px] text-slate-500 shadow-[0_4px_24px_rgba(5,25,28,0.04)]">
          {!adminHydrated ? 'Loading Lumen Admin...' : 'Redirecting to sign in...'}
        </div>
      </div>
    );
  }

  const activeTab = resolveAdminTab(pathname);
  const analytics = analyticsQuery.data;
  const pendingOrdersCount = analytics?.kpis.pendingFulfillmentCount ?? 0;

  const notifications: AdminNotificationItem[] = (
    notificationsQuery.data?.items ?? []
  ).map((n) => ({
    id: n.id,
    title: n.title,
    detail: n.description,
    targetTab: n.targetTab,
    href: n.href,
    type: n.type,
    severity: n.severity,
    isRead: n.isRead,
    createdAt: n.createdAt,
  }));

  const pageTitle =
    activeTab === 'analytics'
      ? 'Analytics'
      : activeTab === 'products'
      ? 'Products'
      : activeTab === 'customization'
      ? 'Customization'
      : activeTab === 'discounts'
      ? 'Discounts'
      : activeTab === 'coupons'
      ? 'Coupons'
      : activeTab === 'promotions'
      ? 'Coupons'
      : activeTab === 'campaigns'
      ? 'Campaigns'
      : activeTab === 'inventory'
      ? 'Inventory'
      : activeTab === 'orders'
      ? 'Orders'
      : activeTab === 'customers'
      ? 'Customers'
      : 'Dashboard';

  return (
    <AdminLayout
      admin={currentAdmin}
      activeTab={activeTab}
      pageTitle={pageTitle}
      lowStockCount={analytics?.kpis.lowStockProducts ?? 0}
      pendingOrdersCount={pendingOrdersCount}
      notifications={notifications}
      unreadNotificationsCount={notificationsQuery.data?.unreadCount ?? 0}
      notificationsLoading={notificationsQuery.isLoading}
      notificationsError={notificationsQuery.isError}
      isMarkingAllRead={markAllReadMutation.isPending}
      onMarkNotificationRead={(id) => {
        markReadMutation.mutate(id, {
          onError: () => showToast('Could not mark notification as read.'),
          onSuccess: () => showToast('Notification marked as read.'),
        });
      }}
      onMarkAllNotificationsRead={() => {
        markAllReadMutation.mutate(undefined, {
          onError: () => showToast('Could not mark notifications as read.'),
          onSuccess: () => showToast('All notifications marked as read.'),
        });
      }}
      onRetryNotifications={() => {
        void notificationsQuery.refetch();
      }}
      onClearInspectOrder={() => setInspectOrderNumber(null)}
      onSignOut={() => {
        void signOutAdmin().then((signedOut) => {
          if (signedOut) router.push('/admin/login');
        });
      }}
    >
      {children}
    </AdminLayout>
  );
}
