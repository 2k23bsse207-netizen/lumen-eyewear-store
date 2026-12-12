import {
  CartItem,
  CheckoutDraft,
  CompletedOrder,
  DemoAccountSession,
  DemoAdminSession,
  EyewearProduct,
  ProductReview,
} from '../types/eyewear';

const CART_STORAGE_KEY = 'zenni_eyewear_cart_v1';
const FAVORITES_STORAGE_KEY = 'zenni_eyewear_favorites_v1';
const CUSTOM_REVIEWS_STORAGE_KEY = 'zenni_eyewear_reviews_v1';
const HELPFUL_VOTES_STORAGE_KEY = 'zenni_eyewear_helpful_v1';
const PROMO_CODE_STORAGE_KEY = 'zenni_eyewear_promo_v1';
const CHECKOUT_DRAFT_STORAGE_KEY = 'zenni_eyewear_checkout_draft_v1';
const LAST_ORDER_STORAGE_KEY = 'zenni_eyewear_last_order_v1';
const ORDER_HISTORY_STORAGE_KEY = 'zenni_eyewear_order_history_v1';
const DEMO_ACCOUNT_STORAGE_KEY = 'zenni_eyewear_demo_account_v1';
const ADMIN_PRODUCTS_STORAGE_KEY = 'zenni_eyewear_admin_products_v1';
const DEMO_ADMIN_STORAGE_KEY = 'zenni_eyewear_demo_admin_v1';

export function loadCartFromStorage(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCartToStorage(items: CartItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadFavoritesFromStorage(defaultIds: string[]): string[] {
  if (typeof window === 'undefined') return defaultIds;
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return defaultIds;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : defaultIds;
  } catch {
    return defaultIds;
  }
}

export function saveFavoritesToStorage(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCustomReviewsFromStorage(): ProductReview[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_REVIEWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomReviewsToStorage(reviews: ProductReview[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_REVIEWS_STORAGE_KEY, JSON.stringify(reviews));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHelpfulVotesFromStorage(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HELPFUL_VOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHelpfulVotesToStorage(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HELPFUL_VOTES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPromoCodeFromStorage(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PROMO_CODE_STORAGE_KEY);
    return raw ? raw : null;
  } catch {
    return null;
  }
}

export function savePromoCodeToStorage(code: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (code) {
      window.localStorage.setItem(PROMO_CODE_STORAGE_KEY, code);
    } else {
      window.localStorage.removeItem(PROMO_CODE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCheckoutDraftFromStorage(): CheckoutDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CHECKOUT_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCheckoutDraftToStorage(draft: CheckoutDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHECKOUT_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLastOrderFromStorage(): CompletedOrder | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLastOrderToStorage(order: CompletedOrder): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_ORDER_STORAGE_KEY, JSON.stringify(order));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOrderHistoryFromStorage(): CompletedOrder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ORDER_HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
    // Migrate legacy single lastOrder if order history list does not exist yet
    const lastOrder = loadLastOrderFromStorage();
    return lastOrder ? [lastOrder] : [];
  } catch {
    return [];
  }
}

export function saveOrderHistoryToStorage(orders: CompletedOrder[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ORDER_HISTORY_STORAGE_KEY, JSON.stringify(orders));
  } catch {
    // Ignore storage quota errors
  }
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
