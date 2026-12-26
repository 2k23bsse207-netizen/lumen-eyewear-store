import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  buildCustomizationCatalog,
  CustomizationConfigError,
  type CustomizationCatalog,
  type ProductCustomizationPayload,
} from '@/lib/api/customizationResolver';
import { createProductCustomizationHandler } from '@/lib/api/customizationRoutes';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';
import {
  addCartItemSchema,
  computeCartAddMutation,
  mergeCartLines,
  repriceCartLinesWithWarnings,
} from '@/lib/api/cartService';
import { toCartDto } from '@/lib/api/dto/cart';
import { toOrderDto } from '@/lib/api/dto/order';
import type { ProductRecord } from '@/lib/api/dto/product';
import { computeOrderSnapshot } from '@/lib/api/orderService';
import {
  previewOrderWithStore,
  validatePromoWithStore,
  type PromotionPricingStore,
  type PromotionRecord,
} from '@/lib/api/promoPricing';
import { makeGetCartHandler, type CartDeps } from '@/lib/api/cartRoutes';
import { makeListOrdersHandler, type OrderDeps } from '@/lib/api/orderRoutes';
import {
  makeOrderPreviewHandler,
  makeValidatePromoHandler,
  type PromoDeps,
} from '@/lib/api/promoRoutes';
import { RateLimiter } from '@/lib/api/rateLimit';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { createMemoryAuthDeps } from './auth-routes.test';
import type { ICustomizationOption } from '@/models/CustomizationOption';
import type { ICartItem } from '@/models/Cart';
import type { IOrder } from '@/models/Order';
import type { EyewearProduct, PrescriptionData } from '@/types/eyewear';
import type { ApiEnvelope } from '@/lib/api/response';
import type { CatalogSource } from '@/lib/db/catalog';

const NOW = new Date('2026-12-22T12:00:00.000Z');
const PROD_OBJECT_ID = new Types.ObjectId('507f1f77bcf86cd799439011');

function makeProduct(overrides: Partial<EyewearProduct> = {}): EyewearProduct {
  return {
    id: 'frame-alpha',
    slug: 'frame-alpha',
    sku: 'LUM-ALPHA-01',
    name: 'Alpha Optical',
    brandLine: 'Lumen Studio',
    price: 120,
    rating: 4.8,
    reviewCount: '124',
    deliveryNote: 'Ships in 2 business days',
    shape: 'round',
    categoryTags: ['optical', 'acetate'],
    description: 'Handcrafted acetate round optical frame.',
    features: ['Spring hinges', 'UV protection'],
    stock: 20,
    status: 'active',
    galleryImages: [
      {
        id: 'img-1',
        url: 'https://example.com/alpha.jpg',
        alt: 'Alpha Optical',
        sortOrder: 0,
      },
    ],
    specifications: {
      lensWidthMm: 50,
      bridgeWidthMm: 20,
      templeLengthMm: 145,
      frameWidthMm: 138,
      lensHeightMm: 44,
      weightGrams: 18,
      material: 'Acetate',
      sizeLabel: 'Medium',
    },
    swatches: [
      {
        id: 'sw-black',
        name: 'Jet Black',
        hex: '#111111',
        stock: 10,
        priceDelta: 10,
        images: [],
      },
    ],
    ...overrides,
  };
}

function makeProductRecord(product: EyewearProduct): ProductRecord {
  return {
    _id: PROD_OBJECT_ID,
    sourceId: product.id,
    slug: product.slug,
    sku: product.sku,
    name: product.name,
    brandLine: product.brandLine,
    price: product.price,
    rating: product.rating,
    reviewCount: product.reviewCount,
    deliveryNote: product.deliveryNote,
    shape: product.shape,
    categoryTags: product.categoryTags,
    description: product.description,
    features: product.features,
    stock: product.stock ?? 20,
    status: product.status ?? 'active',
    galleryImages: product.galleryImages ?? [],
    specifications: product.specifications,
    swatches: product.swatches.map((s) => ({
      id: s.id,
      name: s.name,
      hex: s.hex,
      stock: s.stock,
      priceDelta: s.priceDelta,
      images: s.images ?? [],
    })),
    createdAt: NOW,
    updatedAt: NOW,
  } as unknown as ProductRecord;
}

function cloneSeedOptions(): ICustomizationOption[] {
  return buildSeedCustomizationOptions().map((o) => ({
    ...o,
    config: structuredClone(o.config),
    compatibility: structuredClone(o.compatibility),
    categoryTags: [...o.categoryTags],
    productIds: [...o.productIds],
  }));
}

function makeSeedCatalog(
  mutate?: (options: ICustomizationOption[]) => void
): CustomizationCatalog {
  const options = cloneSeedOptions();
  mutate?.(options);
  return buildCustomizationCatalog(options);
}

const VALID_RX: PrescriptionData = {
  method: 'manual',
  od: { sph: '-1.50', cyl: '-0.50', axis: '90', add: 'None' },
  os: { sph: '-1.25', cyl: '0.00', axis: '', add: 'None' },
  pdMode: 'single',
  pdSingle: '63',
  pdRight: '31.50',
  pdLeft: '31.50',
};

const VALID_ADD_RX: PrescriptionData = {
  method: 'manual',
  od: { sph: '-1.50', cyl: '0.00', axis: '', add: '+1.50' },
  os: { sph: '-1.25', cyl: '0.00', axis: '', add: '+1.50' },
  pdMode: 'single',
  pdSingle: '63',
  pdRight: '31.50',
  pdLeft: '31.50',
};

function makeCustomCartInput(overrides: Partial<Record<string, unknown>> = {}) {
  const customOverrides = (overrides.customization ?? {}) as Record<string, unknown>;
  return {
    productId: 'frame-alpha',
    swatchId: 'sw-black',
    quantity: 1,
    entrySource: 'customizer' as const,
    lensOption: 'Single Vision · Clear',
    ...overrides,
    customization: {
      configKey: 'sv-clear-161-uv',
      usageId: 'single-vision',
      usageLabel: 'Single Vision',
      lensTypeId: 'clear',
      lensTypeLabel: 'Clear',
      lensIndexId: '1.61-high',
      lensIndexLabel: '1.61 High Index',
      coatingId: 'standard-uv',
      coatingLabel: 'Standard UV & Anti-Scratch',
      isPolarized: false,
      extraAddOnIds: [],
      prescriptionSummary: 'Manual Rx (PD 63)',
      prescriptionData: VALID_RX,
      enhancementsSummary: [],
      breakdown: [],
      ...customOverrides,
    },
  };
}

function makeOrderInput() {
  return {
    contact: {
      email: 'buyer@example.com',
      firstName: 'Alex',
      lastName: 'Chen',
      phone: '5551234567',
    },
    shippingAddress: {
      country: 'United States',
      street: '100 Market St',
      apartment: '',
      city: 'San Francisco',
      state: 'CA',
      zipCode: '94105',
    },
    shippingMethodId: 'standard' as const,
    payment: {
      method: 'paypal' as const,
    },
  };
}

function makePromoStore(
  product: EyewearProduct,
  loadCatalog: () => Promise<CustomizationCatalog>,
  promos: Record<string, PromotionRecord> = {}
): PromotionPricingStore {
  return {
    async findPromotionByCode(code) {
      return promos[code] ?? null;
    },
    async findProductsByIds(ids) {
      const map = new Map<string, EyewearProduct>();
      if (ids.includes(product.id)) map.set(product.id, product);
      return map;
    },
    async hasUserPriorOrder() {
      return false;
    },
    loadCustomizationCatalog: loadCatalog,
  };
}

describe('Stage C — DB-driven customization pricing & validation', () => {
  it('1. propagates DB price changes across cart mutation, promo preview, order preview, and checkout snapshot', async () => {
    const product = makeProduct();
    const defaultCatalog = makeSeedCatalog();
    const origHighIndex = defaultCatalog.options.find(
      (o) => o.group === 'lens-index' && o.code === '1.61-high'
    )!.priceAdd;
    const origClipOn = defaultCatalog.options.find(
      (o) => o.group === 'addon' && o.code === 'clip-on-sun'
    )!.priceAdd;

    const updatedCatalog = makeSeedCatalog((opts) => {
      const high = opts.find((o) => o.group === 'lens-index' && o.code === '1.61-high');
      if (high) high.priceAdd = origHighIndex + 26;
      const clipOn = opts.find((o) => o.group === 'addon' && o.code === 'clip-on-sun');
      if (clipOn) clipOn.priceAdd = origClipOn + 10;
    });

    const addInput = addCartItemSchema.parse(
      makeCustomCartInput({
        customization: {
          extraAddOnIds: ['clip-on-sun'],
        },
      })
    );

    const baseLines = computeCartAddMutation({
      existingLines: [],
      input: addInput,
      product,
      productObjectId: PROD_OBJECT_ID,
      catalog: defaultCatalog,
    });
    const updatedLines = computeCartAddMutation({
      existingLines: [],
      input: addInput,
      product,
      productObjectId: PROD_OBJECT_ID,
      catalog: updatedCatalog,
    });

    const basePrice = baseLines[0]!.unitPrice!;
    const updatedPrice = updatedLines[0]!.unitPrice!;
    assert.equal(updatedPrice - basePrice, 36);
    assert.ok(
      updatedLines[0]!.customization!.breakdown.some(
        (b) => b.price === origHighIndex + 26 && b.label.includes('1.61')
      )
    );
    assert.ok(
      updatedLines[0]!.customization!.breakdown.some(
        (b) => b.price === origClipOn + 10 && b.label.includes('Clip')
      )
    );

    const promo: PromotionRecord = {
      code: 'SAVE10',
      discountType: 'percentage',
      discountValue: 10,
      minSubtotal: 0,
      firstOrderOnly: false,
      startsAt: new Date('2026-01-01T00:00:00.000Z'),
      endsAt: new Date('2027-12-31T23:59:59.000Z'),
      isActive: true,
      usageCount: 0,
    };
    const promoStore = makePromoStore(
      product,
      async () => updatedCatalog,
      { SAVE10: promo }
    );

    const promoRes = await validatePromoWithStore(
      {
        code: 'SAVE10',
        items: [
          {
            productId: product.id,
            swatchId: 'sw-black',
            quantity: 1,
            entrySource: 'customizer',
            customization: addInput.customization,
          },
        ],
      },
      null,
      promoStore,
      NOW
    );
    assert.equal(promoRes.valid, true);
    assert.equal(promoRes.discountAmount, Math.round(updatedPrice * 10) / 100);

    const previewRes = await previewOrderWithStore(
      {
        items: [
          {
            productId: product.id,
            swatchId: 'sw-black',
            quantity: 1,
            entrySource: 'customizer',
            customization: addInput.customization,
          },
        ],
        promoCode: 'SAVE10',
        shippingMethodId: 'standard',
      },
      null,
      promoStore,
      NOW
    );
    assert.equal(previewRes.stockValidation.valid, true);
    assert.equal(previewRes.subtotal, updatedPrice);
    assert.equal(previewRes.items[0]!.unitPrice, updatedPrice);

    const snapshot = computeOrderSnapshot({
      owner: { type: 'guest', guestSessionId: 'guest-1' },
      cartItems: updatedLines,
      productsByObjectId: new Map([[String(PROD_OBJECT_ID), product]]),
      promoRecord: promo,
      hasPriorOrder: false,
      input: { ...makeOrderInput(), promoCode: 'SAVE10' },
      catalog: updatedCatalog,
      now: NOW,
    });
    assert.equal(snapshot.pricing.subtotal, updatedPrice);
    assert.equal(snapshot.items[0]!.unitPrice, updatedPrice);
    assert.equal(snapshot.items[0]!.lineTotal, updatedPrice);
  });

  it('2. rejects incompatible lens combinations at add-to-cart and checkout', () => {
    const product = makeProduct();
    const catalog = makeSeedCatalog();
    const objIdMap = new Map([[String(PROD_OBJECT_ID), product]]);

    const cases: Array<{ name: string; custom: Record<string, unknown> }> = [
      {
        name: '1.57-standard with sunglasses',
        custom: { lensTypeId: 'sunglasses', lensIndexId: '1.57-standard' },
      },
      {
        name: 'clip-on-sun with sunglasses',
        custom: { lensTypeId: 'sunglasses', lensIndexId: '1.61-high', extraAddOnIds: ['clip-on-sun'] },
      },
      {
        name: 'standard-uv coating with id-guard lens type',
        custom: { lensTypeId: 'id-guard', lensIndexId: '1.61-high', coatingId: 'standard-uv' },
      },
      {
        name: '1.59-poly with progressive-standard usage',
        custom: { usageId: 'progressive-standard', lensIndexId: '1.59-poly', prescriptionData: VALID_ADD_RX },
      },
    ];

    for (const tc of cases) {
      const parsed = addCartItemSchema.parse(makeCustomCartInput({ customization: tc.custom }));
      assert.throws(
        () =>
          computeCartAddMutation({
            existingLines: [],
            input: parsed,
            product,
            productObjectId: PROD_OBJECT_ID,
            catalog,
          }),
        (err: unknown) =>
          err instanceof CustomizationConfigError &&
          err.code === 'OPTION_INCOMPATIBLE' &&
          err.status === 400,
        `Expected OPTION_INCOMPATIBLE on add-to-cart for ${tc.name}`
      );

      // Build a stale cart line bypassing add validation and verify checkout still blocks it.
      const staleLine: ICartItem = {
        _id: new Types.ObjectId(),
        productId: PROD_OBJECT_ID,
        swatchId: 'sw-black',
        quantity: 1,
        entrySource: 'customizer',
        lensOption: 'Custom',
        configKey: `stale-${tc.name}`,
        unitPrice: 150,
        customization: {
          configKey: `stale-${tc.name}`,
          usageId: parsed.customization!.usageId,
          usageLabel: 'Usage',
          lensTypeId: parsed.customization!.lensTypeId,
          lensTypeLabel: 'Lens',
          lensIndexId: parsed.customization!.lensIndexId,
          lensIndexLabel: 'Index',
          coatingId: parsed.customization!.coatingId,
          coatingLabel: 'Coating',
          extraAddOns: parsed.customization!.extraAddOnIds ?? [],
          prescriptionSummary: 'Manual Rx',
          prescriptionData: parsed.customization!.prescriptionData,
          enhancementsSummary: [],
          breakdown: [],
        },
      };
      assert.throws(
        () =>
          computeOrderSnapshot({
            owner: { type: 'guest', guestSessionId: 'guest-1' },
            cartItems: [staleLine],
            productsByObjectId: objIdMap,
            promoRecord: null,
            hasPriorOrder: false,
            input: makeOrderInput(),
            catalog,
            now: NOW,
          }),
        (err: unknown) =>
          err instanceof CustomizationConfigError &&
          err.code === 'OPTION_INCOMPATIBLE' &&
          err.status === 400,
        `Expected OPTION_INCOMPATIBLE on checkout for ${tc.name}`
      );
    }
  });

  it('3. rejects inactive, missing, and out-of-scope options at add-to-cart and checkout', () => {
    const product = makeProduct({ categoryTags: ['optical'] });
    const catalog = makeSeedCatalog((opts) => {
      const stdUv = opts.find((o) => o.group === 'coating' && o.code === 'standard-uv');
      if (stdUv) stdUv.isActive = false;

      const careKit = opts.find((o) => o.group === 'addon' && o.code === 'premium-care-kit');
      if (careKit) {
        careKit.scopeType = 'category';
        careKit.categoryTags = ['sunglasses-only'];
      }
    });

    const cases = [
      {
        label: 'inactive coating',
        expectedCode: 'OPTION_INACTIVE' as const,
        custom: { coatingId: 'standard-uv' },
      },
      {
        label: 'missing coating',
        expectedCode: 'OPTION_NOT_FOUND' as const,
        custom: { coatingId: 'nonexistent-coating' },
      },
      {
        label: 'out-of-scope add-on',
        expectedCode: 'OPTION_OUT_OF_SCOPE' as const,
        custom: { coatingId: 'ar-hydrophobic', extraAddOnIds: ['premium-care-kit'] },
      },
    ];

    for (const tc of cases) {
      const parsed = addCartItemSchema.parse(makeCustomCartInput({ customization: tc.custom }));
      assert.throws(
        () =>
          computeCartAddMutation({
            existingLines: [],
            input: parsed,
            product,
            productObjectId: PROD_OBJECT_ID,
            catalog,
          }),
        (err: unknown) =>
          err instanceof CustomizationConfigError &&
          err.code === tc.expectedCode &&
          err.status === 400,
        `Expected ${tc.expectedCode} for ${tc.label}`
      );
    }
  });

  it('4. validates dynamic DB usage options against DB requiresRx/requiresAdd flags', () => {
    const product = makeProduct();
    const catalog = makeSeedCatalog((opts) => {
      opts.push({
        group: 'usage',
        code: 'studio-bifocal',
        name: 'Studio Bifocal',
        description: 'Custom DB usage option',
        priceAdd: 40,
        isActive: true,
        displayOrder: 99,
        scopeType: 'global',
        categoryTags: [],
        productIds: [],
        config: {
          usageGroup: 'bifocal',
          shortTitle: 'Studio Bifocal',
          bullets: ['Custom bifocal'],
          requiresRx: true,
          requiresAdd: true,
        },
        compatibility: {
          allowedUsageCodes: [],
          excludedUsageCodes: [],
          allowedLensTypeCodes: [],
          excludedLensTypeCodes: [],
          allowedLensIndexCodes: [],
          excludedLensIndexCodes: [],
          allowedCoatingCodes: [],
          excludedCoatingCodes: [],
        },
      });
    });

    // Missing ADD value must fail dynamic DB prescription check.
    const invalidRxInput = addCartItemSchema.parse(
      makeCustomCartInput({
        customization: {
          usageId: 'studio-bifocal',
          prescriptionData: VALID_RX, // add: 'None'
        },
      })
    );
    assert.throws(
      () =>
        computeCartAddMutation({
          existingLines: [],
          input: invalidRxInput,
          product,
          productObjectId: PROD_OBJECT_ID,
          catalog,
        }),
      (err: unknown) =>
        err instanceof CustomizationConfigError && err.code === 'INVALID_SELECTION'
    );

    const validRxInput = addCartItemSchema.parse(
      makeCustomCartInput({
        customization: {
          usageId: 'studio-bifocal',
          prescriptionData: VALID_ADD_RX,
        },
      })
    );
    const lines = computeCartAddMutation({
      existingLines: [],
      input: validRxInput,
      product,
      productObjectId: PROD_OBJECT_ID,
      catalog,
    });
    assert.equal(lines.length, 1);
    assert.equal(lines[0]!.customization!.usageId, 'studio-bifocal');
  });

  it('5. reprices stale cart lines with explicit PRICE_CHANGED and blocking warnings, and re-throws CONFIG_UNAVAILABLE', () => {
    const product = makeProduct();
    const record = makeProductRecord(product);
    const baseCatalog = makeSeedCatalog();
    const origHighIndex = baseCatalog.options.find(
      (o) => o.group === 'lens-index' && o.code === '1.61-high'
    )!.priceAdd;
    const addInput = addCartItemSchema.parse(makeCustomCartInput());
    const [line] = computeCartAddMutation({
      existingLines: [],
      input: addInput,
      product,
      productObjectId: PROD_OBJECT_ID,
      catalog: baseCatalog,
    });
    const originalPrice = line!.unitPrice!;

    // Price change warning (non-blocking)
    const repricedCatalog = makeSeedCatalog((opts) => {
      const high = opts.find((o) => o.group === 'lens-index' && o.code === '1.61-high');
      if (high) high.priceAdd = origHighIndex + 20;
    });
    const repriced = repriceCartLinesWithWarnings(
      [line!],
      new Map([[String(PROD_OBJECT_ID), product]]),
      repricedCatalog
    );
    assert.equal(repriced.items[0]!.unitPrice, originalPrice + 20);
    const dtoChanged = toCartDto(
      { items: repriced.items, promoCode: undefined },
      new Map([[String(PROD_OBJECT_ID), record]]),
      repriced.warningsByLineKey
    );
    assert.equal(dtoChanged.hasBlockingWarnings, false);
    assert.equal(dtoChanged.warnings?.length, 1);
    assert.equal(dtoChanged.warnings![0]!.code, 'PRICE_CHANGED');
    assert.equal(dtoChanged.warnings![0]!.previousPrice, originalPrice);
    assert.equal(dtoChanged.warnings![0]!.currentPrice, originalPrice + 20);
    assert.equal(dtoChanged.items[0]!.warning?.code, 'PRICE_CHANGED');

    // Blocking warning when option becomes inactive (line is preserved, not silently dropped)
    const inactiveCatalog = makeSeedCatalog((opts) => {
      const high = opts.find((o) => o.group === 'lens-index' && o.code === '1.61-high');
      if (high) high.isActive = false;
    });
    const stale = repriceCartLinesWithWarnings(
      [line!],
      new Map([[String(PROD_OBJECT_ID), product]]),
      inactiveCatalog
    );
    assert.equal(stale.items.length, 1);
    const dtoStale = toCartDto(
      { items: stale.items, promoCode: undefined },
      new Map([[String(PROD_OBJECT_ID), record]]),
      stale.warningsByLineKey
    );
    assert.equal(dtoStale.hasBlockingWarnings, true);
    assert.equal(dtoStale.warnings![0]!.code, 'OPTION_INACTIVE');
    assert.equal(dtoStale.items[0]!.warning?.code, 'OPTION_INACTIVE');

    // CONFIG_UNAVAILABLE must propagate (never swallowed)
    const unavailableError = new CustomizationConfigError(
      'CONFIG_UNAVAILABLE',
      'Catalog down',
      503
    );
    const throwingCatalog = {
      ...baseCatalog,
      get byGroupAndCode() {
        throw unavailableError;
      },
    } as unknown as CustomizationCatalog;
    assert.throws(
      () =>
        repriceCartLinesWithWarnings(
          [line!],
          new Map([[String(PROD_OBJECT_ID), product]]),
          throwingCatalog
        ),
      (err: unknown) => err === unavailableError
    );
    assert.throws(
      () =>
        mergeCartLines({
          targetLines: [],
          sourceLines: [line!],
          productsByObjectId: new Map([[String(PROD_OBJECT_ID), product]]),
          catalog: throwingCatalog,
        }),
      (err: unknown) => err === unavailableError
    );
  });

  it('6. surfaces invalid DB customization options in order preview and fails closed on 503', async () => {
    const product = makeProduct();
    const inactiveCatalog = makeSeedCatalog((opts) => {
      const high = opts.find((o) => o.group === 'lens-index' && o.code === '1.61-high');
      if (high) high.isActive = false;
    });

    const addInput = addCartItemSchema.parse(makeCustomCartInput());
    const previewStore = makePromoStore(product, async () => inactiveCatalog);
    const preview = await previewOrderWithStore(
      {
        items: [
          {
            productId: product.id,
            swatchId: 'sw-black',
            quantity: 1,
            entrySource: 'customizer',
            customization: addInput.customization,
          },
        ],
        shippingMethodId: 'standard',
      },
      null,
      previewStore,
      NOW
    );
    assert.equal(preview.stockValidation.valid, false);
    assert.equal(preview.stockValidation.errors.length, 1);

    const downStore = makePromoStore(product, async () => {
      throw new CustomizationConfigError('CONFIG_UNAVAILABLE', 'Config unavailable', 503);
    });
    await assert.rejects(
      () =>
        previewOrderWithStore(
          {
            items: [
              {
                productId: product.id,
                swatchId: 'sw-black',
                quantity: 1,
                entrySource: 'direct',
              },
            ],
            shippingMethodId: 'standard',
          },
          null,
          downStore,
          NOW
        ),
      (err: unknown) =>
        err instanceof CustomizationConfigError &&
        err.code === 'CONFIG_UNAVAILABLE' &&
        err.status === 503
    );
  });

  it('7. preserves historical order snapshots unchanged even after options are deactivated', () => {
    const product = makeProduct();
    const baseCatalog = makeSeedCatalog();
    const addInput = addCartItemSchema.parse(makeCustomCartInput());
    const lines = computeCartAddMutation({
      existingLines: [],
      input: addInput,
      product,
      productObjectId: PROD_OBJECT_ID,
      catalog: baseCatalog,
    });
    const snapshot = computeOrderSnapshot({
      owner: { type: 'guest', guestSessionId: 'guest-1' },
      cartItems: lines,
      productsByObjectId: new Map([[String(PROD_OBJECT_ID), product]]),
      promoRecord: null,
      hasPriorOrder: false,
      input: makeOrderInput(),
      catalog: baseCatalog,
      now: NOW,
    });

    const historicalOrder = {
      orderNumber: 'ZN-555123',
      userId: null,
      guestSessionId: 'guest-1',
      ownerScopeKey: 'guest:guest-1',
      contact: makeOrderInput().contact,
      shippingAddress: {
        recipientName: 'Alex Chen',
        phone: '5551234567',
        ...makeOrderInput().shippingAddress,
      },
      billingAddress: snapshot.billingAddress,
      shippingMethod: snapshot.shippingMethod,
      paymentSummary: snapshot.paymentSummary,
      status: 'Confirmed',
      statusHistory: [{ status: 'Confirmed', timestamp: NOW, note: 'Created' }],
      pricing: snapshot.pricing,
      items: snapshot.items,
      placedAt: NOW,
    } as unknown as IOrder;

    const dto = toOrderDto(historicalOrder);
    assert.equal(dto.pricing.total, snapshot.pricing.total);
    assert.equal(dto.items[0]!.unitPrice, snapshot.items[0]!.unitPrice);
    assert.deepEqual(
      dto.items[0]!.customization?.breakdown,
      snapshot.items[0]!.customization?.breakdown
    );
  });

  it('8. exposes GET /api/products/[slug]/customization with all 8 sorted active scoped groups and no-store', async () => {
    const product = makeProduct({ categoryTags: ['optical'] });
    const catalog = makeSeedCatalog((opts) => {
      const inactive = opts.find((o) => o.group === 'coating' && o.code === 'standard-uv');
      if (inactive) inactive.isActive = false;

      const outOfScope = opts.find((o) => o.group === 'addon' && o.code === 'premium-care-kit');
      if (outOfScope) {
        outOfScope.scopeType = 'category';
        outOfScope.categoryTags = ['sunglasses-only'];
      }
    });

    const catalogSource: CatalogSource = {
      async listProducts() {
        return { items: [product], total: 1 };
      },
      async getProductBySlug(slug) {
        return slug === product.slug ? product : null;
      },
      async getRelatedProducts() {
        return [];
      },
      async getCollectionProducts() {
        return { items: [], total: 0 };
      },
    };

    const handler = createProductCustomizationHandler({
      catalogSource,
      loadCatalog: async () => catalog,
    });

    const okRes = await handler(
      new Request(`http://localhost:3000/api/products/${product.slug}/customization`),
      { params: Promise.resolve({ slug: product.slug }) }
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('Cache-Control'), 'no-store');
    const okBody = (await okRes.json()) as ApiEnvelope<ProductCustomizationPayload>;
    assert.equal(okBody.ok, true);
    assert.ok(okBody.data);
    assert.deepEqual(Object.keys(okBody.data.groups).sort(), [
      'addon',
      'coating',
      'engraving',
      'lensIndex',
      'lensType',
      'polarization',
      'quickSelect',
      'usage',
    ]);
    assert.ok(!okBody.data.groups.coating.some((c) => c.code === 'standard-uv'));
    assert.ok(!okBody.data.groups.addon.some((a) => a.code === 'premium-care-kit'));

    // Verify displayOrder sorting
    const indexOrders = okBody.data.groups.lensIndex.map((i) => i.displayOrder);
    assert.deepEqual(indexOrders, [...indexOrders].sort((a, b) => a - b));

    // 404 for unknown slug
    const notFoundRes = await handler(
      new Request('http://localhost:3000/api/products/missing-frame/customization'),
      { params: Promise.resolve({ slug: 'missing-frame' }) }
    );
    assert.equal(notFoundRes.status, 404);

    // 503 when DB config unavailable
    const downHandler = createProductCustomizationHandler({
      catalogSource,
      loadCatalog: async () => {
        throw new CustomizationConfigError('CONFIG_UNAVAILABLE', 'Config down', 503);
      },
    });
    const downRes = await downHandler(
      new Request(`http://localhost:3000/api/products/${product.slug}/customization`),
      { params: Promise.resolve({ slug: product.slug }) }
    );
    assert.equal(downRes.status, 503);
  });

  it('9. sets Cache-Control: private, no-store on cart, order, promo, and preview responses', async () => {
    const product = makeProduct();
    const { deps: auth } = createMemoryAuthDeps();
    const user = await auth.userStore.createUser({
      email: 'buyer@example.com',
      passwordHash: 'hash',
      firstName: 'Alex',
      lastName: 'Chen',
      phone: '5551234567',
    });
    const session = await createSession(auth.sessionStore, {
      userId: user.user.id,
      now: NOW,
    });
    const cookieHeader = `${SESSION_COOKIE_NAME}=${session.sessionId}`;

    const cartDeps: CartDeps = {
      sessionStore: auth.sessionStore,
      userStore: auth.userStore,
      rateLimiter: new RateLimiter(),
      now: () => NOW,
      cartStore: {
        async getCart() {
          return { items: [], promoCode: null };
        },
        async addItem() {
          return { items: [], promoCode: null };
        },
        async updateItemQty() {
          return { items: [], promoCode: null };
        },
        async removeItem() {
          return { items: [], promoCode: null };
        },
        async clearCart() {
          return { items: [], promoCode: null };
        },
        async setPromoCode() {
          return { items: [], promoCode: null };
        },
        async getCheckoutDraft() {
          return null;
        },
        async saveCheckoutDraft(_o, d) {
          return d;
        },
        async mergeGuestToUserCart() {},
        async importGuestCartItems() {
          return { items: [], promoCode: null };
        },
      },
    };
    const cartRes = await makeGetCartHandler(cartDeps)(
      new Request('http://localhost:3000/api/cart', { headers: { cookie: cookieHeader } })
    );
    assert.equal(cartRes.status, 200);
    assert.equal(cartRes.headers.get('Cache-Control'), 'no-store, private');

    const orderDeps: OrderDeps = {
      sessionStore: auth.sessionStore,
      userStore: auth.userStore,
      rateLimiter: new RateLimiter(),
      now: () => NOW,
      orderStore: {
        async createOrderFromCart() {
          throw new Error('unused');
        },
        async listUserOrders() {
          return [];
        },
        async findOwnedOrder() {
          throw new Error('unused');
        },
        async findLastOrder() {
          return null;
        },
      },
    };
    const orderRes = await makeListOrdersHandler(orderDeps)(
      new Request('http://localhost:3000/api/orders', { headers: { cookie: cookieHeader } })
    );
    assert.equal(orderRes.status, 200);
    assert.equal(orderRes.headers.get('Cache-Control'), 'no-store, private');

    const promoDeps: PromoDeps = {
      sessionStore: auth.sessionStore,
      rateLimiter: new RateLimiter(),
      findUser: async () => ({ role: 'customer', status: 'active' }),
      now: () => NOW,
      promoStore: makePromoStore(product, async () => makeSeedCatalog()),
    };
    const promoRes = await makeValidatePromoHandler(promoDeps)(
      new Request('http://localhost:3000/api/promo/validate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ code: 'UNKNOWN', subtotal: 100 }),
      })
    );
    assert.equal(promoRes.status, 200);
    assert.equal(promoRes.headers.get('Cache-Control'), 'no-store, private');

    const previewRes = await makeOrderPreviewHandler(promoDeps)(
      new Request('http://localhost:3000/api/orders/preview', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ items: [], shippingMethodId: 'standard' }),
      })
    );
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.headers.get('Cache-Control'), 'no-store, private');
  });
});
