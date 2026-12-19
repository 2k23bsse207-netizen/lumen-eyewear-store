import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  assertOrderOwnership,
  buildPendingPaymentSummary,
  computeOrderSnapshot,
  generateOrderNumber,
  parseOrderNumberParam,
  placeOrderSchema,
  resolveIdempotencyKey,
} from '@/lib/api/orderService';
import { toOrderDto } from '@/lib/api/dto/order';
import { parseBody } from '@/lib/api/validation';
import type { PromotionRecord } from '@/lib/api/promoPricing';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import { LEGACY_STORAGE_KEYS, SCOPED_STORAGE_KEYS } from '@/lib/customerIsolation';
import { createOrderIdempotencyKey, ORDERS_MIGRATION_V4_FLAG } from '@/lib/orderShared';
import { retireLegacyOrderStorageOnce } from '@/lib/storage';
import type { ICartItem } from '@/models/Cart';
import type { IOrder } from '@/models/Order';
import type { EyewearProduct } from '@/types/eyewear';

const baseProduct: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  id: 'prod-1124125',
  price: 45,
  stock: 5,
  status: 'active',
};

const secondProduct: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[1],
  id: 'prod-2026002',
  price: 35,
  stock: 2,
  status: 'active',
};

const validPlaceOrderBody = {
  contact: {
    email: 'buyer@example.com',
    firstName: 'Maya',
    lastName: 'Lin',
    phone: '(555) 234-5678',
  },
  shippingAddress: {
    country: 'United States',
    street: '742 Evergreen Terrace',
    apartment: 'Apt 4B',
    city: 'San Francisco',
    state: 'CA',
    zipCode: '94107',
  },
  shippingMethodId: 'standard' as const,
  payment: {
    method: 'card' as const,
    cardBrand: 'Visa',
    cardLast4: '4242',
  },
  promoCode: 'ff20',
  idempotencyKey: 'ord_valid_idempotency_key_01',
};

describe('Phase 7 order schema & helpers', () => {
  it('accepts safe checkout payload and strips PAN/CVV or client pricing spoofing via strict rejection', () => {
    const parsed = parseBody(placeOrderSchema, validPlaceOrderBody);
    assert.equal(parsed.shippingMethodId, 'standard');
    assert.equal(parsed.payment.cardLast4, '4242');

    // Reject client-supplied pricing/discount spoofing
    for (const extraField of [
      { total: 0.01 },
      { subtotal: 1 },
      { discountAmount: 999 },
      { shippingCost: 0 },
      { userId: 'someone-else' },
      { cardNumber: '4242424242424242' },
      { cvv: '424' },
      { cardExpiry: '12/28' },
    ]) {
      assert.throws(() =>
        parseBody(placeOrderSchema, {
          ...validPlaceOrderBody,
          ...extraField,
        })
      );
    }

    // Reject sensitive PAN/CVV nested inside payment object
    assert.throws(() =>
      parseBody(placeOrderSchema, {
        ...validPlaceOrderBody,
        payment: {
          method: 'card',
          cardLast4: '4242',
          cardNumber: '4242424242424242',
        },
      })
    );

    // Reject missing cardLast4 on card payment or cardLast4 on paypal
    assert.throws(() =>
      parseBody(placeOrderSchema, {
        ...validPlaceOrderBody,
        payment: { method: 'card', cardBrand: 'Visa' },
      })
    );
    assert.throws(() =>
      parseBody(placeOrderSchema, {
        ...validPlaceOrderBody,
        payment: { method: 'paypal', cardLast4: '4242' },
      })
    );
  });

  it('normalizes order number parameters and validates idempotency key conflicts', () => {
    assert.equal(parseOrderNumberParam('#zn-123456'), 'ZN-123456');
    assert.equal(parseOrderNumberParam('zn-998877'), 'ZN-998877');
    assert.throws(() => parseOrderNumberParam('bad/order$number'));
    assert.throws(
      () => parseOrderNumberParam('%E0%A4%A'),
      (err: unknown) =>
        err instanceof Error && 'status' in err && (err as { status: number }).status === 400
    );

    assert.equal(
      resolveIdempotencyKey('ord_abc_12345', 'ord_abc_12345'),
      'ord_abc_12345'
    );
    assert.throws(() =>
      resolveIdempotencyKey('ord_abc_12345', 'ord_different_999')
    );
    assert.throws(() => resolveIdempotencyKey('short', undefined));

    const generatedKey = createOrderIdempotencyKey();
    assert.match(generatedKey, /^ord_/);

    const orderNum = generateOrderNumber();
    assert.match(orderNum, /^ZN-\d{6}$/);
  });

  it('always marks newly created Phase 7 paymentSummary as pending (D10 honesty)', () => {
    const cardSummary = buildPendingPaymentSummary({
      method: 'card',
      cardBrand: 'Visa',
      cardLast4: '4242',
    });
    assert.equal(cardSummary.status, 'pending');
    assert.equal(cardSummary.cardBrand, 'Visa');
    assert.equal(cardSummary.cardLast4, '4242');
    assert.ok(cardSummary.label.includes('Pending'));

    const paypalSummary = buildPendingPaymentSummary({ method: 'paypal' });
    assert.equal(paypalSummary.status, 'pending');
    assert.ok(paypalSummary.label.includes('Pending'));
  });
});

describe('Phase 7 computeOrderSnapshot (server pricing, stock & promo enforcement)', () => {
  const prodObjId1 = new Types.ObjectId();
  const prodObjId2 = new Types.ObjectId();
  const productsByObjectId = new Map<string, EyewearProduct>([
    [String(prodObjId1), baseProduct],
    [String(prodObjId2), secondProduct],
  ]);

  const ff20Promo: PromotionRecord = {
    code: 'FF20',
    discountType: 'percentage',
    discountValue: 20,
    minSubtotal: 0,
    firstOrderOnly: false,
    startsAt: new Date('2025-01-01T00:00:00.000Z'),
    endsAt: new Date('2028-12-31T23:59:59.000Z'),
    isActive: true,
    maxRedemptions: 50,
    usageCount: 3,
  };

  it('recomputes subtotal, discount, free shipping threshold, and immutable snapshots on server', () => {
    const cartItems: ICartItem[] = [
      {
        productId: prodObjId1,
        swatchId: baseProduct.swatches[0].id,
        quantity: 2,
        entrySource: 'direct',
        lensOption: 'Standard Clear (Included)',
        configKey: 'Standard Clear (Included)',
        unitPrice: 0.01, // Spoofed/stale line price ignored by server
      },
    ];

    const input = parseBody(placeOrderSchema, validPlaceOrderBody);
    const snapshot = computeOrderSnapshot({
      owner: { type: 'user', userId: String(new Types.ObjectId()) },
      cartItems,
      productsByObjectId,
      promoRecord: ff20Promo,
      hasPriorOrder: false,
      input,
      now: new Date('2026-12-18T10:00:00.000Z'),
    });

    assert.equal(snapshot.items[0].unitPrice, 45);
    assert.equal(snapshot.items[0].lineTotal, 90);
    assert.equal(snapshot.pricing.subtotal, 90);
    assert.equal(snapshot.pricing.promoCode, 'FF20');
    assert.equal(snapshot.pricing.discountAmount, 18);
    assert.equal(snapshot.pricing.shippingCost, 0); // >= $65 free standard shipping
    assert.equal(snapshot.pricing.total, 72);
    assert.equal(snapshot.paymentSummary.status, 'pending');
    assert.equal(snapshot.requiresPromoUsageIncrement, true);
    assert.equal(snapshot.stockDeductions.length, 1);
    assert.equal(snapshot.stockDeductions[0].qty, 2);
  });

  it('charges $4.95 standard shipping below $65 and $19.00 for express shipping', () => {
    const cartItems: ICartItem[] = [
      {
        productId: prodObjId2,
        swatchId: secondProduct.swatches[0].id,
        quantity: 1,
        entrySource: 'direct',
        lensOption: 'Standard Clear (Included)',
        configKey: 'Standard Clear (Included)',
      },
    ];

    const stdInput = parseBody(placeOrderSchema, {
      ...validPlaceOrderBody,
      promoCode: null,
      shippingMethodId: 'standard',
    });
    const stdSnap = computeOrderSnapshot({
      owner: { type: 'guest', guestSessionId: 'guest-1' },
      cartItems,
      productsByObjectId,
      promoRecord: null,
      hasPriorOrder: false,
      input: stdInput,
      now: new Date('2026-12-18T10:00:00.000Z'),
    });
    assert.equal(stdSnap.pricing.subtotal, 35);
    assert.equal(stdSnap.pricing.shippingCost, 4.95);
    assert.equal(stdSnap.pricing.total, 39.95);

    const expInput = parseBody(placeOrderSchema, {
      ...validPlaceOrderBody,
      promoCode: null,
      shippingMethodId: 'express',
    });
    const expSnap = computeOrderSnapshot({
      owner: { type: 'guest', guestSessionId: 'guest-1' },
      cartItems,
      productsByObjectId,
      promoRecord: null,
      hasPriorOrder: false,
      input: expInput,
      now: new Date('2026-12-18T10:00:00.000Z'),
    });
    assert.equal(expSnap.pricing.shippingCost, 19);
    assert.equal(expSnap.pricing.total, 54);
  });

  it('aggregates requested quantity across distinct cart lines for the same product and rejects overselling', () => {
    const cartItems: ICartItem[] = [
      {
        productId: prodObjId1,
        swatchId: baseProduct.swatches[0].id,
        quantity: 3,
        entrySource: 'direct',
        lensOption: 'Standard Clear (Included)',
        configKey: 'cfg-a',
      },
      {
        productId: prodObjId1,
        swatchId: baseProduct.swatches[1]?.id ?? baseProduct.swatches[0].id,
        quantity: 3,
        entrySource: 'direct',
        lensOption: 'Standard Clear (Included)',
        configKey: 'cfg-b',
      },
    ];

    const input = parseBody(placeOrderSchema, { ...validPlaceOrderBody, promoCode: null });
    assert.throws(
      () =>
        computeOrderSnapshot({
          owner: { type: 'user', userId: String(new Types.ObjectId()) },
          cartItems,
          productsByObjectId,
          promoRecord: null,
          hasPriorOrder: false,
          input,
        }),
      /Only 5 units/
    );
  });

  it('rejects expired or ineligible promo codes rather than silently charging unexpected totals', () => {
    const cartItems: ICartItem[] = [
      {
        productId: prodObjId1,
        swatchId: baseProduct.swatches[0].id,
        quantity: 1,
        entrySource: 'direct',
        lensOption: 'Standard Clear (Included)',
        configKey: 'cfg-a',
      },
    ];

    const expiredPromo: PromotionRecord = {
      ...ff20Promo,
      endsAt: new Date('2024-01-01T00:00:00.000Z'),
    };

    const input = parseBody(placeOrderSchema, validPlaceOrderBody);
    assert.throws(
      () =>
        computeOrderSnapshot({
          owner: { type: 'user', userId: String(new Types.ObjectId()) },
          cartItems,
          productsByObjectId,
          promoRecord: expiredPromo,
          hasPriorOrder: false,
          input,
          now: new Date('2026-12-18T10:00:00.000Z'),
        }),
      /invalid or has expired/
    );
  });
});

describe('Phase 7 ownership, DTO & D6 storage retirement', () => {
  it('enforces order ownership for users and guests strictly', () => {
    const userA = new Types.ObjectId();
    const userB = new Types.ObjectId();

    assert.doesNotThrow(() =>
      assertOrderOwnership(
        { userId: userA, guestSessionId: undefined },
        { type: 'user', userId: String(userA) }
      )
    );
    assert.throws(() =>
      assertOrderOwnership(
        { userId: userA, guestSessionId: undefined },
        { type: 'user', userId: String(userB) }
      )
    );
    assert.throws(() =>
      assertOrderOwnership(
        { userId: userA, guestSessionId: undefined },
        { type: 'guest', guestSessionId: 'guest-1' }
      )
    );
    assert.doesNotThrow(() =>
      assertOrderOwnership(
        { userId: null, guestSessionId: 'guest-1' },
        { type: 'guest', guestSessionId: 'guest-1' }
      )
    );
    assert.throws(() =>
      assertOrderOwnership(
        { userId: null, guestSessionId: 'guest-1' },
        { type: 'guest', guestSessionId: 'guest-2' }
      )
    );
  });

  it('includes paymentStatus and statusHistory in toOrderDto without leaking internals', () => {
    const order: IOrder = {
      orderNumber: 'ZN-778899',
      userId: null,
      guestSessionId: 'secret-guest-scope',
      idempotencyKey: 'ord_secret_123456',
      requestFingerprint: 'sha256-secret',
      contact: {
        email: 'guest@example.com',
        firstName: 'Sam',
        lastName: 'Lee',
        phone: '555-222-3333',
      },
      shippingAddress: {
        recipientName: 'Sam Lee',
        phone: '555-222-3333',
        country: 'United States',
        street: '10 Main St',
        apartment: '',
        city: 'Austin',
        state: 'TX',
        zipCode: '78701',
      },
      billingAddress: { sameAsShipping: true },
      shippingMethod: {
        id: 'standard',
        label: 'Standard Shipping',
        eta: '5-7 days',
        price: 4.95,
      },
      paymentSummary: {
        method: 'card',
        status: 'pending',
        label: 'Visa ending in 4242 (Demo — Payment Pending)',
        cardBrand: 'Visa',
        cardLast4: '4242',
        transactionRef: 'internal-tx',
      },
      status: 'Confirmed',
      statusHistory: [
        {
          status: 'Confirmed',
          timestamp: new Date('2026-12-18T10:00:00.000Z'),
          note: 'Order created (demo payment pending)',
        },
      ],
      pricing: {
        subtotal: 45,
        promoCode: null,
        discountAmount: 0,
        shippingCost: 4.95,
        total: 49.95,
      },
      items: [
        {
          productId: new Types.ObjectId(),
          productSnapshot: {
            productId: baseProduct.id,
            slug: baseProduct.slug,
            sku: baseProduct.sku,
            name: baseProduct.name,
            brandLine: baseProduct.brandLine,
            basePrice: baseProduct.price,
            shape: baseProduct.shape,
            specifications: baseProduct.specifications,
          },
          swatchSnapshot: baseProduct.swatches[0],
          quantity: 1,
          unitPrice: 45,
          lineTotal: 45,
          entrySource: 'direct',
          lensOption: 'Standard Clear (Included)',
        },
      ],
      placedAt: new Date('2026-12-18T10:00:00.000Z'),
    };

    const dto = toOrderDto(order);
    assert.equal(dto.paymentStatus, 'pending');
    assert.equal(dto.statusHistory?.length, 1);
    assert.equal(dto.statusHistory?.[0].status, 'Confirmed (Demo)');
    assert.ok(!('guestSessionId' in dto));
    assert.ok(!('idempotencyKey' in dto));
    assert.ok(!('requestFingerprint' in dto));
    assert.ok(!('transactionRef' in dto.paymentSummary));
  });

  it('retires legacy browser order storage keys once without importing fake demo orders', () => {
    const store = new Map<string, string>([
      [LEGACY_STORAGE_KEYS.ORDER_HISTORY, JSON.stringify([{ orderNumber: 'ZN-OLD' }])],
      [LEGACY_STORAGE_KEYS.LAST_ORDER, JSON.stringify({ orderNumber: 'ZN-OLD' })],
      [SCOPED_STORAGE_KEYS.LAST_ORDER_BY_SCOPE, JSON.stringify({ guest: { orderNumber: 'ZN-OLD' } })],
    ]);
    (globalThis as unknown as { window?: { localStorage: Storage } }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => store.clear(),
        key: () => null,
        get length() {
          return store.size;
        },
      },
    };

    try {
      retireLegacyOrderStorageOnce();
      assert.equal(store.has(LEGACY_STORAGE_KEYS.ORDER_HISTORY), false);
      assert.equal(store.has(LEGACY_STORAGE_KEYS.LAST_ORDER), false);
      assert.equal(store.has(SCOPED_STORAGE_KEYS.LAST_ORDER_BY_SCOPE), false);
      assert.equal(store.get(ORDERS_MIGRATION_V4_FLAG), '1');
    } finally {
      delete (globalThis as unknown as { window?: unknown }).window;
    }
  });
});
