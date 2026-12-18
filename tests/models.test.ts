import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import {
  CartModel,
  OrderModel,
  ProductModel,
  PromotionModel,
  ReviewModel,
  UserModel,
} from '@/models';
import { userSchema } from '@/models/User';

const seededProduct = HOLIDAY_BEST_SELLERS[0];

function buildValidProductPayload() {
  return {
    slug: seededProduct.slug,
    sku: seededProduct.sku,
    name: seededProduct.name,
    brandLine: seededProduct.brandLine,
    description: seededProduct.description,
    price: seededProduct.price,
    originalPrice: seededProduct.originalPrice,
    stock: 25,
    status: 'active' as const,
    categoryTags: seededProduct.categoryTags,
    shape: seededProduct.shape,
    lensType: 'clear' as const,
    badge: seededProduct.badge,
    deliveryNote: seededProduct.deliveryNote,
    features: seededProduct.features,
    specifications: seededProduct.specifications,
    swatches: seededProduct.swatches,
    rating: seededProduct.rating,
    reviewCount: 2400,
  };
}

function buildValidCustomization(overrides?: {
  usageId?: 'single-vision' | 'progressive-premium';
  odAdd?: string;
  pdMode?: 'single' | 'dual';
  pdRight?: string;
  pdLeft?: string;
}) {
  const usageId = overrides?.usageId ?? 'progressive-premium';
  const odAdd = overrides?.odAdd ?? '+1.50';
  const pdMode = overrides?.pdMode ?? 'dual';

  return {
    configKey: `${usageId}|manual|clear|1.61-high|ar-hydrophobic`,
    usageId,
    usageLabel:
      usageId === 'progressive-premium' ? 'Premium Progressive' : 'Single Vision',
    lensTypeId: 'clear' as const,
    lensTypeLabel: 'Clear',
    isPolarized: false,
    lensIndexId: '1.61-high' as const,
    lensIndexLabel: '1.61 High-Index Thin',
    coatingId: 'ar-hydrophobic' as const,
    coatingLabel: 'Water-Repellent Anti-Reflective',
    extraAddOns: ['premium-care-kit' as const],
    prescriptionSummary: 'OD -1.25 (-0.50 x 90) ADD +1.50 / OS -1.50 ADD +1.50',
    prescriptionData: {
      method: 'manual' as const,
      od: { sph: '-1.25', cyl: '-0.50', axis: '90', add: odAdd },
      os: { sph: '-1.50', cyl: '0.00', axis: '', add: '+1.50' },
      pdMode,
      pdSingle: '63',
      pdRight: overrides?.pdRight ?? '31.50',
      pdLeft: overrides?.pdLeft ?? '32.00',
    },
    enhancementsSummary: ['Deluxe Case, Anti-Fog Spray & Travel Cloth'],
    breakdown: [
      { label: 'Marseille Round Frame (Classic Tortoise)', price: 25.95 },
      { label: 'Usage: Premium Progressive', price: 89 },
    ],
  };
}

describe('Model hot-reload safety & index definitions', () => {
  it('reuses existing Mongoose models without throwing OverwriteModelError', () => {
    const reused = getOrCreateModel('User', userSchema);
    assert.equal(reused, UserModel);
  });

  it('defines expected unique and query indexes across all six models', () => {
    const hasIndex = (
      indexes: Array<[Record<string, unknown>, Record<string, unknown>]>,
      keys: Record<string, unknown>,
      unique?: boolean
    ) =>
      indexes.some(([idxKeys, opts]) => {
        const keysMatch = JSON.stringify(idxKeys) === JSON.stringify(keys);
        if (!keysMatch) return false;
        return unique === undefined ? true : Boolean(opts?.unique) === unique;
      });

    assert.equal(hasIndex(UserModel.schema.indexes(), { email: 1 }, true), true);
    assert.equal(hasIndex(ProductModel.schema.indexes(), { slug: 1 }, true), true);
    assert.equal(hasIndex(ProductModel.schema.indexes(), { sku: 1 }, true), true);
    assert.equal(hasIndex(CartModel.schema.indexes(), { userId: 1 }, true), true);
    assert.equal(hasIndex(CartModel.schema.indexes(), { guestSessionId: 1 }, true), true);
    assert.equal(hasIndex(OrderModel.schema.indexes(), { orderNumber: 1 }, true), true);
    assert.equal(
      hasIndex(ReviewModel.schema.indexes(), { productId: 1, userId: 1 }, true),
      true
    );
    assert.equal(
      hasIndex(ReviewModel.schema.indexes(), { seedKey: 1 }, true),
      true
    );
    const seedKeyIdx = ReviewModel.schema
      .indexes()
      .find(([keys]) => 'seedKey' in keys);
    assert.ok(seedKeyIdx);
    assert.deepEqual(seedKeyIdx[1].partialFilterExpression, {
      seedKey: { $type: 'string' },
    });
    assert.equal(hasIndex(PromotionModel.schema.indexes(), { code: 1 }, true), true);
  });
});

describe('User model validation', () => {
  it('normalizes email, hides passwordHash by default, and validates defaults', async () => {
    const user = new UserModel({
      firstName: 'Jordan',
      lastName: 'Taylor',
      email: '  JORDAN.Taylor@Example.COM ',
      passwordHash: '$2b$12$examplehashedpasswordvalue1234567890',
      phone: '415-555-0194',
      addresses: [
        {
          label: 'Home',
          recipientName: 'Jordan Taylor',
          country: 'United States',
          street: '742 Evergreen Terrace',
          city: 'San Francisco',
          state: 'CA',
          zipCode: '94107',
          isDefault: true,
        },
      ],
    });

    await user.validate();
    assert.equal(user.email, 'jordan.taylor@example.com');
    assert.equal(user.role, 'customer');
    assert.equal(user.status, 'active');
    assert.equal(UserModel.schema.path('passwordHash').options.select, false);
  });

  it('rejects invalid role, missing passwordHash, and multiple default addresses', async () => {
    const badRole = new UserModel({
      firstName: 'A',
      lastName: 'B',
      email: 'a@example.com',
      passwordHash: '$2b$12$examplehashedpasswordvalue',
      role: 'superadmin',
    });
    await assert.rejects(() => badRole.validate());

    const noPassword = new UserModel({
      firstName: 'A',
      lastName: 'B',
      email: 'a@example.com',
    });
    await assert.rejects(() => noPassword.validate());

    const multiDefault = new UserModel({
      firstName: 'A',
      lastName: 'B',
      email: 'a@example.com',
      passwordHash: '$2b$12$examplehashedpasswordvalue',
      addresses: [
        {
          label: 'Home',
          recipientName: 'A B',
          country: 'US',
          street: '1 Main',
          city: 'NY',
          state: 'NY',
          zipCode: '10001',
          isDefault: true,
        },
        {
          label: 'Work',
          recipientName: 'A B',
          country: 'US',
          street: '2 Main',
          city: 'NY',
          state: 'NY',
          zipCode: '10002',
          isDefault: true,
        },
      ],
    });
    await assert.rejects(() => multiDefault.validate(), /default/);
  });
});

describe('Product model validation', () => {
  it('validates real Lumen product data with product-level stock and swatches', async () => {
    const product = new ProductModel(buildValidProductPayload());
    await product.validate();
    assert.equal(product.slug, 'marseille-round');
    assert.equal(product.stock, 25);
    assert.equal(product.swatches.length, 3);
  });

  it('rejects invalid shape, unsafe imageUrl, negative stock, and originalPrice <= price', async () => {
    const badShape = new ProductModel({
      ...buildValidProductPayload(),
      shape: 'hexagon',
    });
    await assert.rejects(() => badShape.validate());

    const unsafeImage = new ProductModel({
      ...buildValidProductPayload(),
      imageUrl: 'javascript:alert(1)',
    });
    await assert.rejects(() => unsafeImage.validate());

    const badOriginalPrice = new ProductModel({
      ...buildValidProductPayload(),
      price: 30,
      originalPrice: 25,
    });
    await assert.rejects(() => badOriginalPrice.validate(), /originalPrice/);

    const negativeStock = new ProductModel({
      ...buildValidProductPayload(),
      stock: -1,
    });
    await assert.rejects(() => negativeStock.validate());
  });
});

describe('Cart ownership, guest expiration & prescription validation', () => {
  it('enforces exclusive XOR ownership between userId and guestSessionId', async () => {
    const bothOwners = new CartModel({
      userId: new Types.ObjectId(),
      guestSessionId: 'guest-abc-123',
      items: [],
    });
    await assert.rejects(() => bothOwners.validate(), /cannot belong to both/);

    const noOwner = new CartModel({
      items: [],
    });
    await assert.rejects(() => noOwner.validate(), /must belong to either/);
  });

  it('sets expiresAt on guest carts while clearing expiresAt and excluding user carts from TTL index', async () => {
    const guestCart = new CartModel({
      guestSessionId: 'guest-session-1',
      items: [
        {
          productId: new Types.ObjectId(),
          swatchId: 'c1',
          quantity: 1,
          entrySource: 'customizer',
          lensOption: 'Premium Progressive · Clear',
          configKey: 'progressive-premium|manual|clear',
          unitPrice: 114.95,
          customization: buildValidCustomization(),
        },
      ],
    });
    await guestCart.validate();
    assert.ok(guestCart.expiresAt instanceof Date);
    assert.ok(guestCart.expiresAt.getTime() > Date.now());

    const userCart = new CartModel({
      userId: new Types.ObjectId(),
      expiresAt: new Date(Date.now() + 60_000),
      items: [],
    });
    await userCart.validate();
    assert.equal(userCart.expiresAt, undefined);

    const ttlIndex = CartModel.schema
      .indexes()
      .find(([keys]) => 'expiresAt' in keys);
    assert.ok(ttlIndex);
    assert.equal(ttlIndex[1].expireAfterSeconds, 0);
    assert.deepEqual(ttlIndex[1].partialFilterExpression, {
      guestSessionId: { $type: 'string' },
      expiresAt: { $type: 'date' },
    });
  });

  it('validates prescription data inside customized cart items using lensConfig rules', async () => {
    const invalidAddCart = new CartModel({
      userId: new Types.ObjectId(),
      items: [
        {
          productId: new Types.ObjectId(),
          swatchId: 'c1',
          quantity: 1,
          entrySource: 'customizer',
          lensOption: 'Premium Progressive · Clear',
          configKey: 'progressive-premium|invalid',
          customization: buildValidCustomization({
            usageId: 'progressive-premium',
            odAdd: 'None',
          }),
        },
      ],
    });
    await assert.rejects(() => invalidAddCart.validate(), /ADD power is required/);

    const invalidDualPdCart = new CartModel({
      userId: new Types.ObjectId(),
      items: [
        {
          productId: new Types.ObjectId(),
          swatchId: 'c1',
          quantity: 1,
          entrySource: 'customizer',
          lensOption: 'Single Vision · Clear',
          configKey: 'single-vision|bad-pd',
          customization: buildValidCustomization({
            usageId: 'single-vision',
            pdMode: 'dual',
            pdRight: '22.00',
            pdLeft: '31.50',
          }),
        },
      ],
    });
    await assert.rejects(() => invalidDualPdCart.validate(), /Pupillary Distance/);
  });
});

describe('Order snapshot & security validation', () => {
  it('stores complete immutable order, shipping/billing, pricing, and prescription snapshots without card PAN/CVV', async () => {
    const prod = buildValidProductPayload();
    const productObjectId = new Types.ObjectId();

    const order = new OrderModel({
      orderNumber: 'zn-847210',
      userId: new Types.ObjectId(),
      contact: {
        email: 'JORDAN@EXAMPLE.COM',
        firstName: 'Jordan',
        lastName: 'Taylor',
        phone: '415-555-0194',
      },
      shippingAddress: {
        label: 'Home',
        recipientName: 'Jordan Taylor',
        country: 'United States',
        street: '742 Evergreen Terrace',
        apartment: 'Apt 4B',
        city: 'San Francisco',
        state: 'CA',
        zipCode: '94107',
      },
      billingAddress: {
        sameAsShipping: true,
      },
      shippingMethod: {
        id: 'standard',
        label: 'Standard Shipping',
        eta: '5–7 business days',
        price: 0,
      },
      paymentSummary: {
        method: 'card',
        status: 'paid',
        label: 'Visa ending in 4242',
        cardBrand: 'Visa',
        cardLast4: '4242',
      },
      status: 'Confirmed',
      pricing: {
        subtotal: 114.95,
        promoCode: 'ff20',
        discountAmount: 22.99,
        shippingCost: 0,
        total: 91.96,
      },
      items: [
        {
          productId: productObjectId,
          productSnapshot: {
            productId: productObjectId.toString(),
            slug: prod.slug,
            sku: prod.sku,
            name: prod.name,
            brandLine: prod.brandLine,
            basePrice: prod.price,
            shape: prod.shape,
            lensType: prod.lensType,
            specifications: prod.specifications,
          },
          swatchSnapshot: prod.swatches[0],
          quantity: 1,
          unitPrice: 114.95,
          lineTotal: 114.95,
          entrySource: 'customizer',
          lensOption: 'Premium Progressive · Clear',
          customization: buildValidCustomization(),
        },
      ],
    });

    await order.validate();
    assert.equal(order.orderNumber, 'ZN-847210');
    assert.equal(order.pricing.promoCode, 'FF20');
    assert.equal(
      order.items[0].customization?.prescriptionData?.od.add,
      '+1.50'
    );
    assert.equal(
      order.items[0].customization?.prescriptionData?.pdRight,
      '31.50'
    );
    assert.equal(OrderModel.schema.path('paymentSummary.cardNumber'), undefined);
    assert.equal(OrderModel.schema.path('paymentSummary.cvv'), undefined);
  });

  it('requires billing address details when sameAsShipping is false and rejects invalid cardLast4', async () => {
    const order = new OrderModel({
      orderNumber: 'ZN-100001',
      userId: null,
      contact: {
        email: 'guest@example.com',
        firstName: 'Guest',
        lastName: 'Buyer',
        phone: '555-0100',
      },
      shippingAddress: {
        country: 'United States',
        street: '100 Main St',
        city: 'Austin',
        state: 'TX',
        zipCode: '78701',
      },
      billingAddress: {
        sameAsShipping: false,
      },
      shippingMethod: {
        id: 'express',
        label: 'Express Shipping',
        eta: '2–3 business days',
        price: 19,
      },
      paymentSummary: {
        method: 'card',
        status: 'paid',
        label: 'Visa',
        cardLast4: '42',
      },
      pricing: {
        subtotal: 25.95,
        promoCode: null,
        discountAmount: 0,
        shippingCost: 19,
        total: 44.95,
      },
      items: [],
    });

    await assert.rejects(() => order.validate());
  });
});

describe('Review & Promotion model validation', () => {
  it('prevents spoofed verifiedPurchase on authenticated reviews without verifiedOrderId', async () => {
    const spoofed = new ReviewModel({
      productId: new Types.ObjectId(),
      userId: new Types.ObjectId(),
      author: 'Alex D.',
      rating: 5,
      title: 'Great fit',
      comment: 'Very lightweight frame.',
      verifiedPurchase: true,
      fit: 'True to Size',
      quality: 'High',
    });
    await assert.rejects(() => spoofed.validate(), /verifiedOrderId/);

    const validVerified = new ReviewModel({
      productId: new Types.ObjectId(),
      userId: new Types.ObjectId(),
      verifiedOrderId: new Types.ObjectId(),
      author: 'Alex D.',
      rating: 5,
      title: 'Great fit',
      comment: 'Very lightweight frame.',
      verifiedPurchase: true,
      fit: 'True to Size',
      quality: 'High',
    });
    await validVerified.validate();
    assert.equal(validVerified.verifiedPurchase, true);
    assert.equal(validVerified.seedKey, undefined);
  });

  it('normalizes Promotion code and enforces discount bounds, dates, and maxRedemptions', async () => {
    const promo = new PromotionModel({
      code: '  ff20 ',
      discountType: 'percentage',
      discountValue: 20,
      minSubtotal: 0,
      firstOrderOnly: false,
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-31T23:59:59Z'),
      isActive: true,
      maxRedemptions: 1000,
      usageCount: 5,
    });
    await promo.validate();
    assert.equal(promo.code, 'FF20');

    const overHundredPct = new PromotionModel({
      code: 'BAD150',
      discountType: 'percentage',
      discountValue: 150,
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-31T23:59:59Z'),
    });
    await assert.rejects(() => overHundredPct.validate(), /cannot exceed 100/);

    const badDateRange = new PromotionModel({
      code: 'BADDATE',
      discountType: 'fixed',
      discountValue: 10,
      startsAt: new Date('2026-12-31T00:00:00Z'),
      endsAt: new Date('2026-12-01T00:00:00Z'),
    });
    await assert.rejects(() => badDateRange.validate(), /endsAt/);

    const overRedeemed = new PromotionModel({
      code: 'LIMIT10',
      discountType: 'fixed',
      discountValue: 10,
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-31T00:00:00Z'),
      maxRedemptions: 10,
      usageCount: 11,
    });
    await assert.rejects(() => overRedeemed.validate(), /maxRedemptions/);
  });
});
