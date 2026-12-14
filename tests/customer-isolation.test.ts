import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GUEST_SCOPE_KEY,
  LEGACY_STORAGE_KEYS,
  SCOPED_STORAGE_KEYS,
  filterOrdersForUser,
  findOwnedOrderByNumber,
  isLastOrderVisibleForUser,
  migrateLegacyUnscopedStorage,
  readAllOrders,
  readScopedCart,
  readScopedCheckoutDraft,
  readScopedCustomReviews,
  readScopedFavorites,
  readScopedHelpfulVotes,
  readScopedLastOrder,
  readScopedPromoCode,
  resolveCustomerScopeKey,
  updateScopedLastOrderStatus,
  writeAllOrders,
  writeScopedCart,
  writeScopedCheckoutDraft,
  writeScopedCustomReviews,
  writeScopedFavorites,
  writeScopedHelpfulVotes,
  writeScopedLastOrder,
  writeScopedPromoCode,
  type StorageLike,
} from '@/lib/customerIsolation';
import {
  createInitialDemoAccountSession,
  demoCreateAccount,
  demoSignIn,
  demoSignOut,
  getUserAddresses,
} from '@/lib/demoAuth';
import { applyPlaceOrderState } from '@/lib/cartStock';
import { calculateCheckoutTotals } from '@/lib/checkout';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type {
  CartItem,
  CheckoutDraft,
  CompletedOrder,
  ProductReview,
} from '@/types/eyewear';

class MemoryStorage implements StorageLike {
  private data = new Map<string, string>();

  getItem(key: string): string | null {
    return this.data.has(key) ? this.data.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const DEFAULT_GUEST_FAVORITES = ['prod-1124125'];
const sampleProductA = HOLIDAY_BEST_SELLERS[0];
const sampleProductB = HOLIDAY_BEST_SELLERS[1];

function makeOrder(
  orderNumber: string,
  userId?: string | null,
  email = 'customer@example.com'
): CompletedOrder {
  const items: CartItem[] = [
    {
      product: sampleProductA,
      swatch: sampleProductA.swatches[0],
      quantity: 1,
      lensOption: 'Standard Clear (Included)',
      unitPrice: sampleProductA.price,
    },
  ];
  const pricing = calculateCheckoutTotals(items, null, 'standard');
  return {
    orderNumber,
    userId,
    placedAt: 'Dec 14, 2026, 10:00 AM',
    status: 'Confirmed (Demo)',
    items,
    contact: {
      email,
      firstName: 'Jordan',
      lastName: 'Taylor',
      phone: '415-555-0194',
    },
    address: {
      country: 'United States',
      street: '742 Evergreen Terrace',
      apartment: 'Apt 4B',
      city: 'San Francisco',
      state: 'CA',
      zipCode: '94107',
    },
    shippingMethod: {
      id: 'standard',
      label: 'Standard Shipping',
      eta: '5-7 business days',
      price: pricing.shippingCost,
    },
    paymentSummary: {
      method: 'card',
      label: 'Visa ending in 4242 (Demo)',
      cardBrand: 'Visa',
      cardLast4: '4242',
    },
    pricing: {
      subtotal: pricing.subtotal,
      promoCode: pricing.appliedPromoCode,
      discountAmount: pricing.discountAmount,
      shippingCost: pricing.shippingCost,
      total: pricing.total,
    },
  };
}

function makeReview(id: string, userId?: string | null, author = 'Alex'): ProductReview {
  return {
    id,
    productId: sampleProductA.id,
    userId,
    author,
    date: 'Dec 14, 2026',
    rating: 5,
    title: 'Great frames',
    comment: 'Super comfortable all day.',
    verifiedPurchase: true,
    helpfulCount: 0,
  };
}

function makeDraft(email: string, street: string): CheckoutDraft {
  return {
    contact: {
      email,
      firstName: 'Test',
      lastName: 'Buyer',
      phone: '555-0199',
    },
    address: {
      country: 'United States',
      street,
      apartment: '',
      city: 'Austin',
      state: 'TX',
      zipCode: '78701',
    },
    shippingMethodId: 'standard',
  };
}

describe('Customer scope resolution & guest behavior', () => {
  it('resolves guest vs user scope keys and isolates guest defaults', () => {
    assert.equal(resolveCustomerScopeKey(null), GUEST_SCOPE_KEY);
    assert.equal(resolveCustomerScopeKey(undefined), GUEST_SCOPE_KEY);
    assert.equal(resolveCustomerScopeKey(''), GUEST_SCOPE_KEY);
    assert.equal(resolveCustomerScopeKey('   '), GUEST_SCOPE_KEY);
    assert.equal(resolveCustomerScopeKey('demo-user-1'), 'user:demo-user-1');

    const storage = new MemoryStorage();
    assert.deepEqual(
      readScopedFavorites(storage, GUEST_SCOPE_KEY, DEFAULT_GUEST_FAVORITES),
      DEFAULT_GUEST_FAVORITES
    );
    assert.deepEqual(
      readScopedFavorites(storage, 'user:demo-user-1', DEFAULT_GUEST_FAVORITES),
      []
    );
  });

  it('preserves guest cart, favorites, reviews, helpful votes, checkout draft, and guest lastOrder', () => {
    const storage = new MemoryStorage();
    const guestCart: CartItem[] = [
      {
        product: sampleProductA,
        swatch: sampleProductA.swatches[0],
        quantity: 1,
        lensOption: 'Standard Clear (Included)',
        unitPrice: sampleProductA.price,
      },
    ];
    const guestDraft = makeDraft('guest@example.com', '10 Guest Ave');
    const guestReview = makeReview('rev-guest-1', null, 'Guest Reviewer');
    const guestOrder = makeOrder('ZN-GUEST1', null, 'guest@example.com');

    writeScopedCart(storage, GUEST_SCOPE_KEY, guestCart);
    writeScopedPromoCode(storage, GUEST_SCOPE_KEY, 'FF20');
    writeScopedFavorites(storage, GUEST_SCOPE_KEY, [sampleProductA.id, sampleProductB.id]);
    writeScopedCustomReviews(storage, GUEST_SCOPE_KEY, [guestReview]);
    writeScopedHelpfulVotes(storage, GUEST_SCOPE_KEY, ['rev-seeded-1']);
    writeScopedCheckoutDraft(storage, GUEST_SCOPE_KEY, guestDraft);
    writeScopedLastOrder(storage, GUEST_SCOPE_KEY, guestOrder);

    assert.equal(readScopedCart(storage, GUEST_SCOPE_KEY).length, 1);
    assert.equal(readScopedPromoCode(storage, GUEST_SCOPE_KEY), 'FF20');
    assert.deepEqual(
      readScopedFavorites(storage, GUEST_SCOPE_KEY, DEFAULT_GUEST_FAVORITES),
      [sampleProductA.id, sampleProductB.id]
    );
    assert.equal(readScopedCustomReviews(storage, GUEST_SCOPE_KEY)[0].id, 'rev-guest-1');
    assert.deepEqual(readScopedHelpfulVotes(storage, GUEST_SCOPE_KEY), ['rev-seeded-1']);
    assert.equal(
      readScopedCheckoutDraft(storage, GUEST_SCOPE_KEY)?.address.street,
      '10 Guest Ave'
    );
    assert.equal(readScopedLastOrder(storage, GUEST_SCOPE_KEY)?.orderNumber, 'ZN-GUEST1');
    assert.equal(isLastOrderVisibleForUser(guestOrder, null), true);
    assert.equal(isLastOrderVisibleForUser(guestOrder, 'user-a'), false);
  });
});

describe('Account switching, sign-out & cross-customer data isolation', () => {
  it('isolates cart, wishlist, promo, reviews, helpful votes, checkout draft, and lastOrder across sign-out and account switching', () => {
    const storage = new MemoryStorage();

    // Create two distinct customer accounts in the same session
    let authSession = createInitialDemoAccountSession();
    authSession = demoCreateAccount(authSession, {
      firstName: 'Alice',
      lastName: 'Chen',
      email: 'alice@example.com',
    });
    const userA = authSession.user!;

    authSession = demoCreateAccount(authSession, {
      firstName: 'Ben',
      lastName: 'Patel',
      email: 'ben@example.com',
    });
    const userB = authSession.user!;
    assert.notEqual(userA.id, userB.id);

    const scopeA = resolveCustomerScopeKey(userA.id);
    const scopeB = resolveCustomerScopeKey(userB.id);

    // Populate Account A state
    const orderA = makeOrder('ZN-ALICE-1', userA.id, userA.email);
    writeScopedCart(storage, scopeA, [
      {
        product: sampleProductA,
        swatch: sampleProductA.swatches[0],
        quantity: 2,
        lensOption: 'Blokz® Blue Light',
        unitPrice: sampleProductA.price + 16.95,
      },
    ]);
    writeScopedPromoCode(storage, scopeA, 'FF20');
    writeScopedFavorites(storage, scopeA, [sampleProductA.id]);
    writeScopedCustomReviews(storage, scopeA, [makeReview('rev-a', userA.id, 'Alice C.')]);
    writeScopedHelpfulVotes(storage, scopeA, ['rev-seeded-alice']);
    writeScopedCheckoutDraft(storage, scopeA, makeDraft('alice@example.com', '123 Alice Way'));
    writeScopedLastOrder(storage, scopeA, orderA);
    writeAllOrders(storage, [orderA]);

    // Switch to Account B -> Account B sees zero data from Account A (and zero guest defaults)
    assert.deepEqual(readScopedCart(storage, scopeB), []);
    assert.equal(readScopedPromoCode(storage, scopeB), null);
    assert.deepEqual(readScopedFavorites(storage, scopeB, DEFAULT_GUEST_FAVORITES), []);
    assert.deepEqual(readScopedCustomReviews(storage, scopeB), []);
    assert.deepEqual(readScopedHelpfulVotes(storage, scopeB), []);
    assert.equal(readScopedCheckoutDraft(storage, scopeB), null);
    assert.equal(readScopedLastOrder(storage, scopeB), null);
    assert.deepEqual(filterOrdersForUser(readAllOrders(storage), userB.id), []);
    assert.equal(isLastOrderVisibleForUser(orderA, userB.id), false);

    // Populate Account B with its own distinct data
    const orderB = makeOrder('ZN-BEN-1', userB.id, userB.email);
    writeScopedCart(storage, scopeB, [
      {
        product: sampleProductB,
        swatch: sampleProductB.swatches[0],
        quantity: 1,
        lensOption: 'Standard Clear (Included)',
        unitPrice: sampleProductB.price,
      },
    ]);
    writeScopedFavorites(storage, scopeB, [sampleProductB.id]);
    writeScopedCustomReviews(storage, scopeB, [makeReview('rev-b', userB.id, 'Ben P.')]);
    writeScopedLastOrder(storage, scopeB, orderB);
    writeAllOrders(storage, [orderB, orderA]);

    // Sign out -> Guest must not see either Account A's or Account B's data
    const signedOut = demoSignOut(authSession);
    assert.equal(signedOut.isAuthenticated, false);
    assert.equal(signedOut.user, null);

    assert.deepEqual(readScopedCart(storage, GUEST_SCOPE_KEY), []);
    assert.equal(readScopedPromoCode(storage, GUEST_SCOPE_KEY), null);
    assert.deepEqual(
      readScopedFavorites(storage, GUEST_SCOPE_KEY, DEFAULT_GUEST_FAVORITES),
      DEFAULT_GUEST_FAVORITES
    );
    assert.deepEqual(readScopedCustomReviews(storage, GUEST_SCOPE_KEY), []);
    assert.deepEqual(readScopedHelpfulVotes(storage, GUEST_SCOPE_KEY), []);
    assert.equal(readScopedCheckoutDraft(storage, GUEST_SCOPE_KEY), null);
    assert.equal(readScopedLastOrder(storage, GUEST_SCOPE_KEY), null);
    assert.deepEqual(filterOrdersForUser(readAllOrders(storage), null), []);
    assert.equal(isLastOrderVisibleForUser(orderA, null), false);
    assert.equal(isLastOrderVisibleForUser(orderB, null), false);

    // Sign back into Account A -> Account A retains its own state without Account B's leakage
    const resignedA = demoSignIn(signedOut, 'alice@example.com', 'password123');
    assert.equal(resignedA.user?.id, userA.id);
    assert.equal(readScopedCart(storage, scopeA)[0].product.id, sampleProductA.id);
    assert.equal(readScopedPromoCode(storage, scopeA), 'FF20');
    assert.deepEqual(
      readScopedFavorites(storage, scopeA, DEFAULT_GUEST_FAVORITES),
      [sampleProductA.id]
    );
    assert.equal(readScopedCustomReviews(storage, scopeA).length, 1);
    assert.equal(readScopedCustomReviews(storage, scopeA)[0].id, 'rev-a');
    assert.deepEqual(readScopedHelpfulVotes(storage, scopeA), ['rev-seeded-alice']);
    assert.equal(
      readScopedCheckoutDraft(storage, scopeA)?.address.street,
      '123 Alice Way'
    );
    assert.equal(readScopedLastOrder(storage, scopeA)?.orderNumber, 'ZN-ALICE-1');
    assert.deepEqual(
      filterOrdersForUser(readAllOrders(storage), userA.id).map((o) => o.orderNumber),
      ['ZN-ALICE-1']
    );
    assert.deepEqual(getUserAddresses(resignedA, userA.id), []);
  });
});

describe('Order ownership & admin status sync', () => {
  it('enforces strict userId ownership when filtering and looking up account orders', () => {
    const orderOwnedByA = makeOrder('ZN-1001', 'user-a', 'alice@example.com');
    const orderOwnedByB = makeOrder('ZN-1002', 'user-b', 'alice@example.com'); // same email, different userId
    const guestOrder = makeOrder('ZN-1003', null, 'alice@example.com');
    const legacyUnownedOrder = makeOrder('ZN-1004', undefined, 'alice@example.com');
    const allOrders = [orderOwnedByA, orderOwnedByB, guestOrder, legacyUnownedOrder];

    // Unauthenticated callers get zero orders
    assert.deepEqual(filterOrdersForUser(allOrders, null), []);
    assert.deepEqual(filterOrdersForUser(allOrders, undefined), []);
    assert.deepEqual(filterOrdersForUser(allOrders, ''), []);

    // User A only sees ZN-1001 even though all orders share alice@example.com
    assert.deepEqual(
      filterOrdersForUser(allOrders, 'user-a').map((o) => o.orderNumber),
      ['ZN-1001']
    );

    // Direct order detail lookup enforces ownership
    assert.equal(findOwnedOrderByNumber(allOrders, 'zn-1001', 'user-a')?.orderNumber, 'ZN-1001');
    assert.equal(findOwnedOrderByNumber(allOrders, '#ZN-1001', 'user-a')?.orderNumber, 'ZN-1001');
    assert.equal(findOwnedOrderByNumber(allOrders, 'ZN-1002', 'user-a'), null);
    assert.equal(findOwnedOrderByNumber(allOrders, 'ZN-1003', 'user-a'), null);
    assert.equal(findOwnedOrderByNumber(allOrders, 'ZN-1004', 'user-a'), null);
    assert.equal(findOwnedOrderByNumber(allOrders, 'ZN-1001', null), null);
  });

  it('preserves order userId through applyPlaceOrderState and syncs scoped lastOrder status updates', () => {
    const storage = new MemoryStorage();
    const orderA = makeOrder('ZN-2001', 'user-a', 'a@example.com');
    const placed = applyPlaceOrderState({
      order: orderA,
      catalogProducts: [{ ...sampleProductA, stock: 5 }],
      orderHistory: [],
    });

    assert.equal(placed.ok, true);
    assert.equal(placed.order?.userId, 'user-a');
    assert.equal(placed.orderHistory[0].userId, 'user-a');

    writeScopedLastOrder(storage, 'user:user-a', placed.order);
    updateScopedLastOrderStatus(storage, 'ZN-2001', 'Shipped (Demo)');

    assert.equal(readScopedLastOrder(storage, 'user:user-a')?.status, 'Shipped (Demo)');
    assert.equal(readScopedLastOrder(storage, GUEST_SCOPE_KEY), null);
  });
});

describe('Safe legacy unscoped localStorage migration', () => {
  it('migrates legacy guest data safely without assigning legacy orders to any customer account', () => {
    const storage = new MemoryStorage();

    // Pre-Phase-3 guest browser state (no signed-in session)
    storage.setItem(
      LEGACY_STORAGE_KEYS.DEMO_ACCOUNT,
      JSON.stringify({ isAuthenticated: false, user: null })
    );
    storage.setItem(
      LEGACY_STORAGE_KEYS.CART,
      JSON.stringify([
        {
          product: sampleProductA,
          swatch: sampleProductA.swatches[0],
          quantity: 1,
          lensOption: 'Standard Clear (Included)',
        },
      ])
    );
    storage.setItem(LEGACY_STORAGE_KEYS.FAVORITES, JSON.stringify([sampleProductB.id]));
    storage.setItem(
      LEGACY_STORAGE_KEYS.CUSTOM_REVIEWS,
      JSON.stringify([makeReview('legacy-rev-1', undefined, 'Prior Guest')])
    );
    storage.setItem(LEGACY_STORAGE_KEYS.HELPFUL_VOTES, JSON.stringify(['rev-1']));
    storage.setItem(LEGACY_STORAGE_KEYS.PROMO_CODE, 'FF20');
    storage.setItem(
      LEGACY_STORAGE_KEYS.CHECKOUT_DRAFT,
      JSON.stringify(makeDraft('pii@example.com', '99 Sensitive St'))
    );
    const legacyGuestOrder = makeOrder('ZN-LEG-1', undefined, 'jordan@lumen-demo.com');
    storage.setItem(LEGACY_STORAGE_KEYS.ORDER_HISTORY, JSON.stringify([legacyGuestOrder]));
    storage.setItem(LEGACY_STORAGE_KEYS.LAST_ORDER, JSON.stringify(legacyGuestOrder));

    const result = migrateLegacyUnscopedStorage(storage, DEFAULT_GUEST_FAVORITES);
    assert.equal(result.migrated, true);
    assert.equal(result.reason, 'migrated-guest');

    // Guest keeps legacy guest cart, favorites, reviews, helpful, promo, lastOrder
    assert.equal(readScopedCart(storage, GUEST_SCOPE_KEY).length, 1);
    assert.deepEqual(
      readScopedFavorites(storage, GUEST_SCOPE_KEY, DEFAULT_GUEST_FAVORITES),
      [sampleProductB.id]
    );
    assert.equal(readScopedCustomReviews(storage, GUEST_SCOPE_KEY).length, 1);
    assert.equal(readScopedCustomReviews(storage, GUEST_SCOPE_KEY)[0].userId, null);
    assert.deepEqual(readScopedHelpfulVotes(storage, GUEST_SCOPE_KEY), ['rev-1']);
    assert.equal(readScopedPromoCode(storage, GUEST_SCOPE_KEY), 'FF20');
    assert.equal(readScopedLastOrder(storage, GUEST_SCOPE_KEY)?.orderNumber, 'ZN-LEG-1');

    // Unscoped PII checkout draft is removed and never migrated
    assert.equal(readScopedCheckoutDraft(storage, GUEST_SCOPE_KEY), null);
    assert.equal(storage.getItem(LEGACY_STORAGE_KEYS.CHECKOUT_DRAFT), null);

    // Legacy orders remain explicitly unowned (userId: null) — never claimed by demo-user-1 even on email match
    const normalizedOrders = readAllOrders(storage);
    assert.equal(normalizedOrders.length, 1);
    assert.equal(normalizedOrders[0].userId, null);
    assert.deepEqual(filterOrdersForUser(normalizedOrders, 'demo-user-1'), []);

    // Legacy unscoped keys are removed and re-migration is a no-op
    assert.equal(storage.getItem(LEGACY_STORAGE_KEYS.CART), null);
    assert.equal(storage.getItem(LEGACY_STORAGE_KEYS.FAVORITES), null);
    assert.equal(storage.getItem(LEGACY_STORAGE_KEYS.LAST_ORDER), null);
    assert.equal(storage.getItem(SCOPED_STORAGE_KEYS.MIGRATION_FLAG), '1');

    const secondRun = migrateLegacyUnscopedStorage(storage, DEFAULT_GUEST_FAVORITES);
    assert.equal(secondRun.migrated, false);
    assert.equal(secondRun.reason, 'already-migrated');
  });

  it('drops ambiguous unscoped data when an authenticated session existed so nothing leaks to guest or wrong accounts', () => {
    const storage = new MemoryStorage();

    storage.setItem(
      LEGACY_STORAGE_KEYS.DEMO_ACCOUNT,
      JSON.stringify({
        isAuthenticated: true,
        user: {
          id: 'demo-user-1',
          email: 'jordan@lumen-demo.com',
        },
      })
    );
    storage.setItem(
      LEGACY_STORAGE_KEYS.CART,
      JSON.stringify([
        {
          product: sampleProductA,
          swatch: sampleProductA.swatches[0],
          quantity: 1,
          lensOption: 'Standard Clear (Included)',
        },
      ])
    );
    storage.setItem(LEGACY_STORAGE_KEYS.FAVORITES, JSON.stringify([sampleProductA.id]));
    storage.setItem(
      LEGACY_STORAGE_KEYS.CUSTOM_REVIEWS,
      JSON.stringify([makeReview('legacy-rev-auth', undefined, 'Some User')])
    );
    storage.setItem(LEGACY_STORAGE_KEYS.HELPFUL_VOTES, JSON.stringify(['rev-2']));
    storage.setItem(LEGACY_STORAGE_KEYS.PROMO_CODE, 'FF20');
    storage.setItem(
      LEGACY_STORAGE_KEYS.CHECKOUT_DRAFT,
      JSON.stringify(makeDraft('jordan@lumen-demo.com', '742 Evergreen Terrace'))
    );
    const legacyOrder = makeOrder('ZN-LEG-AUTH', undefined, 'jordan@lumen-demo.com');
    storage.setItem(LEGACY_STORAGE_KEYS.LAST_ORDER, JSON.stringify(legacyOrder));

    const result = migrateLegacyUnscopedStorage(storage, DEFAULT_GUEST_FAVORITES);
    assert.equal(result.migrated, true);
    assert.equal(result.reason, 'cleared-authenticated-ambiguous');

    const userScope = resolveCustomerScopeKey('demo-user-1');

    // Neither User 1 nor Guest inherits ambiguous unscoped cart/wishlist/reviews/helpful/lastOrder/checkoutDraft
    assert.deepEqual(readScopedCart(storage, userScope), []);
    assert.deepEqual(readScopedCart(storage, GUEST_SCOPE_KEY), []);
    assert.deepEqual(readScopedFavorites(storage, userScope, DEFAULT_GUEST_FAVORITES), []);
    assert.deepEqual(
      readScopedFavorites(storage, GUEST_SCOPE_KEY, DEFAULT_GUEST_FAVORITES),
      DEFAULT_GUEST_FAVORITES
    );
    assert.deepEqual(readScopedCustomReviews(storage, userScope), []);
    assert.deepEqual(readScopedCustomReviews(storage, GUEST_SCOPE_KEY), []);
    assert.deepEqual(readScopedHelpfulVotes(storage, userScope), []);
    assert.deepEqual(readScopedHelpfulVotes(storage, GUEST_SCOPE_KEY), []);
    assert.equal(readScopedPromoCode(storage, userScope), null);
    assert.equal(readScopedPromoCode(storage, GUEST_SCOPE_KEY), null);
    assert.equal(readScopedCheckoutDraft(storage, userScope), null);
    assert.equal(readScopedCheckoutDraft(storage, GUEST_SCOPE_KEY), null);
    assert.equal(readScopedLastOrder(storage, userScope), null);
    assert.equal(readScopedLastOrder(storage, GUEST_SCOPE_KEY), null);

    // Legacy single lastOrder was still archived into store-wide orderHistory with explicit userId: null
    const allOrders = readAllOrders(storage);
    assert.equal(allOrders.length, 1);
    assert.equal(allOrders[0].orderNumber, 'ZN-LEG-AUTH');
    assert.equal(allOrders[0].userId, null);
    assert.deepEqual(filterOrdersForUser(allOrders, 'demo-user-1'), []);
  });

  it('handles malformed legacy JSON safely without throwing', () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_STORAGE_KEYS.DEMO_ACCOUNT, '{broken-json');
    storage.setItem(LEGACY_STORAGE_KEYS.CART, 'not-json');
    storage.setItem(LEGACY_STORAGE_KEYS.ORDER_HISTORY, '[bad');
    storage.setItem(LEGACY_STORAGE_KEYS.CHECKOUT_DRAFT, '{nope');

    const result = migrateLegacyUnscopedStorage(storage, DEFAULT_GUEST_FAVORITES);
    assert.equal(result.migrated, true);
    assert.equal(storage.getItem(SCOPED_STORAGE_KEYS.MIGRATION_FLAG), '1');
    assert.equal(storage.getItem(LEGACY_STORAGE_KEYS.CART), null);
    assert.equal(storage.getItem(LEGACY_STORAGE_KEYS.CHECKOUT_DRAFT), null);
    assert.deepEqual(readScopedCart(storage, GUEST_SCOPE_KEY), []);
  });
});
