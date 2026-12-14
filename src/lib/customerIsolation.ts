import type {
  CartItem,
  CheckoutDraft,
  CompletedOrder,
  OrderStatusLabel,
  ProductReview,
} from '@/types/eyewear';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const GUEST_SCOPE_KEY = 'guest';

export const LEGACY_STORAGE_KEYS = {
  CART: 'zenni_eyewear_cart_v1',
  FAVORITES: 'zenni_eyewear_favorites_v1',
  CUSTOM_REVIEWS: 'zenni_eyewear_reviews_v1',
  HELPFUL_VOTES: 'zenni_eyewear_helpful_v1',
  PROMO_CODE: 'zenni_eyewear_promo_v1',
  CHECKOUT_DRAFT: 'zenni_eyewear_checkout_draft_v1',
  LAST_ORDER: 'zenni_eyewear_last_order_v1',
  ORDER_HISTORY: 'zenni_eyewear_order_history_v1',
  DEMO_ACCOUNT: 'zenni_eyewear_demo_account_v1',
} as const;

export const SCOPED_STORAGE_KEYS = {
  CART_BY_SCOPE: 'zenni_eyewear_cart_by_scope_v2',
  FAVORITES_BY_SCOPE: 'zenni_eyewear_favorites_by_scope_v2',
  CUSTOM_REVIEWS_BY_SCOPE: 'zenni_eyewear_reviews_by_scope_v2',
  HELPFUL_VOTES_BY_SCOPE: 'zenni_eyewear_helpful_by_scope_v2',
  PROMO_CODE_BY_SCOPE: 'zenni_eyewear_promo_by_scope_v2',
  CHECKOUT_DRAFT_BY_SCOPE: 'zenni_eyewear_checkout_draft_by_scope_v2',
  LAST_ORDER_BY_SCOPE: 'zenni_eyewear_last_order_by_scope_v2',
  MIGRATION_FLAG: 'zenni_eyewear_storage_migrated_v2',
} as const;

export function resolveCustomerScopeKey(userId?: string | null): string {
  if (typeof userId !== 'string') return GUEST_SCOPE_KEY;
  const trimmed = userId.trim();
  return trimmed ? `user:${trimmed}` : GUEST_SCOPE_KEY;
}

export function getDefaultFavoritesForScope(
  scopeKey: string,
  guestDefaults: string[]
): string[] {
  return scopeKey === GUEST_SCOPE_KEY ? [...guestDefaults] : [];
}

export function filterOrdersForUser(
  orders: CompletedOrder[],
  userId?: string | null
): CompletedOrder[] {
  if (typeof userId !== 'string' || !userId.trim()) {
    return [];
  }
  const normalizedUserId = userId.trim();
  return orders.filter(
    (order) => typeof order.userId === 'string' && order.userId === normalizedUserId
  );
}

export function findOwnedOrderByNumber(
  orders: CompletedOrder[],
  orderNumber: string,
  userId?: string | null
): CompletedOrder | null {
  if (typeof userId !== 'string' || !userId.trim()) {
    return null;
  }
  const normalizedTarget = orderNumber.replace(/^#/, '').trim().toLowerCase();
  if (!normalizedTarget) return null;

  const owned = filterOrdersForUser(orders, userId);
  return (
    owned.find((order) => order.orderNumber.toLowerCase() === normalizedTarget) || null
  );
}

export function isLastOrderVisibleForUser(
  order: CompletedOrder | null,
  userId?: string | null
): boolean {
  if (!order) return false;
  const normalizedUserId =
    typeof userId === 'string' && userId.trim() ? userId.trim() : null;
  if (normalizedUserId) {
    return order.userId === normalizedUserId;
  }
  return !order.userId;
}

function safeParseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function readScopeMap<T>(storage: StorageLike, storageKey: string): Record<string, T> {
  try {
    const parsed = safeParseJson<unknown>(storage.getItem(storageKey));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, T>;
  } catch {
    return {};
  }
}

function writeScopeMap<T>(
  storage: StorageLike,
  storageKey: string,
  map: Record<string, T>
): void {
  try {
    storage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function readScopedCart(
  storage: StorageLike,
  scopeKey: string
): CartItem[] {
  const map = readScopeMap<CartItem[]>(storage, SCOPED_STORAGE_KEYS.CART_BY_SCOPE);
  const items = map[scopeKey];
  return Array.isArray(items) ? items : [];
}

export function writeScopedCart(
  storage: StorageLike,
  scopeKey: string,
  items: CartItem[]
): void {
  const map = readScopeMap<CartItem[]>(storage, SCOPED_STORAGE_KEYS.CART_BY_SCOPE);
  map[scopeKey] = items;
  writeScopeMap(storage, SCOPED_STORAGE_KEYS.CART_BY_SCOPE, map);
}

export function readScopedFavorites(
  storage: StorageLike,
  scopeKey: string,
  guestDefaultIds: string[]
): string[] {
  const map = readScopeMap<string[]>(storage, SCOPED_STORAGE_KEYS.FAVORITES_BY_SCOPE);
  if (Object.prototype.hasOwnProperty.call(map, scopeKey) && Array.isArray(map[scopeKey])) {
    return map[scopeKey];
  }
  return getDefaultFavoritesForScope(scopeKey, guestDefaultIds);
}

export function writeScopedFavorites(
  storage: StorageLike,
  scopeKey: string,
  ids: string[]
): void {
  const map = readScopeMap<string[]>(storage, SCOPED_STORAGE_KEYS.FAVORITES_BY_SCOPE);
  map[scopeKey] = ids;
  writeScopeMap(storage, SCOPED_STORAGE_KEYS.FAVORITES_BY_SCOPE, map);
}

export function readScopedCustomReviews(
  storage: StorageLike,
  scopeKey: string
): ProductReview[] {
  const map = readScopeMap<ProductReview[]>(
    storage,
    SCOPED_STORAGE_KEYS.CUSTOM_REVIEWS_BY_SCOPE
  );
  const reviews = map[scopeKey];
  return Array.isArray(reviews) ? reviews : [];
}

export function writeScopedCustomReviews(
  storage: StorageLike,
  scopeKey: string,
  reviews: ProductReview[]
): void {
  const map = readScopeMap<ProductReview[]>(
    storage,
    SCOPED_STORAGE_KEYS.CUSTOM_REVIEWS_BY_SCOPE
  );
  map[scopeKey] = reviews;
  writeScopeMap(storage, SCOPED_STORAGE_KEYS.CUSTOM_REVIEWS_BY_SCOPE, map);
}

export function readScopedHelpfulVotes(
  storage: StorageLike,
  scopeKey: string
): string[] {
  const map = readScopeMap<string[]>(
    storage,
    SCOPED_STORAGE_KEYS.HELPFUL_VOTES_BY_SCOPE
  );
  const votes = map[scopeKey];
  return Array.isArray(votes) ? votes : [];
}

export function writeScopedHelpfulVotes(
  storage: StorageLike,
  scopeKey: string,
  ids: string[]
): void {
  const map = readScopeMap<string[]>(
    storage,
    SCOPED_STORAGE_KEYS.HELPFUL_VOTES_BY_SCOPE
  );
  map[scopeKey] = ids;
  writeScopeMap(storage, SCOPED_STORAGE_KEYS.HELPFUL_VOTES_BY_SCOPE, map);
}

export function readScopedPromoCode(
  storage: StorageLike,
  scopeKey: string
): string | null {
  const map = readScopeMap<string>(storage, SCOPED_STORAGE_KEYS.PROMO_CODE_BY_SCOPE);
  const code = map[scopeKey];
  return typeof code === 'string' && code.length > 0 ? code : null;
}

export function writeScopedPromoCode(
  storage: StorageLike,
  scopeKey: string,
  code: string | null
): void {
  const map = readScopeMap<string>(storage, SCOPED_STORAGE_KEYS.PROMO_CODE_BY_SCOPE);
  if (code) {
    map[scopeKey] = code;
  } else {
    delete map[scopeKey];
  }
  writeScopeMap(storage, SCOPED_STORAGE_KEYS.PROMO_CODE_BY_SCOPE, map);
}

export function readScopedCheckoutDraft(
  storage: StorageLike,
  scopeKey: string
): CheckoutDraft | null {
  const map = readScopeMap<CheckoutDraft>(
    storage,
    SCOPED_STORAGE_KEYS.CHECKOUT_DRAFT_BY_SCOPE
  );
  const draft = map[scopeKey];
  return draft && typeof draft === 'object' ? draft : null;
}

export function writeScopedCheckoutDraft(
  storage: StorageLike,
  scopeKey: string,
  draft: CheckoutDraft
): void {
  const map = readScopeMap<CheckoutDraft>(
    storage,
    SCOPED_STORAGE_KEYS.CHECKOUT_DRAFT_BY_SCOPE
  );
  map[scopeKey] = draft;
  writeScopeMap(storage, SCOPED_STORAGE_KEYS.CHECKOUT_DRAFT_BY_SCOPE, map);
}

export function readScopedLastOrder(
  storage: StorageLike,
  scopeKey: string
): CompletedOrder | null {
  const map = readScopeMap<CompletedOrder>(
    storage,
    SCOPED_STORAGE_KEYS.LAST_ORDER_BY_SCOPE
  );
  const order = map[scopeKey];
  return order && typeof order === 'object' ? order : null;
}

export function writeScopedLastOrder(
  storage: StorageLike,
  scopeKey: string,
  order: CompletedOrder | null
): void {
  const map = readScopeMap<CompletedOrder>(
    storage,
    SCOPED_STORAGE_KEYS.LAST_ORDER_BY_SCOPE
  );
  if (order) {
    map[scopeKey] = order;
  } else {
    delete map[scopeKey];
  }
  writeScopeMap(storage, SCOPED_STORAGE_KEYS.LAST_ORDER_BY_SCOPE, map);
}

export function updateScopedLastOrderStatus(
  storage: StorageLike,
  orderNumber: string,
  status: OrderStatusLabel
): void {
  const map = readScopeMap<CompletedOrder>(
    storage,
    SCOPED_STORAGE_KEYS.LAST_ORDER_BY_SCOPE
  );
  let changed = false;
  for (const [scopeKey, order] of Object.entries(map)) {
    if (order && order.orderNumber === orderNumber) {
      map[scopeKey] = { ...order, status };
      changed = true;
    }
  }
  if (changed) {
    writeScopeMap(storage, SCOPED_STORAGE_KEYS.LAST_ORDER_BY_SCOPE, map);
  }
}

export function readAllOrders(storage: StorageLike): CompletedOrder[] {
  try {
    const parsed = safeParseJson<unknown>(
      storage.getItem(LEGACY_STORAGE_KEYS.ORDER_HISTORY)
    );
    return Array.isArray(parsed) ? (parsed as CompletedOrder[]) : [];
  } catch {
    return [];
  }
}

export function writeAllOrders(
  storage: StorageLike,
  orders: CompletedOrder[]
): void {
  try {
    storage.setItem(LEGACY_STORAGE_KEYS.ORDER_HISTORY, JSON.stringify(orders));
  } catch {
    // Ignore storage quota errors
  }
}

export interface LegacyMigrationResult {
  migrated: boolean;
  reason: 'already-migrated' | 'migrated-guest' | 'cleared-authenticated-ambiguous';
}

/**
 * Safely migrates pre-Phase-3 unscoped localStorage keys into scope-isolated storage.
 *
 * Security / isolation guarantee:
 * - Never assigns unscoped orders, carts, wishlists, reviews, helpful votes, lastOrder,
 *   or checkout PII drafts to an authenticated customer account (even if email matches).
 * - Preserves unscoped legacy cart/favorites/reviews/helpful votes/lastOrder under `'guest'`
 *   ONLY when there was no authenticated customer session in legacy storage.
 * - Drops ambiguous unscoped state (except order history kept with explicit `userId: null`)
 *   if a signed-in customer session existed so previous user data cannot leak to guests or
 *   other accounts.
 * - Always removes unscoped checkout draft PII.
 */
export function migrateLegacyUnscopedStorage(
  storage: StorageLike,
  _defaultGuestFavorites: string[] = []
): LegacyMigrationResult {
  if (storage.getItem(SCOPED_STORAGE_KEYS.MIGRATION_FLAG) === '1') {
    return { migrated: false, reason: 'already-migrated' };
  }

  const parsedAccount = safeParseJson<{
    isAuthenticated?: boolean;
    user?: { id?: string } | null;
  }>(storage.getItem(LEGACY_STORAGE_KEYS.DEMO_ACCOUNT));
  const wasAuthenticatedLegacy = Boolean(
    parsedAccount?.isAuthenticated && parsedAccount?.user?.id
  );

  // 1. Normalize order history and preserve unowned legacy orders with explicit userId: null
  const legacyOrdersRaw = safeParseJson<unknown>(
    storage.getItem(LEGACY_STORAGE_KEYS.ORDER_HISTORY)
  );
  const legacyLastOrder = safeParseJson<CompletedOrder>(
    storage.getItem(LEGACY_STORAGE_KEYS.LAST_ORDER)
  );

  let normalizedOrders: CompletedOrder[] | null = null;
  if (Array.isArray(legacyOrdersRaw)) {
    normalizedOrders = legacyOrdersRaw.map((entry) => {
      const order = entry as CompletedOrder;
      const existingOwner =
        typeof order.userId === 'string' && order.userId.trim()
          ? order.userId.trim()
          : null;
      return {
        ...order,
        userId: existingOwner,
      };
    });
  } else if (legacyLastOrder && typeof legacyLastOrder === 'object') {
    const existingOwner =
      typeof legacyLastOrder.userId === 'string' && legacyLastOrder.userId.trim()
        ? legacyLastOrder.userId.trim()
        : null;
    normalizedOrders = [
      {
        ...legacyLastOrder,
        userId: existingOwner,
      },
    ];
  }

  if (normalizedOrders) {
    writeAllOrders(storage, normalizedOrders);
  }

  // 2. Migrate guest state ONLY when legacy session was unauthenticated
  if (!wasAuthenticatedLegacy) {
    const legacyCart = safeParseJson<unknown>(storage.getItem(LEGACY_STORAGE_KEYS.CART));
    if (Array.isArray(legacyCart) && legacyCart.length > 0) {
      const existingCartMap = readScopeMap<CartItem[]>(
        storage,
        SCOPED_STORAGE_KEYS.CART_BY_SCOPE
      );
      if (!existingCartMap[GUEST_SCOPE_KEY]) {
        writeScopedCart(storage, GUEST_SCOPE_KEY, legacyCart as CartItem[]);
      }
    }

    const legacyFavorites = safeParseJson<unknown>(
      storage.getItem(LEGACY_STORAGE_KEYS.FAVORITES)
    );
    if (Array.isArray(legacyFavorites)) {
      const existingFavMap = readScopeMap<string[]>(
        storage,
        SCOPED_STORAGE_KEYS.FAVORITES_BY_SCOPE
      );
      if (!Object.prototype.hasOwnProperty.call(existingFavMap, GUEST_SCOPE_KEY)) {
        writeScopedFavorites(
          storage,
          GUEST_SCOPE_KEY,
          legacyFavorites.filter((id): id is string => typeof id === 'string')
        );
      }
    }

    const legacyReviews = safeParseJson<unknown>(
      storage.getItem(LEGACY_STORAGE_KEYS.CUSTOM_REVIEWS)
    );
    if (Array.isArray(legacyReviews) && legacyReviews.length > 0) {
      const existingReviewMap = readScopeMap<ProductReview[]>(
        storage,
        SCOPED_STORAGE_KEYS.CUSTOM_REVIEWS_BY_SCOPE
      );
      if (!existingReviewMap[GUEST_SCOPE_KEY]) {
        writeScopedCustomReviews(
          storage,
          GUEST_SCOPE_KEY,
          (legacyReviews as ProductReview[]).map((r) => ({
            ...r,
            userId:
              typeof r.userId === 'string' && r.userId.trim() ? r.userId.trim() : null,
          }))
        );
      }
    }

    const legacyHelpful = safeParseJson<unknown>(
      storage.getItem(LEGACY_STORAGE_KEYS.HELPFUL_VOTES)
    );
    if (Array.isArray(legacyHelpful) && legacyHelpful.length > 0) {
      const existingHelpfulMap = readScopeMap<string[]>(
        storage,
        SCOPED_STORAGE_KEYS.HELPFUL_VOTES_BY_SCOPE
      );
      if (!existingHelpfulMap[GUEST_SCOPE_KEY]) {
        writeScopedHelpfulVotes(
          storage,
          GUEST_SCOPE_KEY,
          legacyHelpful.filter((id): id is string => typeof id === 'string')
        );
      }
    }

    const legacyPromo = storage.getItem(LEGACY_STORAGE_KEYS.PROMO_CODE);
    if (legacyPromo) {
      const existingPromoMap = readScopeMap<string>(
        storage,
        SCOPED_STORAGE_KEYS.PROMO_CODE_BY_SCOPE
      );
      if (!existingPromoMap[GUEST_SCOPE_KEY]) {
        writeScopedPromoCode(storage, GUEST_SCOPE_KEY, legacyPromo);
      }
    }

    if (
      legacyLastOrder &&
      typeof legacyLastOrder === 'object' &&
      !legacyLastOrder.userId
    ) {
      const existingLastOrderMap = readScopeMap<CompletedOrder>(
        storage,
        SCOPED_STORAGE_KEYS.LAST_ORDER_BY_SCOPE
      );
      if (!existingLastOrderMap[GUEST_SCOPE_KEY]) {
        writeScopedLastOrder(storage, GUEST_SCOPE_KEY, {
          ...legacyLastOrder,
          userId: null,
        });
      }
    }
  }

  // 3. Remove legacy unscoped keys (including checkout draft PII) and record migration flag
  storage.removeItem(LEGACY_STORAGE_KEYS.CART);
  storage.removeItem(LEGACY_STORAGE_KEYS.FAVORITES);
  storage.removeItem(LEGACY_STORAGE_KEYS.CUSTOM_REVIEWS);
  storage.removeItem(LEGACY_STORAGE_KEYS.HELPFUL_VOTES);
  storage.removeItem(LEGACY_STORAGE_KEYS.PROMO_CODE);
  storage.removeItem(LEGACY_STORAGE_KEYS.CHECKOUT_DRAFT);
  storage.removeItem(LEGACY_STORAGE_KEYS.LAST_ORDER);
  storage.setItem(SCOPED_STORAGE_KEYS.MIGRATION_FLAG, '1');

  return {
    migrated: true,
    reason: wasAuthenticatedLegacy
      ? 'cleared-authenticated-ambiguous'
      : 'migrated-guest',
  };
}
