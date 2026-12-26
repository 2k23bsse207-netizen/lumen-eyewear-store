'use client';

import { ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  ExternalLink,
  Glasses,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  ShoppingBag,
  SlidersHorizontal,
  Tag,
  Users,
  X,
} from 'lucide-react';
import type { AdminUser } from '@/types/eyewear';

export type AdminNavTab =
  | 'dashboard'
  | 'analytics'
  | 'products'
  | 'customization'
  | 'discounts'
  | 'coupons'
  | 'promotions'
  | 'campaigns'
  | 'inventory'
  | 'orders'
  | 'customers';

export interface AdminNotificationItem {
  id: string;
  title: string;
  detail: string;
  targetTab: AdminNavTab;
}

interface AdminLayoutProps {
  admin: AdminUser;
  activeTab: AdminNavTab;
  pageTitle: string;
  pageSubtitle?: string;
  lowStockCount: number;
  pendingOrdersCount: number;
  notifications: AdminNotificationItem[];
  onClearInspectOrder?: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

interface NavGroup {
  label: string;
  items: {
    id: AdminNavTab;
    href: string;
    label: string;
    icon: typeof LayoutDashboard;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'analytics', href: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { id: 'products', href: '/admin/products', label: 'Products', icon: Glasses },
      {
        id: 'customization',
        href: '/admin/customization',
        label: 'Customization',
        icon: SlidersHorizontal,
      },
      { id: 'inventory', href: '/admin/inventory', label: 'Inventory', icon: Boxes },
    ],
  },
  {
    label: 'Marketing',
    items: [
      { id: 'discounts', href: '/admin/discounts', label: 'Discounts', icon: Percent },
      { id: 'coupons', href: '/admin/coupons', label: 'Coupons', icon: Tag },
      { id: 'campaigns', href: '/admin/campaigns', label: 'Campaigns', icon: Megaphone },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'orders', href: '/admin/orders', label: 'Orders', icon: ShoppingBag },
      { id: 'customers', href: '/admin/customers', label: 'Customers', icon: Users },
    ],
  },
];

export function tabToHref(tab: AdminNavTab): string {
  if (tab === 'analytics') return '/admin/analytics';
  if (tab === 'products') return '/admin/products';
  if (tab === 'customization') return '/admin/customization';
  if (tab === 'discounts') return '/admin/discounts';
  if (tab === 'coupons') return '/admin/coupons';
  if (tab === 'promotions') return '/admin/coupons';
  if (tab === 'campaigns') return '/admin/campaigns';
  if (tab === 'inventory') return '/admin/inventory';
  if (tab === 'orders') return '/admin/orders';
  if (tab === 'customers') return '/admin/customers';
  return '/admin';
}

export function AdminLayout({
  admin,
  activeTab,
  pageTitle,
  pageSubtitle,
  lowStockCount,
  pendingOrdersCount,
  notifications,
  onClearInspectOrder,
  onSignOut,
  children,
}: AdminLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotificationsOpen(false);
        setProfileMenuOpen(false);
        setMobileNavOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const initials = admin.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const getTabBadge = (tab: AdminNavTab): number | null => {
    if (tab === 'inventory' && lowStockCount > 0) return lowStockCount;
    if (tab === 'orders' && pendingOrdersCount > 0) return pendingOrdersCount;
    return null;
  };

  return (
    <div className="min-h-screen flex bg-[#F7F9F9] text-[#0B1F22]">
      {/* Desktop White Luxury Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white border-r border-[#E5EAEA] transition-[width] duration-200 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[256px]'
        }`}
      >
        {/* Brand Row */}
        <div className="h-[64px] px-4 border-b border-[#EAEFEF] flex items-center justify-between gap-2 shrink-0">
          <Link
            href="/admin"
            onClick={() => onClearInspectOrder?.()}
            className={`flex items-center gap-2.5 min-w-0 ${sidebarCollapsed ? 'mx-auto' : ''}`}
          >
            <span className="w-8 h-8 rounded-lg bg-[#054A50] text-white flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(5,74,80,0.25)]">
              <Glasses className="w-4 h-4" />
            </span>
            {!sidebarCollapsed && (
              <span className="font-display font-bold text-[15px] tracking-[0.16em] text-[#0B1F22] whitespace-nowrap">
                LUMEN
              </span>
            )}
          </Link>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="p-1.5 rounded-lg text-slate-400 hover:bg-[#F1F5F5] hover:text-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Grouped Navigation */}
        <nav
          aria-label="Admin navigation"
          className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
        >
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="space-y-0.5">
              {!sidebarCollapsed && (
                <p className="px-3 pb-1.5 text-[11px] font-medium text-slate-400 tracking-[0.01em]">
                  {group.label}
                </p>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  activeTab === item.id ||
                  (activeTab === 'promotions' && item.id === 'coupons');
                const badge = getTabBadge(item.id);

                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => onClearInspectOrder?.()}
                    title={sidebarCollapsed ? item.label : undefined}
                    className={`group w-full flex items-center ${
                      sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
                    } h-9 rounded-lg text-[13px] transition-all duration-150 whitespace-nowrap ${
                      active
                        ? 'bg-[#EDF5F6] text-[#054A50] font-semibold'
                        : 'text-slate-600 font-medium hover:bg-[#F3F7F7] hover:text-[#0B1F22]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-[17px] h-[17px] shrink-0 transition-colors ${
                          active
                            ? 'text-[#054A50]'
                            : 'text-slate-400 group-hover:text-slate-700'
                        }`}
                        strokeWidth={active ? 2.1 : 1.75}
                      />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!sidebarCollapsed && badge !== null && (
                      <span
                        className={`text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
                          active
                            ? 'bg-white text-[#054A50]'
                            : 'bg-[#F1F5F5] text-slate-600'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Storefront / Expand / Profile Footer */}
        <div className="p-3 border-t border-[#EAEFEF] space-y-2 shrink-0 bg-[#FCFCFC]">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="w-full h-9 rounded-lg text-slate-500 hover:bg-[#F1F5F5] hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}

          <Link
            href="/"
            title={sidebarCollapsed ? 'View Storefront' : undefined}
            className={`w-full flex items-center ${
              sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
            } h-9 rounded-lg text-[12.5px] font-medium text-slate-600 hover:bg-[#F1F5F5] hover:text-[#0B1F22] transition-colors whitespace-nowrap`}
          >
            <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
            {!sidebarCollapsed && <span>View Storefront</span>}
          </Link>

          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#F4F7F7] border border-[#E8EDED]">
              <span className="w-8 h-8 rounded-lg bg-[#054A50] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {initials || 'AD'}
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="text-[12.5px] font-semibold text-[#0B1F22] truncate">
                  {admin.name}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{admin.roleTitle}</p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign Out"
                aria-label="Sign Out"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {sidebarCollapsed && (
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="w-full h-9 rounded-lg text-rose-700 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#07191C]/35 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-[#E5EAEA] flex flex-col z-10 shadow-2xl">
            <div className="h-[64px] px-4 border-b border-[#EAEFEF] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#054A50] text-white flex items-center justify-center">
                  <Glasses className="w-4 h-4" />
                </span>
                <span className="font-display font-bold text-[15px] tracking-[0.16em] text-[#0B1F22]">
                  LUMEN
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close admin menu"
                className="p-2 rounded-lg text-slate-500 hover:bg-[#F1F5F5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav
              aria-label="Mobile admin navigation"
              className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
            >
              {NAV_GROUPS.map((group) => (
                <div key={group.label} className="space-y-0.5">
                  <p className="px-3 pb-1.5 text-[11px] font-medium text-slate-400">
                    {group.label}
                  </p>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active =
                      activeTab === item.id ||
                      (activeTab === 'promotions' && item.id === 'coupons');
                    const badge = getTabBadge(item.id);
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => {
                          onClearInspectOrder?.();
                          setMobileNavOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 h-10 rounded-lg text-[13.5px] ${
                          active
                            ? 'bg-[#EDF5F6] text-[#054A50] font-semibold'
                            : 'text-slate-700 font-medium hover:bg-[#F3F7F7]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon
                            className={`w-[17px] h-[17px] ${
                              active ? 'text-[#054A50]' : 'text-slate-400'
                            }`}
                          />
                          <span>{item.label}</span>
                        </span>
                        {badge !== null && (
                          <span className="text-[11px] font-semibold tabular-nums text-slate-500 bg-[#F1F5F5] px-1.5 py-0.5 rounded-md">
                            {badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="p-3 border-t border-[#EAEFEF] space-y-1.5 bg-[#FCFCFC]">
              <Link
                href="/"
                onClick={() => setMobileNavOpen(false)}
                className="w-full flex items-center gap-2.5 px-3 h-10 rounded-lg text-[13px] font-medium text-slate-700 hover:bg-[#F1F5F5]"
              >
                <ExternalLink className="w-4 h-4 text-slate-400" />
                <span>View Storefront</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center gap-2.5 px-3 h-10 rounded-lg text-[13px] font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Sticky Topbar */}
        <header className="sticky top-0 z-30 h-[64px] bg-white/95 backdrop-blur-sm border-b border-[#E5EAEA] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-[#F1F5F5] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[13px] min-w-0">
                <span className="text-slate-400 hidden sm:inline">Admin</span>
                <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
                  /
                </span>
                <span className="font-semibold text-[#0B1F22] truncate">{pageTitle}</span>
              </div>
              {pageSubtitle && (
                <p className="hidden md:block text-[11px] text-slate-400 truncate mt-0.5">
                  {pageSubtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Store Alerts Menu */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen((o) => !o);
                  setProfileMenuOpen(false);
                }}
                aria-label="Admin notifications"
                aria-expanded={notificationsOpen}
                className="relative h-9 w-9 rounded-lg border border-[#DCE3E3] bg-white text-slate-600 hover:text-[#0B1F22] hover:border-[#B9C9CB] flex items-center justify-center transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#054A50] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_12px_36px_rgba(5,25,28,0.12)] py-2 z-50">
                  <div className="px-4 py-2.5 border-b border-[#EAEFEF] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0B1F22]">
                      Store Alerts ({notifications.length})
                    </span>
                    <span className="text-[11px] text-slate-400">Inventory &amp; orders</span>
                  </div>

                  {notifications.length === 0 ? (
                    <div className="px-4 py-7 text-center text-xs text-slate-500">
                      All inventory levels and order queues are healthy.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F0F4F4] max-h-72 overflow-y-auto">
                      {notifications.map((note) => (
                        <Link
                          key={note.id}
                          href={tabToHref(note.targetTab)}
                          onClick={() => {
                            setNotificationsOpen(false);
                            onClearInspectOrder?.();
                          }}
                          className="w-full px-4 py-3 text-left hover:bg-[#F7F9F9] transition-colors flex items-start gap-2.5"
                        >
                          {note.targetTab === 'inventory' || note.targetTab === 'products' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          ) : (
                            <Package className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#0B1F22] truncate">
                              {note.title}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {note.detail}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Admin Profile Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((o) => !o);
                  setNotificationsOpen(false);
                }}
                aria-expanded={profileMenuOpen}
                className="flex items-center gap-2 h-9 pl-1.5 pr-2.5 rounded-lg border border-[#DCE3E3] bg-white hover:border-[#B9C9CB] transition-colors cursor-pointer"
              >
                <span className="w-6 h-6 rounded-md bg-[#054A50] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                  {initials || 'AD'}
                </span>
                <span className="hidden sm:block text-xs font-semibold text-[#0B1F22] whitespace-nowrap">
                  {admin.name}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_12px_36px_rgba(5,25,28,0.12)] py-2 z-50">
                  <div className="px-4 py-2.5 border-b border-[#EAEFEF]">
                    <p className="text-xs font-semibold text-[#0B1F22] truncate">{admin.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{admin.email}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{admin.roleTitle}</p>
                  </div>

                  <Link
                    href="/"
                    onClick={() => setProfileMenuOpen(false)}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-[#F7F9F9] flex items-center gap-2"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                    <span>Open Storefront</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out Admin</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
