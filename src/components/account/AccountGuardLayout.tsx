'use client';

import { ReactNode, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useStore } from '@/context/StoreContext';
import { AccountLayout, AccountTabId } from '@/components/account/AccountLayout';

function resolveAccountTab(pathname: string | null): AccountTabId {
  if (!pathname) return 'overview';
  if (pathname.startsWith('/account/orders')) return 'orders';
  if (pathname.startsWith('/account/profile')) return 'profile';
  if (pathname.startsWith('/account/addresses')) return 'addresses';
  if (pathname.startsWith('/account/wishlist')) return 'wishlist';
  if (pathname.startsWith('/account/settings')) return 'settings';
  return 'overview';
}

export function AccountGuardLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    hasHydrated: authHydrated,
    currentUser,
    activeUserAddresses,
    setAuthRedirectPath,
    consumeAuthRedirectSuppression,
    signOutCustomer,
  } = useAuth();
  const {
    hasHydrated: storeHydrated,
    orderHistory,
    favorites,
    showToast,
  } = useStore();

  const isReady = authHydrated && storeHydrated;

  useEffect(() => {
    if (!isReady) return;
    if (!currentUser) {
      if (consumeAuthRedirectSuppression()) {
        return;
      }
      if (pathname) setAuthRedirectPath(pathname);
      router.replace('/login');
    }
  }, [isReady, currentUser, pathname, setAuthRedirectPath, consumeAuthRedirectSuppression, router]);

  if (!isReady || !currentUser) {
    return (
      <section className="bg-[#F8FAFB] border-t border-gray-200/80 py-16 px-4">
        <div className="max-w-[720px] mx-auto rounded-2xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
          {!isReady ? 'Loading your customer account...' : 'Redirecting to sign in...'}
        </div>
      </section>
    );
  }

  const activeTab = resolveAccountTab(pathname);

  return (
    <AccountLayout
      user={currentUser}
      activeTab={activeTab}
      ordersCount={orderHistory.length}
      wishlistCount={favorites.length}
      addressesCount={activeUserAddresses.length}
      onSignOut={async () => {
        await signOutCustomer();
        showToast('Signed out of your account');
        router.push('/');
      }}
    >
      {children}
    </AccountLayout>
  );
}
