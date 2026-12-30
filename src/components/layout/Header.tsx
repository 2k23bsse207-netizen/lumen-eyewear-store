'use client';

import { memo, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  Camera,
  ChevronDown,
  Flame,
  Gem,
  Glasses,
  Heart,
  LayoutDashboard,
  Leaf,
  LogOut,
  MapPin,
  Maximize2,
  Menu,
  Package,
  Percent,
  Search,
  Settings,
  ShoppingCart,
  Sparkles,
  Tag,
  User,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { PRIMARY_NAV_CATEGORIES, QUICK_FILTER_CHIPS } from '@/data/catalog';
import { DemoUser, QuickFilterChip } from '@/types/eyewear';

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeFilter: string | null;
  activeCollectionSlug?: string | null;
  onSelectFilter: (filterId: string | null) => void;
  onLogoClick: () => void;
  cartCount: number;
  favoritesCount: number;
  currentUser: DemoUser | null;
  /** Strictly server-verified admin status from StorefrontLayout; never read from client role state. */
  isServerAdmin?: boolean;
  onOpenCart: () => void;
  onOpenGuestFavorites: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  onSignOut: () => void;
  onOpenTryOn: () => void;
  tryOnAvailable?: boolean;
  tryOnUnavailableMessage?: string;
}

function renderChipIcon(iconName: QuickFilterChip['iconName']) {
  const cls = 'w-3.5 h-3.5 text-[#054A50] shrink-0';
  switch (iconName) {
    case 'tag':
      return <Tag className={cls} />;
    case 'sparkles':
      return <Sparkles className={cls} />;
    case 'award':
      return <Award className={cls} />;
    case 'leaf':
      return <Leaf className={cls} />;
    case 'zap':
      return <Zap className={cls} />;
    case 'maximize':
      return <Maximize2 className={cls} />;
    case 'flame':
      return <Flame className={cls} />;
    case 'glasses':
      return <Glasses className={cls} />;
    case 'gem':
      return <Gem className={cls} />;
    case 'percent':
      return <Percent className="w-3.5 h-3.5 text-rose-600 shrink-0" />;
  }
}

export const Header = memo(function Header({
  searchQuery,
  onSearchChange,
  activeFilter,
  activeCollectionSlug,
  onSelectFilter,
  onLogoClick,
  cartCount,
  favoritesCount,
  currentUser,
  isServerAdmin = false,
  onOpenCart,
  onOpenGuestFavorites,
  onSignOut,
  onOpenTryOn,
  tryOnAvailable = true,
  tryOnUnavailableMessage = 'Virtual Try-On is currently unavailable.',
}: HeaderProps) {
  const tryOnTitle = tryOnAvailable
    ? 'Live Virtual Try-On'
    : tryOnUnavailableMessage;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-gray-200/80">
        <div className="max-w-[1400px] mx-auto px-4 lg:px-8">
          {/* Sticky Primary Row: Wordmark + Search (desktop) + Utility Icons */}
          <div className="h-14 sm:h-16 flex items-center justify-between gap-4 lg:gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 -ml-2 text-gray-700 hover:text-gray-950 rounded-md cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <Link
              href="/"
              onClick={() => {
                setMobileMenuOpen(false);
                setAccountMenuOpen(false);
                onLogoClick();
              }}
              className="font-display font-extrabold text-2xl sm:text-[26px] tracking-[0.06em] text-[#054A50] whitespace-nowrap shrink-0 flex items-center"
            >
              LUMEN
            </Link>
          </div>

          {/* Search Input */}
          <div className="hidden md:flex flex-1 max-w-[540px] relative">
            <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="What can we help you find?"
              aria-label="Search eyewear frames"
              className="w-full h-10 pl-10 pr-16 rounded-full border border-gray-300 bg-gray-50/70 text-sm text-gray-900 placeholder:text-gray-500 focus:outline-none focus:bg-white focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-10 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenTryOn}
              aria-disabled={!tryOnAvailable}
              title={tryOnTitle}
              aria-label={tryOnTitle}
              className={`absolute right-3 top-1/2 -translate-y-1/2 p-1 cursor-pointer transition-colors ${
                tryOnAvailable
                  ? 'text-gray-500 hover:text-[#054A50]'
                  : 'text-gray-300 hover:text-gray-500'
              }`}
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          {/* Right Utility Actions */}
          <div className="flex items-center gap-3 sm:gap-5 shrink-0 text-xs font-medium text-gray-700">
            <div className="hidden sm:flex flex-col items-center gap-0.5 text-[11px] text-gray-600 select-none">
              <svg
                className="w-5 h-3.5 rounded-[2px] border border-gray-200 overflow-hidden"
                viewBox="0 0 20 14"
                aria-hidden="true"
              >
                <rect width="20" height="14" fill="#FFFFFF" />
                <rect width="20" height="2" y="0" fill="#B22234" />
                <rect width="20" height="2" y="4" fill="#B22234" />
                <rect width="20" height="2" y="8" fill="#B22234" />
                <rect width="20" height="2" y="12" fill="#B22234" />
                <rect width="9" height="8" fill="#3C3B6E" />
              </svg>
              <span>US</span>
            </div>

            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                className="flex flex-col items-center gap-0.5 hover:text-[#054A50] transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="relative inline-flex items-center">
                  <User className="w-4 h-4" />
                  {currentUser && (
                    <span
                      className="ml-0.5 text-[10px] font-bold text-[#054A50] hidden lg:inline"
                      aria-hidden="true"
                    >
                      <ChevronDown className="w-3 h-3 inline" />
                    </span>
                  )}
                </span>
                <span className="hidden sm:inline text-[11px]">
                  {currentUser ? currentUser.firstName : 'Sign In'}
                </span>
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  aria-label="Account menu"
                  className="absolute right-0 mt-2.5 w-60 rounded-2xl border border-gray-200 bg-white shadow-xl py-2 z-50"
                >
                  {currentUser ? (
                    <>
                      <div className="px-4 py-2.5 border-b border-gray-100">
                        <p className="text-xs font-bold text-gray-950 truncate">
                          {currentUser.firstName} {currentUser.lastName}
                        </p>
                        <p className="text-[11px] text-gray-500 truncate">
                          {currentUser.email}
                        </p>
                      </div>
                      <Link
                        href="/account"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="w-full px-4 py-2 text-left text-xs font-semibold text-gray-800 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5"
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>My Account</span>
                      </Link>
                      <Link
                        href="/account/orders"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="w-full px-4 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5"
                      >
                        <Package className="w-3.5 h-3.5" />
                        <span>Order History</span>
                      </Link>
                      <Link
                        href="/account/addresses"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="w-full px-4 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Saved Addresses</span>
                      </Link>
                      <Link
                        href="/account/wishlist"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="w-full px-4 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5"
                      >
                        <Heart className="w-3.5 h-3.5" />
                        <span>Wishlist ({favoritesCount})</span>
                      </Link>
                      <Link
                        href="/account/settings"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="w-full px-4 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>Account Settings</span>
                      </Link>
                      {isServerAdmin && (
                        <>
                          <div className="my-1 border-t border-gray-100" />
                          <Link
                            href="/admin"
                            role="menuitem"
                            onClick={() => setAccountMenuOpen(false)}
                            className="w-full px-4 py-2 text-left text-xs font-semibold text-[#054A50] hover:bg-[#E3F2F6] flex items-center gap-2.5"
                          >
                            <LayoutDashboard className="w-3.5 h-3.5" />
                            <span>Admin Dashboard</span>
                          </Link>
                        </>
                      )}
                      <div className="my-1 border-t border-gray-100" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onSignOut();
                        }}
                        className="w-full px-4 py-2 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="px-4 py-2.5 border-b border-gray-100">
                        <p className="text-xs font-bold text-gray-950">Customer Account</p>
                        <p className="text-[11px] text-gray-500">
                          Sign in or manage your account
                        </p>
                      </div>
                      <Link
                        href="/login"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="w-full px-4 py-2.5 text-left text-xs font-bold text-[#054A50] hover:bg-[#E3F2F6] flex items-center gap-2.5"
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>Sign In</span>
                      </Link>
                      <Link
                        href="/register"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="w-full px-4 py-2.5 text-left text-xs font-semibold text-gray-800 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Register / Create Account</span>
                      </Link>
                    </>
                  )}
                </div>
              )}
            </div>

            {currentUser ? (
              <Link
                href="/account/wishlist"
                className="relative flex flex-col items-center gap-0.5 hover:text-[#054A50] transition-colors whitespace-nowrap"
              >
                <Heart className="w-4 h-4" />
                {favoritesCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-rose-600 text-white text-[10px] font-bold min-w-4 h-4 px-1 rounded-full flex items-center justify-center tabular-nums">
                    {favoritesCount}
                  </span>
                )}
                <span className="hidden sm:inline text-[11px]">Favorites</span>
              </Link>
            ) : (
              <Link
                href="/"
                onClick={onOpenGuestFavorites}
                className="relative flex flex-col items-center gap-0.5 hover:text-[#054A50] transition-colors whitespace-nowrap"
              >
                <Heart className="w-4 h-4" />
                {favoritesCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-rose-600 text-white text-[10px] font-bold min-w-4 h-4 px-1 rounded-full flex items-center justify-center tabular-nums">
                    {favoritesCount}
                  </span>
                )}
                <span className="hidden sm:inline text-[11px]">Favorites</span>
              </Link>
            )}

            <Link
              href={currentUser ? '/account/orders' : '/login'}
              className="hidden sm:flex flex-col items-center gap-0.5 hover:text-[#054A50] transition-colors whitespace-nowrap"
            >
              <Package className="w-4 h-4" />
              <span className="text-[11px]">Orders</span>
            </Link>

            <button
              type="button"
              onClick={onOpenCart}
              className="relative flex flex-col items-center gap-0.5 hover:text-[#054A50] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-2 bg-[#054A50] text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
              <span className="hidden sm:inline text-[11px]">Cart</span>
            </button>
          </div>
          </div>
        </div>
      </header>

      {/* Non-sticky secondary rows scroll away naturally to maximize viewport space */}
      <div className="bg-white border-b border-gray-200/70">
        <div className="max-w-[1400px] mx-auto px-4 lg:px-8">
          {/* Mobile Search Bar */}
          <div className="md:hidden py-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="What can we help you find?"
                aria-label="Search eyewear frames"
                className="w-full h-9 pl-9 pr-16 rounded-full border border-gray-300 bg-gray-50 text-sm text-gray-900 placeholder:text-gray-500 focus:outline-none focus:border-[#054A50]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-10 top-1/2 -translate-y-1/2 p-1 text-gray-400"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onOpenTryOn}
                aria-disabled={!tryOnAvailable}
                title={tryOnTitle}
                aria-label={tryOnTitle}
                className={`absolute right-3 top-1/2 -translate-y-1/2 p-1 cursor-pointer transition-colors ${
                  tryOnAvailable
                    ? 'text-gray-500 hover:text-[#054A50]'
                    : 'text-gray-300 hover:text-gray-500'
                }`}
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Row 2: Desktop Category Navigation */}
          <nav
            aria-label="Primary categories"
            className="hidden lg:flex items-center justify-center gap-6 xl:gap-8 h-10 text-[13px] font-medium"
          >
            {PRIMARY_NAV_CATEGORIES.map((item) => {
              const isActive =
                (item.collectionSlug && activeCollectionSlug === item.collectionSlug) ||
                activeFilter === item.filterTag;
              const cls = `whitespace-nowrap shrink-0 flex items-center gap-1 py-1 border-b-2 transition-colors cursor-pointer ${
                isActive
                  ? 'border-[#054A50] text-[#054A50] font-semibold'
                  : item.highlight
                  ? 'border-transparent text-[#09737D] hover:border-[#09737D] font-semibold'
                  : 'border-transparent text-gray-800 hover:text-[#054A50] hover:border-gray-300'
              }`;

              if (item.id === 'try-on' || !item.collectionSlug) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-disabled={item.id === 'try-on' ? !tryOnAvailable : undefined}
                    title={item.id === 'try-on' ? tryOnTitle : undefined}
                    onClick={() => {
                      if (item.id === 'try-on') {
                        onOpenTryOn();
                      } else {
                        onSelectFilter(isActive ? null : item.filterTag);
                      }
                    }}
                    className={`${cls}${
                      item.id === 'try-on' && !tryOnAvailable ? ' opacity-60' : ''
                    }`}
                  >
                    {item.isDeal && <Tag className="w-3.5 h-3.5 text-rose-600" />}
                    <span>{item.label}</span>
                  </button>
                );
              }

              return (
                <Link
                  key={item.id}
                  href={`/collections/${item.collectionSlug}`}
                  className={cls}
                >
                  {item.isDeal && <Tag className="w-3.5 h-3.5 text-rose-600" />}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Row 3: Quick Filter Strip */}
          <div className="border-t border-gray-100 py-2 overflow-x-auto no-scrollbar">
            <div className="flex items-center lg:justify-center gap-2 min-w-max">
              {QUICK_FILTER_CHIPS.map((chip) => {
                const isSelected =
                  activeCollectionSlug === chip.collectionSlug || activeFilter === chip.id;
                return (
                  <Link
                    key={chip.id}
                    href={`/collections/${chip.collectionSlug}`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-[#054A50] text-white border-[#054A50]'
                        : 'bg-white text-gray-700 border-gray-200 hover:border-[#054A50]/40 hover:bg-[#F3F8FA]'
                    }`}
                  >
                    {!isSelected && renderChipIcon(chip.iconName)}
                    <span>{chip.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Dropdown Drawer anchored beneath the sticky header */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-x-0 top-14 max-h-[calc(100vh-3.5rem)] overflow-y-auto z-40 border-t border-gray-200 bg-white px-4 py-3 space-y-1 shadow-lg">
          {PRIMARY_NAV_CATEGORIES.map((item) =>
            item.id === 'try-on' || !item.collectionSlug ? (
              <button
                key={item.id}
                type="button"
                aria-disabled={item.id === 'try-on' ? !tryOnAvailable : undefined}
                title={item.id === 'try-on' ? tryOnTitle : undefined}
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (item.id === 'try-on') {
                    onOpenTryOn();
                  } else {
                    onSelectFilter(activeFilter === item.filterTag ? null : item.filterTag);
                  }
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-gray-800 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center justify-between cursor-pointer${
                  item.id === 'try-on' && !tryOnAvailable ? ' opacity-60' : ''
                }`}
              >
                <span>{item.label}</span>
                {item.isDeal && <Tag className="w-4 h-4 text-rose-600" />}
              </button>
            ) : (
              <Link
                key={item.id}
                href={`/collections/${item.collectionSlug}`}
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-gray-800 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center justify-between"
              >
                <span>{item.label}</span>
                {item.isDeal && <Tag className="w-4 h-4 text-rose-600" />}
              </Link>
            )
          )}

          <div className="pt-2 mt-2 border-t border-gray-200 space-y-1">
            {currentUser ? (
              <>
                <Link
                  href="/account"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-bold text-[#054A50] hover:bg-[#E3F2F6] flex items-center gap-2"
                >
                  <User className="w-4 h-4" />
                  <span>My Account ({currentUser.firstName})</span>
                </Link>
                <Link
                  href="/account/orders"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-gray-800 hover:bg-[#E3F2F6] flex items-center gap-2"
                >
                  <Package className="w-4 h-4" />
                  <span>Order History</span>
                </Link>
                <Link
                  href="/account/settings"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-gray-800 hover:bg-[#E3F2F6] flex items-center gap-2"
                >
                  <Settings className="w-4 h-4" />
                  <span>Account Settings</span>
                </Link>
                {isServerAdmin && (
                  <Link
                    href="/admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#054A50] hover:bg-[#E3F2F6] flex items-center gap-2"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                    <span>Admin Dashboard</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2.5 rounded-lg bg-[#054A50] text-white text-xs font-bold text-center"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-gray-900 text-xs font-bold text-center"
                >
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
});
