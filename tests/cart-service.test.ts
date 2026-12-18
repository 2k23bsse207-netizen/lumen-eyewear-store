import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  addCartItemSchema,
  checkoutDraftSchema,
  computeCartAddMutation,
  computeCartUpdateQtyMutation,
  mergeCartLines,
  toCheckoutDraftDto,
  toStoredCheckoutDraft,
  toStoredCustomization,
  updateCartQtySchema,
} from '@/lib/api/cartService';
import { ApiError } from '@/lib/api/response';
import {
  applyAddToCartState,
  applyUpdateCartQtyState,
} from '@/lib/cartStock';
import {
  CART_WISHLIST_MIGRATION_V3_FLAG,
  MAX_CART_LINE_QTY,
  serializeCartItemToAddInput,
} from '@/lib/cartShared';
import {
  GUEST_SCOPE_KEY,
  SCOPED_STORAGE_KEYS,
  writeScopedCart,
  writeScopedCheckoutDraft,
  writeScopedFavorites,
  writeScopedPromoCode,
} from '@/lib/customerIsolation';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import { CartModel } from '@/models/Cart';
import type { ICartItem } from '@/models/Cart';
import type { EyewearProduct, LensCustomizationSummary } from '@/types/eyewear';

const baseProductA: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  id: 'prod-1124125',
  stock: 5,
  status: 'active',
};

const baseProductB: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[1],
  id: 'prod-2026002',
  stock: 12,
  status: 'active',
};

const customSample: LensCustomizationSummary = {
  configKey: 'single-vision|manual|-1.25|clear|1.57-standard|standard-uv',
  usageId: 'single-vision',
  usageLabel: 'Single Vision',
  prescriptionSummary: 'OD -1.25 / OS -1.00 · PD 63',
  prescriptionData: {
    method: 'manual',
    od: { sph: '-1.25', cyl: '-0.25', axis: '90', add: 'None' },
    os: { sph: '-1.00', cyl: '0.00', axis: '', add: 'None' },
    pdMode: 'single',
    pdSingle: '63',
    pdRight: '31.50',
    pdLeft: '31.50',
  },
  lensTypeId: 'clear',
  lensTypeLabel: 'Clear Lenses',
  lensIndexId: '1.57-standard',
  lensIndexLabel: '1.57 Standard Mid-Index',
  coatingId: 'standard-uv',
  coatingLabel: 'Standard Anti-Scratch UV',
  enhancementsSummary: ['Premium Care Kit'],
  extraAddOnIds: ['premium-care-kit'],
  breakdown: [
    { label: 'Frame', price: baseProductA.price },
    { label: 'Premium Care Kit', price: 9.95 },
  ],
};

describe('Phase 6 Cart Service: parity with applyAddToCartState & applyUpdateCartQtyState', () => {
  it('merges matching product + swatch + configKey lines and splits distinct customizations', () => {
    const objIdA = new Types.ObjectId();
    const swatch0 = baseProductA.swatches[0];
    const swatch1 = baseProductA.swatches[1] ?? baseProductA.swatches[0];

    let clientCart = applyAddToCartState([], {
      product: baseProductA,
      swatch: swatch0,
      quantity: 1,
      lensOption: 'Standard Clear (Included)',
      catalogProducts: [baseProductA],
    }).items;

    let serverLines = computeCartAddMutation({
      existingLines: [],
      input: serializeCartItemToAddInput({
        product: baseProductA,
        swatch: swatch0,
        quantity: 1,
        lensOption: 'Standard Clear (Included)',
      }),
      product: baseProductA,
      productObjectId: objIdA,
    });

    assert.equal(serverLines.length, clientCart.length);
    assert.equal(serverLines[0].quantity, clientCart[0].quantity);
    assert.equal(serverLines[0].unitPrice, baseProductA.price);

    // Add same frame + swatch + direct lens again -> merges quantities to 3
    clientCart = applyAddToCartState(clientCart, {
      product: baseProductA,
      swatch: swatch0,
      quantity: 2,
      lensOption: 'Standard Clear (Included)',
      catalogProducts: [baseProductA],
    }).items;

    serverLines = computeCartAddMutation({
      existingLines: serverLines,
      input: serializeCartItemToAddInput({
        product: baseProductA,
        swatch: swatch0,
        quantity: 2,
        lensOption: 'Standard Clear (Included)',
      }),
      product: baseProductA,
      productObjectId: objIdA,
    });

    assert.equal(serverLines.length, 1);
    assert.equal(serverLines[0].quantity, clientCart[0].quantity);
    assert.equal(serverLines[0].quantity, 3);

    // Add customized Rx configuration on different/same swatch -> creates second distinct line & computes add-on price
    const customInput = serializeCartItemToAddInput({
      product: baseProductA,
      swatch: swatch1,
      quantity: 1,
      lensOption: 'Single Vision · Clear Lenses',
      customization: customSample,
    });

    clientCart = applyAddToCartState(clientCart, {
      product: baseProductA,
      swatch: swatch1,
      quantity: 1,
      lensOption: 'Single Vision · Clear Lenses',
      customization: customSample,
      catalogProducts: [baseProductA],
    }).items;

    serverLines = computeCartAddMutation({
      existingLines: serverLines,
      input: customInput,
      product: baseProductA,
      productObjectId: objIdA,
    });

    assert.equal(serverLines.length, 2);
    assert.equal(clientCart.length, 2);
    assert.equal(serverLines[1].customization?.prescriptionData?.pdSingle, '63');
    assert.equal(
      serverLines[1].unitPrice,
      Math.round((baseProductA.price + 6.95) * 100) / 100
    );
  });

  it('rejects out-of-stock, inactive, over-stock cumulative additions, and qty > 10 with matching messages', () => {
    const objIdA = new Types.ObjectId();
    const objIdB = new Types.ObjectId();
    const swatch0 = baseProductA.swatches[0];

    const inactiveProduct: EyewearProduct = {
      ...baseProductA,
      status: 'inactive',
      stock: 15,
    };
    assert.throws(
      () =>
        computeCartAddMutation({
          existingLines: [],
          input: serializeCartItemToAddInput({
            product: inactiveProduct,
            swatch: swatch0,
            quantity: 1,
          }),
          product: inactiveProduct,
          productObjectId: objIdA,
        }),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 400 &&
        err.message === `${inactiveProduct.name} is currently out of stock.`
    );

    const lowStockProduct: EyewearProduct = { ...baseProductA, stock: 2 };
    const line1 = computeCartAddMutation({
      existingLines: [],
      input: serializeCartItemToAddInput({
        product: lowStockProduct,
        swatch: swatch0,
        quantity: 2,
      }),
      product: lowStockProduct,
      productObjectId: objIdA,
    });

    const clientFail = applyAddToCartState(
      [
        {
          product: lowStockProduct,
          swatch: swatch0,
          quantity: 2,
          lensOption: 'Standard Clear (Included)',
        },
      ],
      {
        product: lowStockProduct,
        swatch: lowStockProduct.swatches[1] ?? swatch0,
        quantity: 1,
        catalogProducts: [lowStockProduct],
      }
    );

    assert.throws(
      () =>
        computeCartAddMutation({
          existingLines: line1,
          input: serializeCartItemToAddInput({
            product: lowStockProduct,
            swatch: lowStockProduct.swatches[1] ?? swatch0,
            quantity: 1,
          }),
          product: lowStockProduct,
          productObjectId: objIdA,
        }),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 400 &&
        err.message === clientFail.errorMessage
    );

    // Per-configuration max 10 enforcement on product with plenty of stock
    const nineLines = computeCartAddMutation({
      existingLines: [],
      input: serializeCartItemToAddInput({
        product: baseProductB,
        swatch: baseProductB.swatches[0],
        quantity: 9,
      }),
      product: baseProductB,
      productObjectId: objIdB,
    });

    assert.throws(
      () =>
        computeCartAddMutation({
          existingLines: nineLines,
          input: serializeCartItemToAddInput({
            product: baseProductB,
            swatch: baseProductB.swatches[0],
            quantity: 2,
          }),
          product: baseProductB,
          productObjectId: objIdB,
        }),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 400 &&
        err.message.includes(`exceed ${MAX_CART_LINE_QTY}`)
    );
  });

  it('matches applyUpdateCartQtyState for delta increment, stock cap rejection, and zero removal', () => {
    const objIdA = new Types.ObjectId();
    const limitedProduct: EyewearProduct = { ...baseProductA, stock: 2 };
    const productMap = new Map([[String(objIdA), limitedProduct]]);

    const lines = computeCartAddMutation({
      existingLines: [],
      input: serializeCartItemToAddInput({
        product: limitedProduct,
        swatch: limitedProduct.swatches[0],
        quantity: 1,
      }),
      product: limitedProduct,
      productObjectId: objIdA,
    });
    const lineId = String(lines[0]._id);

    const incremented = computeCartUpdateQtyMutation({
      existingLines: lines,
      lineId,
      input: { delta: 1 },
      productsByObjectId: productMap,
    });
    assert.equal(incremented[0].quantity, 2);

    const clientReject = applyUpdateCartQtyState(
      [
        {
          product: limitedProduct,
          swatch: limitedProduct.swatches[0],
          quantity: 2,
          lensOption: 'Standard Clear (Included)',
        },
      ],
      {
        productId: limitedProduct.id,
        swatchId: limitedProduct.swatches[0].id,
        configKeyOrLensOption: 'Standard Clear (Included)',
        delta: 1,
        catalogProducts: [limitedProduct],
      }
    );

    assert.throws(
      () =>
        computeCartUpdateQtyMutation({
          existingLines: incremented,
          lineId,
          input: { delta: 1 },
          productsByObjectId: productMap,
        }),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 400 &&
        err.message === clientReject.errorMessage
    );

    const decrementedToZero = computeCartUpdateQtyMutation({
      existingLines: incremented,
      lineId,
      input: { quantity: 0 },
      productsByObjectId: productMap,
    });
    assert.equal(decrementedToZero.length, 0);
  });
});

describe('Phase 6 Guest-to-User Merge, Cart XOR TTL, & Validation', () => {
  it('merges guest cart lines into user cart without duplicates, preserving customization and respecting stock', () => {
    const objIdA = new Types.ObjectId();
    const objIdB = new Types.ObjectId();
    const productA: EyewearProduct = { ...baseProductA, stock: 3 };
    const productB: EyewearProduct = { ...baseProductB, stock: 12 };
    const inactiveProduct: EyewearProduct = {
      ...baseProductB,
      id: 'prod-inactive',
      status: 'inactive',
      stock: 10,
    };
    const objIdInactive = new Types.ObjectId();

    const productMap = new Map<string, EyewearProduct>([
      [String(objIdA), productA],
      [String(objIdB), productB],
      [String(objIdInactive), inactiveProduct],
    ]);

    const userLines: ICartItem[] = [
      {
        _id: new Types.ObjectId(),
        productId: objIdA,
        swatchId: productA.swatches[0].id,
        quantity: 2,
        entrySource: 'direct',
        lensOption: 'Standard Clear (Included)',
        configKey: 'Standard Clear (Included)',
        unitPrice: productA.price,
      },
    ];

    const guestLines: ICartItem[] = [
      {
        _id: new Types.ObjectId(),
        productId: objIdA,
        swatchId: productA.swatches[0].id,
        quantity: 2, // Cumulative with user line (2) exceeds stock (3) -> clamps +1 cleanly
        entrySource: 'direct',
        lensOption: 'Standard Clear (Included)',
        configKey: 'Standard Clear (Included)',
      },
      {
        _id: new Types.ObjectId(),
        productId: objIdB,
        swatchId: productB.swatches[0].id,
        quantity: 1,
        entrySource: 'customizer',
        lensOption: 'Single Vision · Clear Lenses',
        configKey: customSample.configKey,
        customization: toStoredCustomization(
          serializeCartItemToAddInput({
            product: productB,
            swatch: productB.swatches[0],
            lensOption: 'Single Vision · Clear Lenses',
            customization: customSample,
          }).customization!
        ),
      },
      {
        _id: new Types.ObjectId(),
        productId: objIdInactive,
        swatchId: productB.swatches[0].id,
        quantity: 1,
        entrySource: 'direct',
        lensOption: 'Standard Clear (Included)',
        configKey: 'Standard Clear (Included)',
      },
    ];

    const merged = mergeCartLines({
      targetLines: userLines,
      sourceLines: guestLines,
      productsByObjectId: productMap,
    });

    assert.equal(merged.length, 2);
    assert.equal(merged[0].quantity, 3); // Merged & clamped to stock
    assert.equal(merged[0].unitPrice, productA.price);
    assert.equal(merged[1].customization?.configKey, customSample.configKey);
    assert.equal(merged[1].customization?.prescriptionData?.pdSingle, '63');
    assert.equal(
      merged[1].unitPrice,
      Math.round((productB.price + 6.95) * 100) / 100
    );
  });

  it('enforces guest TTL only on guest carts and never on authenticated user carts', async () => {
    const guestCart = new CartModel({
      guestSessionId: 'guest-ttl-test',
      items: [],
    });
    await guestCart.validate();
    assert.ok(guestCart.expiresAt instanceof Date);
    assert.ok(guestCart.expiresAt!.getTime() > Date.now());

    const userCart = new CartModel({
      userId: new Types.ObjectId(),
      expiresAt: new Date(Date.now() + 60_000),
      items: [],
    });
    await userCart.validate();
    assert.equal(userCart.expiresAt, undefined);
    assert.equal(userCart.guestSessionId, undefined);
  });

  it('rejects spoofed unitPrice, card PAN/CVV, invalid prescriptions, and invalid qty updates in Zod schemas', () => {
    const spoofPrice = addCartItemSchema.safeParse({
      productId: 'prod-1124125',
      swatchId: 'black',
      quantity: 1,
      entrySource: 'direct',
      lensOption: 'Standard Clear (Included)',
      unitPrice: 0.01,
    });
    assert.equal(spoofPrice.success, false);

    const missingCustomizer = addCartItemSchema.safeParse({
      productId: 'prod-1124125',
      swatchId: 'black',
      quantity: 1,
      entrySource: 'customizer',
      lensOption: 'Custom',
    });
    assert.equal(missingCustomizer.success, false);

    const bothDeltaAndQty = updateCartQtySchema.safeParse({ delta: 1, quantity: 2 });
    assert.equal(bothDeltaAndQty.success, false);

    const zeroDelta = updateCartQtySchema.safeParse({ delta: 0 });
    assert.equal(zeroDelta.success, false);

    const cardLeakInDraft = checkoutDraftSchema.safeParse({
      contact: { email: 'a@example.com', firstName: 'A', lastName: 'B', phone: '5551111' },
      address: {
        country: 'United States',
        street: '1 Main St',
        apartment: '',
        city: 'NYC',
        state: 'NY',
        zipCode: '10001',
      },
      shippingMethodId: 'standard',
      cardNumber: '4242424242424242',
    });
    assert.equal(cardLeakInDraft.success, false);

    const validDraft = checkoutDraftSchema.parse({
      contact: { email: 'A@Example.com', firstName: 'Alice', lastName: 'Smith', phone: '5550199' },
      address: {
        country: 'United States',
        street: '10 Market St',
        apartment: 'Apt 2',
        city: 'San Francisco',
        state: 'CA',
        zipCode: '94105',
      },
      shippingMethodId: 'express',
    });
    const stored = toStoredCheckoutDraft(validDraft);
    const roundTripped = toCheckoutDraftDto(stored);
    assert.deepEqual(roundTripped, {
      contact: { email: 'a@example.com', firstName: 'Alice', lastName: 'Smith', phone: '5550199' },
      address: {
        country: 'United States',
        street: '10 Market St',
        apartment: 'Apt 2',
        city: 'San Francisco',
        state: 'CA',
        zipCode: '94105',
      },
      shippingMethodId: 'express',
    });
  });

  it('D6 migration imports legacy v2 guest cart and wishlist once while discarding user-scoped storage', async () => {
    const storeMap = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => (storeMap.has(k) ? storeMap.get(k)! : null),
        setItem: (k: string, v: string) => {
          storeMap.set(k, v);
        },
        removeItem: (k: string) => {
          storeMap.delete(k);
        },
      },
    };

    try {
      storeMap.set(SCOPED_STORAGE_KEYS.MIGRATION_FLAG, '1');
      writeScopedCart(
        (globalThis as { window: { localStorage: Storage } }).window.localStorage,
        GUEST_SCOPE_KEY,
        [
          {
            product: baseProductA,
            swatch: baseProductA.swatches[0],
            quantity: 1,
            lensOption: 'Standard Clear (Included)',
          },
        ]
      );
      writeScopedPromoCode(
        (globalThis as { window: { localStorage: Storage } }).window.localStorage,
        GUEST_SCOPE_KEY,
        'FF20'
      );
      writeScopedFavorites(
        (globalThis as { window: { localStorage: Storage } }).window.localStorage,
        GUEST_SCOPE_KEY,
        ['prod-1124125', 'prod-2026002']
      );
      // User-scoped stale data must NOT be imported
      writeScopedCart(
        (globalThis as { window: { localStorage: Storage } }).window.localStorage,
        'user:old-demo-user',
        [
          {
            product: baseProductB,
            swatch: baseProductB.swatches[0],
            quantity: 2,
            lensOption: 'Standard Clear (Included)',
          },
        ]
      );
      writeScopedCheckoutDraft(
        (globalThis as { window: { localStorage: Storage } }).window.localStorage,
        GUEST_SCOPE_KEY,
        {
          contact: { email: 'secret@example.com', firstName: 'S', lastName: 'T', phone: '1234567' },
          address: {
            country: 'United States',
            street: '99 Secret Ln',
            apartment: '',
            city: 'LA',
            state: 'CA',
            zipCode: '90001',
          },
          shippingMethodId: 'standard',
        }
      );

      const { extractLegacyGuestImportOnce } = await import('@/lib/storage');
      const firstRun = extractLegacyGuestImportOnce(['prod-1124125']);
      assert.equal(firstRun.guestCartItems.length, 1);
      assert.equal(firstRun.guestCartItems[0].product.id, 'prod-1124125');
      assert.equal(firstRun.guestPromoCode, 'FF20');
      assert.deepEqual(firstRun.guestFavoriteIds, ['prod-1124125', 'prod-2026002']);

      assert.equal(storeMap.get(CART_WISHLIST_MIGRATION_V3_FLAG), '1');
      assert.equal(storeMap.has(SCOPED_STORAGE_KEYS.CART_BY_SCOPE), false);
      assert.equal(storeMap.has(SCOPED_STORAGE_KEYS.FAVORITES_BY_SCOPE), false);
      assert.equal(storeMap.has(SCOPED_STORAGE_KEYS.PROMO_CODE_BY_SCOPE), false);
      assert.equal(storeMap.has(SCOPED_STORAGE_KEYS.CHECKOUT_DRAFT_BY_SCOPE), false);

      const secondRun = extractLegacyGuestImportOnce(['prod-1124125']);
      assert.equal(secondRun.guestCartItems.length, 0);
      assert.equal(secondRun.guestFavoriteIds, null);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window: unknown }).window = prevWindow;
      }
    }
  });
});
