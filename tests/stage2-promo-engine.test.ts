import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPromotionPreview,
  detectPromotionConflicts,
  evaluatePromotion,
  previewOrderWithStore,
  PROMO_ERROR_MESSAGES,
  selectBestAutomaticPromotion,
  type PromotionPricingStore,
  type PromotionRecord,
} from '@/lib/api/promoPricing';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import { buildCustomizationCatalog } from '@/lib/api/customizationResolver';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';
import type { EyewearProduct } from '@/types/eyewear';

const NOW = new Date('2026-12-15T12:00:00Z');
const START = new Date('2026-12-01T00:00:00Z');
const END = new Date('2026-12-31T23:59:59Z');

const sampleProductA: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  status: 'active',
  stock: 20,
  swatches: HOLIDAY_BEST_SELLERS[0].swatches.map((s) => ({ ...s, stock: 10 })),
};

const sampleProductB: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[1],
  status: 'active',
  stock: 20,
  swatches: HOLIDAY_BEST_SELLERS[1].swatches.map((s) => ({ ...s, stock: 10 })),
};

function makePromo(overrides: Partial<PromotionRecord>): PromotionRecord {
  return {
    id: overrides.id ?? 'p-1',
    code: overrides.code ?? 'PROMO1',
    promotionType: overrides.promotionType ?? 'coupon',
    visibility: overrides.visibility ?? 'public',
    title: overrides.title ?? 'Test Promo',
    discountType: overrides.discountType ?? 'percentage',
    discountValue: overrides.discountValue ?? 10,
    minSubtotal: overrides.minSubtotal ?? 0,
    firstOrderOnly: overrides.firstOrderOnly ?? false,
    startsAt: overrides.startsAt ?? START,
    endsAt: overrides.endsAt ?? END,
    isActive: overrides.isActive ?? true,
    maxRedemptions: overrides.maxRedemptions ?? null,
    usageCount: overrides.usageCount ?? 0,
    scope: overrides.scope ?? 'store',
    targetProductIds: overrides.targetProductIds ?? [],
    targetVariants: overrides.targetVariants ?? [],
    priority: overrides.priority ?? 0,
  };
}

describe('Stage 2 — Scoped promotions, non-stacking, and conflict engine', () => {
  it('calculates discount only on eligible products and caps fixed discounts at eligibleSubtotal', () => {
    const promo = makePromo({
      code: 'PROD25',
      discountType: 'fixed',
      discountValue: 50,
      scope: 'products',
      targetProductIds: [sampleProductA.id],
    });
    const res = evaluatePromotion(promo, {
      rawCode: 'PROD25',
      subtotal: 125.95,
      items: [
        {
          productId: sampleProductA.id,
          swatchId: sampleProductA.swatches[0].id,
          lineTotal: 25.95,
        },
        {
          productId: sampleProductB.id,
          swatchId: sampleProductB.swatches[0].id,
          lineTotal: 100,
        },
      ],
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(res.valid, true);
    assert.equal(res.eligibleSubtotal, 25.95);
    assert.equal(res.discountAmount, 25.95);

    const miss = evaluatePromotion(promo, {
      rawCode: 'PROD25',
      subtotal: 100,
      items: [
        {
          productId: sampleProductB.id,
          swatchId: sampleProductB.swatches[0].id,
          lineTotal: 100,
        },
      ],
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(miss.valid, false);
    assert.equal(miss.message, PROMO_ERROR_MESSAGES.NO_ELIGIBLE_ITEMS);
  });

  it('targets individual variants strictly by product + swatchId', () => {
    const promo = makePromo({
      code: 'VAR10',
      discountType: 'percentage',
      discountValue: 20,
      scope: 'variants',
      targetVariants: [
        { productId: sampleProductA.id, swatchId: sampleProductA.swatches[0].id },
      ],
    });
    const matched = evaluatePromotion(promo, {
      rawCode: 'VAR10',
      subtotal: 200,
      items: [
        { productId: sampleProductA.id, swatchId: sampleProductA.swatches[0].id, lineTotal: 100 },
        { productId: sampleProductA.id, swatchId: sampleProductA.swatches[1].id, lineTotal: 100 },
      ],
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(matched.valid, true);
    assert.equal(matched.eligibleSubtotal, 100);
    assert.equal(matched.discountAmount, 20);
  });

  it('blocks customers from manually entering an automatic promo internal code', () => {
    const autoPromo = makePromo({
      code: 'AUTO_WINTER_1',
      promotionType: 'automatic',
      discountType: 'percentage',
      discountValue: 15,
    });
    const manualAttempt = evaluatePromotion(autoPromo, {
      rawCode: 'AUTO_WINTER_1',
      subtotal: 100,
      items: [{ productId: sampleProductA.id, swatchId: 's1', lineTotal: 100 }],
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(manualAttempt.valid, false);
  });

  it('selects exactly one best automatic promo by priority then savings', () => {
    const lowPrioHighDiscount = makePromo({
      id: 'a1',
      code: 'AUTO_LOW',
      promotionType: 'automatic',
      priority: 1,
      discountType: 'percentage',
      discountValue: 25,
    });
    const highPrioLowerDiscount = makePromo({
      id: 'a2',
      code: 'AUTO_HIGH',
      promotionType: 'automatic',
      priority: 10,
      discountType: 'percentage',
      discountValue: 10,
    });
    const winner = selectBestAutomaticPromotion([lowPrioHighDiscount, highPrioLowerDiscount], {
      subtotal: 100,
      items: [{ productId: sampleProductA.id, swatchId: 's1', lineTotal: 100 }],
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(winner?.promo.code, 'AUTO_HIGH');
    assert.equal(winner?.result.discountAmount, 10);
  });

  it('never stacks coupon with automatic promotion in previewOrderWithStore', async () => {
    const coupon = makePromo({
      id: 'c1',
      code: 'FF20',
      promotionType: 'coupon',
      discountType: 'percentage',
      discountValue: 20,
    });
    const autoOffer = makePromo({
      id: 'a1',
      code: 'AUTO_10',
      promotionType: 'automatic',
      title: 'Auto 10% Off',
      discountType: 'percentage',
      discountValue: 10,
      priority: 5,
    });
    const catalog = buildCustomizationCatalog(buildSeedCustomizationOptions());
    const store: PromotionPricingStore = {
      async findPromotionByCode(code) {
        return code === 'FF20' ? coupon : null;
      },
      async findActiveAutomaticPromotions() {
        return [autoOffer];
      },
      async findProductsByIds() {
        return new Map([[sampleProductA.id, sampleProductA]]);
      },
      async hasUserPriorOrder() {
        return false;
      },
      async loadCustomizationCatalog() {
        return catalog;
      },
    };

    const withCoupon = await previewOrderWithStore(
      {
        items: [
          {
            productId: sampleProductA.id,
            swatchId: sampleProductA.swatches[0].id,
            quantity: 1,
            entrySource: 'direct',
          },
        ],
        promoCode: 'FF20',
        shippingMethodId: 'standard',
      },
      'u1',
      store,
      NOW
    );
    assert.equal(withCoupon.appliedPromoCode, 'FF20');
    assert.equal(withCoupon.promotionSource, 'coupon');
    assert.equal(withCoupon.autoPromoSuppressed, true);

    const withoutCoupon = await previewOrderWithStore(
      {
        items: [
          {
            productId: sampleProductA.id,
            swatchId: sampleProductA.swatches[0].id,
            quantity: 1,
            entrySource: 'direct',
          },
        ],
        promoCode: null,
        shippingMethodId: 'standard',
      },
      'u1',
      store,
      NOW
    );
    assert.equal(withoutCoupon.appliedPromoCode, null);
    assert.equal(withoutCoupon.appliedPromotionTitle, 'Auto 10% Off');
    assert.equal(withoutCoupon.promotionSource, 'automatic');
    assert.equal(withoutCoupon.autoPromoSuppressed, false);
  });

  it('detects automatic overlap conflicts and builds accurate variant discount previews', () => {
    const existing = [
      makePromo({
        id: 'existing-auto',
        code: 'AUTO_EXISTING',
        title: 'Storewide Auto',
        promotionType: 'automatic',
        scope: 'store',
        priority: 5,
      }),
    ];
    const conflicts = detectPromotionConflicts(
      {
        promotionType: 'automatic',
        scope: 'products',
        targetProductIds: [sampleProductA.id],
        targetVariants: [],
        startsAt: START,
        endsAt: END,
        isActive: true,
        priority: 5,
      },
      existing
    );
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].code, 'PRIORITY_TIE');

    const preview = buildPromotionPreview(
      {
        promotionType: 'automatic',
        visibility: 'public',
        discountType: 'percentage',
        discountValue: 20,
        minSubtotal: 0,
        scope: 'variants',
        targetProductIds: [],
        targetVariants: [
          { productId: sampleProductA.id, swatchId: sampleProductA.swatches[0].id },
        ],
        isActive: true,
        priority: 10,
      },
      [sampleProductA, sampleProductB],
      existing
    );
    assert.equal(preview.eligibleProductCount, 1);
    assert.equal(preview.eligibleVariantCount, 1);
    assert.equal(preview.affectedItems[0].savingsPercent, 20);
    assert.equal(preview.conflicts[0].code, 'AUTO_OVERLAP_STOREWIDE');
  });
});
