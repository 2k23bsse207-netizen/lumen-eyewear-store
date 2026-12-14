import {
  CartItem,
  CheckoutDraft,
  CompletedOrder,
  DemoAccountSession,
  DemoAdminSession,
  EyewearProduct,
  OrderStatusLabel,
  ProductReview,
} from '@/types/eyewear';
import {
  GUEST_SCOPE_KEY,
  LEGACY_STORAGE_KEYS,
  migrateLegacyUnscopedStorage,
  readAllOrders,
  readScopedCart,
  readScopedCheckoutDraft,
  readScopedCustomReviews,
  readScopedFavorites,
  readScopedHelpfulVotes,
  readScopedLastOrder,
  readScopedPromoCode,
  updateScopedLastOrderStatus,
  writeAllOrders,
  writeScopedCart,
  writeScopedCheckoutDraft,
  writeScopedCustomReviews,
  writeScopedFavorites,
  writeScopedHelpfulVotes,
  writeScopedLastOrder,
  writeScopedPromoCode,
} from '@/lib/customerIsolation';

const DEMO_ACCOUNT_STORAGE_KEY = LEGACY_STORAGE_KEYS.DEMO_ACCOUNT;
const ADMIN_PRODUCTS_STORAGE_KEY = 'zenni_eyewear_admin_products_v1';
const DEMO_ADMIN_STORAGE_KEY = 'zenni_eyewear_demo_admin_v1';

export function migrateBrowserStorageIfNeeded(defaultGuestFavorites: string[] = []): void {
  if (typeof window === 'undefined') return;
  try {
    migrateLegacyUnscopedStorage(window.localStorage, defaultGuestFavorites);
  } catch {
    // Ignore storage errors
  }
}

export function loadCartFromStorage(scopeKey = GUEST_SCOPE_KEY): CartItem[] {
  if (typeof window === 'undefined') return [];
  migrateBrowserStorageIfNeeded();
  return readScopedCart(window.localStorage, scopeKey);
}

export function saveCartToStorage(
  items: CartItem[],
  scopeKey = GUEST_SCOPE_KEY
): void {
  if (typeof window === 'undefined') return;
  writeScopedCart(window.localStorage, scopeKey, items);
}

export function loadFavoritesFromStorage(
  defaultIds: string[],
  scopeKey = GUEST_SCOPE_KEY
): string[] {
  if (typeof window === 'undefined') return scopeKey === GUEST_SCOPE_KEY ? defaultIds : [];
  migrateBrowserStorageIfNeeded(defaultIds);
  return readScopedFavorites(window.localStorage, scopeKey, defaultIds);
}

export function saveFavoritesToStorage(
  ids: string[],
  scopeKey = GUEST_SCOPE_KEY
): void {
  if (typeof window === 'undefined') return;
  writeScopedFavorites(window.localStorage, scopeKey, ids);
}

export function loadCustomReviewsFromStorage(
  scopeKey = GUEST_SCOPE_KEY
): ProductReview[] {
  if (typeof window === 'undefined') return [];
  migrateBrowserStorageIfNeeded();
  return readScopedCustomReviews(window.localStorage, scopeKey);
}

export function saveCustomReviewsToStorage(
  reviews: ProductReview[],
  scopeKey = GUEST_SCOPE_KEY
): void {
  if (typeof window === 'undefined') return;
  writeScopedCustomReviews(window.localStorage, scopeKey, reviews);
}

export function loadHelpfulVotesFromStorage(scopeKey = GUEST_SCOPE_KEY): string[] {
  if (typeof window === 'undefined') return [];
  migrateBrowserStorageIfNeeded();
  return readScopedHelpfulVotes(window.localStorage, scopeKey);
}

export function saveHelpfulVotesToStorage(
  ids: string[],
  scopeKey = GUEST_SCOPE_KEY
): void {
  if (typeof window === 'undefined') return;
  writeScopedHelpfulVotes(window.localStorage, scopeKey, ids);
}

export function loadPromoCodeFromStorage(scopeKey = GUEST_SCOPE_KEY): string | null {
  if (typeof window === 'undefined') return null;
  migrateBrowserStorageIfNeeded();
  return readScopedPromoCode(window.localStorage, scopeKey);
}

export function savePromoCodeToStorage(
  code: string | null,
  scopeKey = GUEST_SCOPE_KEY
): void {
  if (typeof window === 'undefined') return;
  writeScopedPromoCode(window.localStorage, scopeKey, code);
}

export function loadCheckoutDraftFromStorage(
  scopeKey = GUEST_SCOPE_KEY
): CheckoutDraft | null {
  if (typeof window === 'undefined') return null;
  migrateBrowserStorageIfNeeded();
  return readScopedCheckoutDraft(window.localStorage, scopeKey);
}

export function saveCheckoutDraftToStorage(
  draft: CheckoutDraft,
  scopeKey = GUEST_SCOPE_KEY
): void {
  if (typeof window === 'undefined') return;
  writeScopedCheckoutDraft(window.localStorage, scopeKey, draft);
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

export function loadDemoAccountFromStorage(): DemoAccountSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DEMO_ACCOUNT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    const legacyAddresses = Array.isArray(parsed.addresses) ? parsed.addresses : null;
    const activeId = parsed.user?.id || 'demo-user-1';
    const addressesByUserId =
      parsed.addressesByUserId && typeof parsed.addressesByUserId === 'object'
        ? parsed.addressesByUserId
        : legacyAddresses
        ? { [activeId]: legacyAddresses }
        : {};
    const settingsByUserId =
      parsed.settingsByUserId && typeof parsed.settingsByUserId === 'object'
        ? parsed.settingsByUserId
        : {};

    return {
      isAuthenticated: Boolean(parsed.isAuthenticated),
      user: parsed.user || null,
      addressesByUserId,
      settingsByUserId,
      registeredProfiles: Array.isArray(parsed.registeredProfiles)
        ? parsed.registeredProfiles
        : [],
    };
  } catch {
    return null;
  }
}

export function saveDemoAccountToStorage(session: DemoAccountSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_ACCOUNT_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadProductsFromStorage(defaultProducts: EyewearProduct[]): EyewearProduct[] {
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
