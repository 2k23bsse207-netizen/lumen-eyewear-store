import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Camera,
  ChevronDown,
  Flame,
  Gem,
  Glasses,
  Heart,
  Leaf,
  LogOut,
  MapPin,
  Maximize2,
  Menu,
  Package,
  Percent,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Tag,
  User,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { PRIMARY_NAV_CATEGORIES, QUICK_FILTER_CHIPS } from '../../data/catalog';
import { DemoUser, QuickFilterChip } from '../../types/eyewear';

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeFilter: string | null;
  activeCollectionSlug?: string | null;
  onSelectFilter: (filterId: string | null) => void;
  onSelectCollection: (slug: string) => void;
  cartCount: number;
  favoritesCount: number;
  currentUser: DemoUser | null;
  onOpenCart: () => void;
  onOpenFavorites: () => void;
  onOpenOrders: () => void;
  onNavigateAccount: (path: string) => void;
  onSignOut: () => void;
  onOpenTryOn: () => void;
  onNavigateHome?: () => void;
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

export function Header({
  searchQuery,
  onSearchChange,
  activeFilter,
  activeCollectionSlug,
  onSelectFilter,
  onSelectCollection,
  cartCount,
  favoritesCount,
  currentUser,
  onOpenCart,
  onOpenFavorites,
  onOpenOrders,
  onNavigateAccount,
  onSignOut,
  onOpenTryOn,
  onNavigateHome,
}: HeaderProps) {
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
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200/80">
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8">
        {/* Row 1: Wordmark + Search + Utility Icons */}
        <div className="h-16 flex items-center justify-between gap-4 lg:gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 -ml-2 text-gray-700 hover:text-gray-950 rounded-md cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onSelectFilter(null);
                onSearchChange('');
                if (onNavigateHome) {
                  onNavigateHome();
                } else {
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }
              }}
              className="font-display font-extrabold text-2xl sm:text-[26px] tracking-[0.06em] text-[#054A50] whitespace-nowrap shrink-0 flex items-center"
            >
              ZENNI
            </a>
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
              title="Visual Try-On Search"
              aria-label="Visual Try-On Search"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-[#054A50] cursor-pointer"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          {/* Right Utility Actions */}
          <div className="flex items-center gap-3 sm:gap-5 shrink-0 text-xs font-medium text-gray-700">
            <div className="hidden sm:flex flex-col items-center gap-0.5 text-[11px] text-gray-600 select-none">
              <span
                className="w-5 h-3.5 rounded-[2px] border border-gray-200 inline-flex items-center justify-center text-[9px] font-bold bg-gradient-to-b from-blue-900 via-white to-red-600 text-white"
                aria-hidden="true"
              >
                US
              </span>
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
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigateAccount('/account');
                        }}
                        className="w-full px-4 py-2 text-left text-xs font-semibold text-gray-800 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5 cursor-pointer"
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>My Account</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigateAccount('/account/orders');
                        }}
                        className="w-full px-4 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5 cursor-pointer"
                      >
                        <Package className="w-3.5 h-3.5" />
                        <span>Order History</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigateAccount('/account/addresses');
                        }}
                        className="w-full px-4 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5 cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Saved Addresses</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigateAccount('/account/wishlist');
                        }}
                        className="w-full px-4 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5 cursor-pointer"
                      >
                        <Heart className="w-3.5 h-3.5" />
                        <span>Wishlist ({favoritesCount})</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigateAccount('/account/settings');
                        }}
                        className="w-full px-4 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5 cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>Account Settings</span>
                      </button>
                      <div className="my-1 border-t border-gray-100" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigateAccount('/admin/login');
                        }}
                        className="w-full px-4 py-2 text-left text-xs font-semibold text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-[#054A50]" />
                        <span>Admin Portal</span>
                      </button>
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
                          Demo authentication · Saved locally
                        </p>
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigateAccount('/login');
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-bold text-[#054A50] hover:bg-[#E3F2F6] flex items-center gap-2.5 cursor-pointer"
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>Sign In</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigateAccount('/register');
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-semibold text-gray-800 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Register / Create Account</span>
                      </button>
                      <div className="my-1 border-t border-gray-100" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigateAccount('/admin/login');
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-semibold text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2.5 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-[#054A50]" />
                        <span>Admin Portal</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenFavorites}
              className="relative flex flex-col items-center gap-0.5 hover:text-[#054A50] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Heart className="w-4 h-4" />
              {favoritesCount > 0 && (
                <span className="absolute -top-1.5 -right-2 bg-rose-600 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center tabular-nums">
                  {favoritesCount}
                </span>
              )}
              <span className="hidden sm:inline text-[11px]">Favorites</span>
            </button>

            <button
              type="button"
              onClick={onOpenOrders}
              className="hidden sm:flex flex-col items-center gap-0.5 hover:text-[#054A50] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Package className="w-4 h-4" />
              <span className="text-[11px]">Orders</span>
            </button>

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

        {/* Mobile Search Bar */}
        <div className="md:hidden pb-3">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="What can we help you find?"
              aria-label="Search eyewear frames"
              className="w-full h-9 pl-9 pr-10 rounded-full border border-gray-300 bg-gray-50 text-sm text-gray-900 placeholder:text-gray-500 focus:outline-none focus:border-[#054A50]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Desktop Category Navigation */}
        <nav
          aria-label="Primary categories"
          className="hidden lg:flex items-center justify-center gap-6 xl:gap-8 h-10 text-[13px] font-medium border-t border-gray-100"
        >
          {PRIMARY_NAV_CATEGORIES.map((item) => {
            const isActive =
              (item.collectionSlug && activeCollectionSlug === item.collectionSlug) ||
              activeFilter === item.filterTag;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'try-on') {
                    onOpenTryOn();
                  } else if (item.collectionSlug) {
                    onSelectCollection(item.collectionSlug);
                  } else {
                    onSelectFilter(isActive ? null : item.filterTag);
                  }
                }}
                className={`whitespace-nowrap shrink-0 flex items-center gap-1 py-1 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[#054A50] text-[#054A50] font-semibold'
                    : item.highlight
                    ? 'border-transparent text-[#09737D] hover:border-[#09737D] font-semibold'
                    : 'border-transparent text-gray-800 hover:text-[#054A50] hover:border-gray-300'
                }`}
              >
                {item.isDeal && <Tag className="w-3.5 h-3.5 text-rose-600" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Row 3: Quick Filter Strip */}
        <div className="border-t border-gray-100 py-2.5 overflow-x-auto no-scrollbar">
          <div className="flex items-center lg:justify-center gap-2 min-w-max">
            {QUICK_FILTER_CHIPS.map((chip) => {
              const isSelected =
                activeCollectionSlug === chip.collectionSlug || activeFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => onSelectCollection(chip.collectionSlug)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#054A50] text-white border-[#054A50]'
                      : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400 hover:bg-gray-50'
                  }`}
                >
                  {!isSelected && renderChipIcon(chip.iconName)}
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Mobile Dropdown Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-gray-200 bg-white px-4 py-3 space-y-1 shadow-lg">
          {PRIMARY_NAV_CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                if (item.id === 'try-on') {
                  onOpenTryOn();
                } else if (item.collectionSlug) {
                  onSelectCollection(item.collectionSlug);
                } else {
                  onSelectFilter(activeFilter === item.filterTag ? null : item.filterTag);
                }
              }}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-gray-800 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center justify-between cursor-pointer"
            >
              <span>{item.label}</span>
              {item.isDeal && <Tag className="w-4 h-4 text-rose-600" />}
            </button>
          ))}

          <div className="pt-2 mt-2 border-t border-gray-200 space-y-1">
            {currentUser ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateAccount('/account');
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-bold text-[#054A50] hover:bg-[#E3F2F6] flex items-center gap-2 cursor-pointer"
                >
                  <User className="w-4 h-4" />
                  <span>My Account ({currentUser.firstName})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateAccount('/account/orders');
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-gray-800 hover:bg-[#E3F2F6] flex items-center gap-2 cursor-pointer"
                >
                  <Package className="w-4 h-4" />
                  <span>Order History</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateAccount('/account/settings');
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-gray-800 hover:bg-[#E3F2F6] flex items-center gap-2 cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                  <span>Account Settings</span>
                </button>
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
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateAccount('/login');
                  }}
                  className="px-3 py-2.5 rounded-lg bg-[#054A50] text-white text-xs font-bold text-center cursor-pointer"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateAccount('/register');
                  }}
                  className="px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-gray-900 text-xs font-bold text-center cursor-pointer"
                >
                  Register
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigateAccount('/admin/login');
              }}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-gray-700 hover:bg-[#E3F2F6] hover:text-[#054A50] flex items-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#054A50]" />
              <span>Admin Portal</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
