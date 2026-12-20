'use client';

import { ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bell,
  Boxes,
  ChevronDown,
  ExternalLink,
  Glasses,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import type { AdminUser } from '@/types/eyewear';

export type AdminNavTab = 'dashboard' | 'products' | 'inventory' | 'orders' | 'customers';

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

const NAV_ITEMS: {
  id: AdminNavTab;
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'dashboard', href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', href: '/admin/products', label: 'Products', icon: Glasses },
  { id: 'inventory', href: '/admin/inventory', label: 'Inventory', icon: Boxes },
  { id: 'orders', href: '/admin/orders', label: 'Orders', icon: ShoppingBag },
  { id: 'customers', href: '/admin/customers', label: 'Customers', icon: Users },
];

export function tabToHref(tab: AdminNavTab): string {
  if (tab === 'products') return '/admin/products';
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
    <div className="min-h-screen flex bg-[#F8FAFB] text-slate-900">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white border-r border-slate-200 transition-[width] duration-200 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-[74px]' : 'w-[248px]'
        }`}
      >
        {/* Brand Row */}
        <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <Link
            href="/admin"
            onClick={() => onClearInspectOrder?.()}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <span className="w-8 h-8 rounded-lg bg-[#054A50] text-white flex items-center justify-center shrink-0">
              <Glasses className="w-4 h-4" />
            </span>
            {!sidebarCollapsed && (
              <span className="font-display font-extrabold text-base tracking-[0.12em] text-slate-950 whitespace-nowrap truncate">
                LUMEN
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Admin navigation" className="flex-1 p-3 space-y-1">
          {!sidebarCollapsed && (
            <p className="px-3 pt-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Admin Console
            </p>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badge = getTabBadge(item.id);

            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => onClearInspectOrder?.()}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
                } py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#E3F2F6] text-[#054A50] font-semibold'
                    : 'text-slate-600 font-medium hover:bg-slate-100/80 hover:text-slate-950'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span>{item.label}</span>}
                </span>
                {!sidebarCollapsed && badge !== null && (
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Bottom Storefront & Sign Out */}
        <div className="p-3 border-t border-slate-200 space-y-1">
          <Link
            href="/"
            title={sidebarCollapsed ? 'View Storefront' : undefined}
            className={`w-full flex items-center ${
              sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
            } py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950 transition-colors whitespace-nowrap`}
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>View Storefront</span>}
          </Link>

          <button
            type="button"
            onClick={onSignOut}
            title={sidebarCollapsed ? 'Sign Out' : undefined}
            className={`w-full flex items-center ${
              sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
            } py-2 rounded-lg text-xs font-medium text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer whitespace-nowrap`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#054A50] text-white flex items-center justify-center">
                  <Glasses className="w-4 h-4" />
                </span>
                <span className="font-display font-extrabold text-base tracking-[0.12em] text-slate-950">
                  LUMEN
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close admin menu"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav aria-label="Mobile admin navigation" className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const badge = getTabBadge(item.id);
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => {
                      onClearInspectOrder?.();
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm ${
                      active
                        ? 'bg-[#E3F2F6] text-[#054A50] font-semibold'
                        : 'text-slate-700 font-medium hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {badge !== null && (
                      <span className="text-xs font-semibold tabular-nums text-slate-500">
                        {badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>

            <div className="p-3 border-t border-slate-200 space-y-1">
              <Link
                href="/"
                onClick={() => setMobileNavOpen(false)}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <ExternalLink className="w-4 h-4" />
                <span>View Storefront</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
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
        {/* Top Admin Navbar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>Admin</span>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-slate-900 truncate">{pageTitle}</span>
              </div>
              {pageSubtitle && (
                <p className="hidden sm:block text-xs text-slate-500 truncate">
                  {pageSubtitle}
                </p>
              )}
            </div>
          </div>

          {/* Right Navbar Controls: Notifications + Admin Profile */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Notifications Menu */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen((o) => !o);
                  setProfileMenuOpen(false);
                }}
                aria-label="Admin notifications"
                aria-expanded={notificationsOpen}
                className="relative p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-950 hover:border-slate-300 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#054A50] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl border border-slate-200 bg-white shadow-lg py-2 z-50">
                  <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-950">
                      Store Alerts ({notifications.length})
                    </span>
                    <span className="text-[11px] text-slate-500">Live inventory &amp; orders</span>
                  </div>

                  {notifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      All inventory levels and order queues are healthy.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                      {notifications.map((note) => (
                        <Link
                          key={note.id}
                          href={tabToHref(note.targetTab)}
                          onClick={() => {
                            setNotificationsOpen(false);
                            onClearInspectOrder?.();
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 transition-colors flex items-start gap-2.5"
                        >
                          {note.targetTab === 'inventory' || note.targetTab === 'products' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          ) : (
                            <Package className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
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

            {/* Admin Profile Menu */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((o) => !o);
                  setNotificationsOpen(false);
                }}
                aria-expanded={profileMenuOpen}
                className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 transition-colors cursor-pointer"
              >
                <span className="w-7 h-7 rounded-md bg-[#054A50] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {initials || 'AD'}
                </span>
                <span className="hidden sm:block text-left leading-tight">
                  <span className="block text-xs font-semibold text-slate-950 whitespace-nowrap">
                    {admin.name}
                  </span>
                  <span className="block text-[11px] text-slate-500 whitespace-nowrap">
                    {admin.roleTitle}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 bg-white shadow-lg py-2 z-50">
                  <div className="px-4 py-2 border-b border-slate-100">
                    <p className="text-xs font-bold text-slate-950 truncate">{admin.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{admin.email}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Admin Session</p>
                  </div>

                  <Link
                    href="/"
                    onClick={() => setProfileMenuOpen(false)}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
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

        {/* Main Admin Page Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
