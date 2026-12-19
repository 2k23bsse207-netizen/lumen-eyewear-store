'use client';

import { ReactNode, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAdmin } from '@/context/AdminContext';
import { useStore } from '@/context/StoreContext';
import {
  AdminLayout,
  AdminNavTab,
  AdminNotificationItem,
} from '@/components/admin/AdminLayout';

function resolveAdminTab(pathname: string | null): AdminNavTab {
  if (!pathname) return 'dashboard';
  if (pathname.startsWith('/admin/products')) return 'products';
  if (pathname.startsWith('/admin/orders')) return 'orders';
  return 'dashboard';
}

export function AdminGuardLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    hasHydrated: adminHydrated,
    currentAdmin,
    isAdminAuthenticated,
    setInspectOrderNumber,
    setAdminRedirectPath,
    consumeAdminRedirectSuppression,
    signOutAdmin,
  } = useAdmin();
  const {
    hasHydrated: storeHydrated,
    catalogProducts,
    allOrders,
  } = useStore();

  const isReady = adminHydrated && storeHydrated;

  useEffect(() => {
    if (!isReady) return;
    if (!isAdminAuthenticated) {
      if (consumeAdminRedirectSuppression()) {
        router.replace('/admin/login');
        return;
      }
      if (pathname) setAdminRedirectPath(pathname);
      router.replace('/admin/login');
    }
  }, [
    isReady,
    isAdminAuthenticated,
    pathname,
    setAdminRedirectPath,
    consumeAdminRedirectSuppression,
    router,
  ]);

  if (!isReady || !currentAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFB] px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {!isReady ? 'Loading Lumen Admin Console...' : 'Redirecting to Admin Sign In...'}
        </div>
      </div>
    );
  }

  const activeTab = resolveAdminTab(pathname);
  const lowStockProducts = catalogProducts.filter((p) => (p.stock ?? 25) <= 10);
  const pendingOrders = allOrders.filter(
    (o) =>
      !o.status ||
      o.status === 'Confirmed (Demo)' ||
      o.status === 'Processing Optical Lab (Demo)'
  );

  const notifications: AdminNotificationItem[] = [
    ...lowStockProducts.slice(0, 3).map((p) => ({
      id: `low-${p.id}`,
      title: `Low stock: ${p.name}`,
      detail: `${p.stock ?? 0} units remaining · SKU ${p.sku}`,
      targetTab: 'products' as const,
    })),
    ...pendingOrders.slice(0, 3).map((o) => ({
      id: `ord-${o.orderNumber}`,
      title: `Order #${o.orderNumber} needs fulfillment`,
      detail: `${o.contact.firstName} ${o.contact.lastName} · $${o.pricing.total.toFixed(2)}`,
      targetTab: 'orders' as const,
    })),
  ];

  const pageTitle =
    activeTab === 'products'
      ? 'Products'
      : activeTab === 'orders'
      ? 'Orders'
      : 'Dashboard';

  return (
    <AdminLayout
      admin={currentAdmin}
      activeTab={activeTab}
      pageTitle={pageTitle}
      pageSubtitle="Lumen Store Operations · Demo Mode"
      lowStockCount={lowStockProducts.length}
      pendingOrdersCount={pendingOrders.length}
      notifications={notifications}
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
