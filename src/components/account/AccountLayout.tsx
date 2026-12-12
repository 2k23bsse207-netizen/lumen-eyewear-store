import { ReactNode } from 'react';
import {
  Heart,
  LayoutDashboard,
  LogOut,
  MapPin,
  Package,
  Settings,
  User as UserIcon,
} from 'lucide-react';
import { DemoUser } from '../../types/eyewear';

export type AccountTabId =
  | 'overview'
  | 'orders'
  | 'profile'
  | 'addresses'
  | 'wishlist'
  | 'settings';

interface AccountLayoutProps {
  user: DemoUser;
  activeTab: AccountTabId;
  ordersCount: number;
  wishlistCount: number;
  addressesCount: number;
  onNavigateTab: (tab: AccountTabId) => void;
  onSignOut: () => void;
  children: ReactNode;
}

const NAV_ITEMS: {
  id: AccountTabId;
  label: string;
  path: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'overview', label: 'Account Overview', path: '/account', icon: LayoutDashboard },
  { id: 'orders', label: 'Order History', path: '/account/orders', icon: Package },
  { id: 'profile', label: 'Profile', path: '/account/profile', icon: UserIcon },
  { id: 'addresses', label: 'Saved Addresses', path: '/account/addresses', icon: MapPin },
  { id: 'wishlist', label: 'Wishlist', path: '/account/wishlist', icon: Heart },
  { id: 'settings', label: 'Account Settings', path: '/account/settings', icon: Settings },
];

export function AccountLayout({
  user,
  activeTab,
  ordersCount,
  wishlistCount,
  addressesCount,
  onNavigateTab,
  onSignOut,
  children,
}: AccountLayoutProps) {
  const getCountBadge = (id: AccountTabId): number | null => {
    if (id === 'orders') return ordersCount;
    if (id === 'wishlist') return wishlistCount;
    if (id === 'addresses') return addressesCount;
    return null;
  };

  return (
    <div className="bg-[#F8FAFB] border-t border-gray-200/80">
      <div className="max-w-[1320px] mx-auto px-4 lg:px-8 py-6 sm:py-10 space-y-6">
        {/* Top Account Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-gray-200">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#054A50]">
              Customer Account · Frontend Demo
            </p>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-gray-950 mt-0.5">
              {user.firstName} {user.lastName}
            </h1>
            <p className="text-xs sm:text-sm text-gray-600 mt-0.5">
              {user.email} · Member since {user.memberSince}
            </p>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-gray-300 bg-white text-xs font-bold text-gray-800 hover:border-rose-300 hover:text-rose-700 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Mobile / Tablet Horizontal Tab Bar */}
        <nav
          aria-label="Account sections"
          className="lg:hidden flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const count = getCountBadge(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#054A50] text-white border-[#054A50]'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                {count !== null && (
                  <span
                    className={`tabular-nums ${
                      active ? 'text-white/90' : 'text-gray-500'
                    }`}
                  >
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Main 2-Column Account Shell */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Desktop Sidebar Navigation */}
          <aside className="hidden lg:block lg:col-span-3">
            <nav
              aria-label="Account navigation"
              className="rounded-2xl border border-gray-200 bg-white p-3 space-y-1 sticky top-24"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const count = getCountBadge(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigateTab(item.id)}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#E3F2F6] text-[#054A50] font-bold'
                        : 'text-gray-700 font-medium hover:bg-gray-50 hover:text-gray-950'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {count !== null && (
                      <span className="text-xs font-semibold text-gray-500 tabular-nums">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}

              <div className="pt-2 mt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-gray-600 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Sign Out</span>
                </button>
              </div>
            </nav>
          </aside>

          {/* Active Account Section Content */}
          <div className="lg:col-span-9 min-w-0">{children}</div>
        </div>
      </div>
    </div>
  );
}
