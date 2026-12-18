import {
  CART_WISHLIST_MIGRATION_V3_FLAG,
  GUEST_FAVORITES_STORAGE_KEY,
} from '@/lib/cartShared';
import { ORDERS_MIGRATION_V4_FLAG } from '@/lib/orderShared';
import {
  GUEST_SCOPE_KEY,
  LEGACY_STORAGE_KEYS,
  SCOPED_STORAGE_KEYS,
  filterOrdersForUser,
  migrateLegacyUnscopedStorage,
  readAllOrders,
  readScopedCart,
  readScopedLastOrder,
  readScopedPromoCode,
  updateScopedLastOrderStatus,
  writeAllOrders,
  writeScopedLastOrder,
} from '@/lib/customerIsolation';
import type {
  CartItem,
  CompletedOrder,
  DemoAdminSession,
  EyewearProduct,
  OrderStatusLabel,
} from '@/types/eyewear';

export { filterOrdersForUser };

const ADMIN_PRODUCTS_STORAGE_KEY = 'zenni_eyewear_admin_products_v1';
const DEMO_ADMIN_STORAGE_KEY = 'zenni_eyewear_demo_admin_v1';

export interface LegacyGuestImportData {
  guestCartItems: CartItem[];
  guestPromoCode: string | null;
  guestFavoriteIds: string[] | null;
}

export function migrateBrowserStorageIfNeeded(
  defaultGuestFavorites: string[] = []
): void {
  if (typeof window === 'undefined') return;
  try {
    migrateLegacyUnscopedStorage(window.localStorage, defaultGuestFavorites);
  } catch {
    // Ignore storage errors
  }
}

/**
 * D6 one-time migration: imports pre-Phase-6 guest cart, guest promo code,
 * and guest favorites from localStorage once per browser, then discards old
 * scoped cart/favorites/promo/checkout-draft storage keys so the backend is
 * authoritative going forward. User-scoped localStorage data is never imported.
 */
export function extractLegacyGuestImportOnce(
  defaultGuestFavorites: string[] = []
): LegacyGuestImportData {
  const empty: LegacyGuestImportData = {
    guestCartItems: [],
    guestPromoCode: null,
    guestFavoriteIds: null,
  };
  if (typeof window === 'undefined') return empty;

  try {
    if (window.localStorage.getItem(CART_WISHLIST_MIGRATION_V3_FLAG) === '1') {
      return empty;
    }

    migrateLegacyUnscopedStorage(window.localStorage, defaultGuestFavorites);

    const guestCartItems = readScopedCart(window.localStorage, GUEST_SCOPE_KEY);
    const guestPromoCode = readScopedPromoCode(window.localStorage, GUEST_SCOPE_KEY);

    let guestFavoriteIds: string[] | null = null;
    try {
      const rawFavMap = window.localStorage.getItem(
        SCOPED_STORAGE_KEYS.FAVORITES_BY_SCOPE
      );
      if (rawFavMap) {
        const parsed = JSON.parse(rawFavMap) as Record<string, unknown>;
        const guestList = parsed?.[GUEST_SCOPE_KEY];
        if (Array.isArray(guestList)) {
          guestFavoriteIds = guestList.filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0
          );
        }
      }
    } catch {
      guestFavoriteIds = null;
    }

    // Retire localStorage cart, favorites, promo code, and checkout draft storage.
    window.localStorage.removeItem(SCOPED_STORAGE_KEYS.CART_BY_SCOPE);
    window.localStorage.removeItem(SCOPED_STORAGE_KEYS.FAVORITES_BY_SCOPE);
    window.localStorage.removeItem(SCOPED_STORAGE_KEYS.PROMO_CODE_BY_SCOPE);
    window.localStorage.removeItem(SCOPED_STORAGE_KEYS.CHECKOUT_DRAFT_BY_SCOPE);
    window.localStorage.setItem(CART_WISHLIST_MIGRATION_V3_FLAG, '1');

    return {
      guestCartItems,
      guestPromoCode,
      guestFavoriteIds,
    };
  } catch {
    return empty;
  }
}

/**
 * D6 one-time migration for Phase 7: discards legacy demo browser order keys
 * (`ORDER_HISTORY`, `LAST_ORDER`, `LAST_ORDER_BY_SCOPE`) once per browser without
 * importing fake historical demo orders into customer accounts.
 */
export function retireLegacyOrderStorageOnce(): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(ORDERS_MIGRATION_V4_FLAG) === '1') {
      return;
    }
    window.localStorage.removeItem(LEGACY_STORAGE_KEYS.ORDER_HISTORY);
    window.localStorage.removeItem(LEGACY_STORAGE_KEYS.LAST_ORDER);
    window.localStorage.removeItem(SCOPED_STORAGE_KEYS.LAST_ORDER_BY_SCOPE);
    window.localStorage.setItem(ORDERS_MIGRATION_V4_FLAG, '1');
  } catch {
    // Ignore storage errors
  }
}

export function readExplicitGuestFavorites(): string[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GUEST_FAVORITES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (id): id is string => typeof id === 'string' && id.trim().length > 0
    );
  } catch {
    return null;
  }
}

export function writeExplicitGuestFavorites(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      GUEST_FAVORITES_STORAGE_KEY,
      JSON.stringify(Array.from(new Set(ids)))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearExplicitGuestFavorites(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(GUEST_FAVORITES_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function peekExplicitGuestFavoriteIdsForAuth(): string[] {
  const list = readExplicitGuestFavorites();
  return list && list.length > 0 ? list : [];
}

export function loadLastOrderFromStorage(
  scopeKey = GUEST_SCOPE_KEY
): CompletedOrder | null {
  if (typeof window === 'undefined') return null;
  migrateBrowserStorageIfNeeded();
  return readScopedLastOrder(window.localStorage, scopeKey);
}

export function saveLastOrderToStorage(
  order: CompletedOrder | null,
  scopeKey = GUEST_SCOPE_KEY
): void {
  if (typeof window === 'undefined') return;
  writeScopedLastOrder(window.localStorage, scopeKey, order);
}

export function updateLastOrderStatusInStorage(
  orderNumber: string,
  status: OrderStatusLabel
): void {
  if (typeof window === 'undefined') return;
  updateScopedLastOrderStatus(window.localStorage, orderNumber, status);
}

export function loadOrderHistoryFromStorage(): CompletedOrder[] {
  if (typeof window === 'undefined') return [];
  migrateBrowserStorageIfNeeded();
  return readAllOrders(window.localStorage);
}

export function saveOrderHistoryToStorage(orders: CompletedOrder[]): void {
  if (typeof window === 'undefined') return;
  writeAllOrders(window.localStorage, orders);
}

export function loadProductsFromStorage(
  defaultProducts: EyewearProduct[]
): EyewearProduct[] {
  if (typeof window === 'undefined') return defaultProducts;
  try {
    const raw = window.localStorage.getItem(ADMIN_PRODUCTS_STORAGE_KEY);
    if (!raw) return defaultProducts;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return defaultProducts;
    return parsed;
  } catch {
    return defaultProducts;
  }
}

export function saveProductsToStorage(products: EyewearProduct[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADMIN_PRODUCTS_STORAGE_KEY, JSON.stringify(products));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDemoAdminFromStorage(): DemoAdminSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DEMO_ADMIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      isAuthenticated: Boolean(parsed.isAuthenticated),
      admin: parsed.admin || null,
    };
  } catch {
    return null;
  }
}

export function saveDemoAdminToStorage(session: DemoAdminSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_ADMIN_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}
