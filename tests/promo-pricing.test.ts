import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROMO_ERROR_MESSAGES,
  computeServerItemUnitPrice,
  evaluatePromotion,
  minSubtotalRequiredMessage,
  type PromotionRecord,
} from '@/lib/api/promoPricing';
import { serializeCartItemsForPreview } from '@/lib/promoShared';
import {
  calculateCheckoutTotals,
  formatPromoDiscountTag,
  getShippingPrice,
  validatePromoCode,
} from '@/lib/checkout';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { CartItem, EyewearProduct } from '@/types/eyewear';

const NOW = new Date('2026-12-17T12:00:00.000Z');

const FF20_PROMO: PromotionRecord = {
  code: 'FF20',
  discountType: 'percentage',
  discountValue: 20,
  minSubtotal: 0,
  firstOrderOnly: false,
  startsAt: new Date('2026-12-01T00:00:00.000Z'),
  endsAt: new Date('2026-12-31T23:59:59.000Z'),
  isActive: true,
  maxRedemptions: null,
  usageCount: 0,
};

const sampleProduct: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  id: 'prod-test-frame',
  name: 'Marseille Round',
  price: 25.95,
  stock: 10,
  status: 'active',
};

describe('Phase 4 — Promotion rule evaluation & pricing boundaries', () => {
  it('matches legacy FF20 20% calculation and case-insensitive normalization', () => {
    const legacy = validatePromoCode('  ff20  ');
    assert.equal(legacy.valid, true);
    assert.equal(legacy.normalized, 'FF20');

    const evaluated = evaluatePromotion(FF20_PROMO, {
      rawCode: '  ff20  ',
      subtotal: 117.85,
      isAuthenticated: false,
      hasPriorOrder: false,
      now: NOW,
    });

    assert.equal(evaluated.valid, true);
    assert.equal(evaluated.normalizedCode, 'FF20');
    assert.equal(evaluated.discountType, 'percentage');
    assert.equal(evaluated.discountValue, 20);
    assert.equal(evaluated.discountRate, 0.2);
    assert.equal(evaluated.discountAmount, 23.57);
  });

  it('supports fixed-amount discounts and caps discount at subtotal', () => {
    const fixedPromo: PromotionRecord = {
      ...FF20_PROMO,
      code: 'SAVE15',
      discountType: 'fixed',
      discountValue: 15,
    };

    const normal = evaluatePromotion(fixedPromo, {
      rawCode: 'save15',
      subtotal: 42.9,
      isAuthenticated: false,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(normal.valid, true);
    assert.equal(normal.discountAmount, 15);
    assert.equal(formatPromoDiscountTag('fixed', 15), '$15.00 off');

    const capped = evaluatePromotion(fixedPromo, {
      rawCode: 'SAVE15',
      subtotal: 9.5,
      isAuthenticated: false,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(capped.valid, true);
    assert.equal(capped.discountAmount, 9.5);

    const totals = calculateCheckoutTotals(
      [
        {
          product: sampleProduct,
          swatch: sampleProduct.swatches[0],
          quantity: 1,
          lensOption: 'Standard Clear (Included)',
          unitPrice: 9.5,
        },
      ],
      'SAVE15',
      'standard',
      { code: 'SAVE15', discountType: 'fixed', discountValue: 15 }
    );
    assert.equal(totals.discountAmount, 9.5);
    assert.equal(totals.shippingCost, 4.95);
    assert.equal(totals.total, 4.95);
  });

  it('rejects empty, missing, inactive, not-yet-started, and expired promos with safe messages', () => {
    const empty = evaluatePromotion(null, {
      rawCode: '   ',
      subtotal: 100,
      isAuthenticated: false,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(empty.valid, false);
    assert.equal(empty.message, PROMO_ERROR_MESSAGES.EMPTY_CODE);

    const missing = evaluatePromotion(null, {
      rawCode: 'NOPE',
      subtotal: 100,
      isAuthenticated: false,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(missing.valid, false);
    assert.equal(missing.message, PROMO_ERROR_MESSAGES.INVALID_OR_EXPIRED);

    const inactive = evaluatePromotion(
      { ...FF20_PROMO, isActive: false },
      { rawCode: 'FF20', subtotal: 100, isAuthenticated: false, hasPriorOrder: false, now: NOW }
    );
    assert.equal(inactive.valid, false);
    assert.equal(inactive.message, PROMO_ERROR_MESSAGES.INVALID_OR_EXPIRED);

    const expired = evaluatePromotion(
      { ...FF20_PROMO, endsAt: new Date('2026-12-16T23:59:59.000Z') },
      { rawCode: 'FF20', subtotal: 100, isAuthenticated: false, hasPriorOrder: false, now: NOW }
    );
    assert.equal(expired.valid, false);
    assert.equal(expired.message, PROMO_ERROR_MESSAGES.INVALID_OR_EXPIRED);

    const future = evaluatePromotion(
      { ...FF20_PROMO, startsAt: new Date('2026-12-20T00:00:00.000Z') },
      { rawCode: 'FF20', subtotal: 100, isAuthenticated: false, hasPriorOrder: false, now: NOW }
    );
    assert.equal(future.valid, false);
    assert.equal(future.message, PROMO_ERROR_MESSAGES.INVALID_OR_EXPIRED);

    // Exact boundary timestamps (inclusive startsAt & endsAt) succeed
    const atStart = evaluatePromotion(
      { ...FF20_PROMO, startsAt: NOW },
      { rawCode: 'FF20', subtotal: 100, isAuthenticated: false, hasPriorOrder: false, now: NOW }
    );
    assert.equal(atStart.valid, true);

    const atEnd = evaluatePromotion(
      { ...FF20_PROMO, endsAt: NOW },
      { rawCode: 'FF20', subtotal: 100, isAuthenticated: false, hasPriorOrder: false, now: NOW }
    );
    assert.equal(atEnd.valid, true);
  });

  it('enforces minSubtotal, maxRedemptions, and firstOrderOnly eligibility', () => {
    const minPromo: PromotionRecord = {
      ...FF20_PROMO,
      code: 'MIN50',
      minSubtotal: 50,
    };
    const belowMin = evaluatePromotion(minPromo, {
      rawCode: 'MIN50',
      subtotal: 49.99,
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(belowMin.valid, false);
    assert.equal(belowMin.message, minSubtotalRequiredMessage(50));

    const exactMin = evaluatePromotion(minPromo, {
      rawCode: 'MIN50',
      subtotal: 50,
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(exactMin.valid, true);

    const cappedPromo: PromotionRecord = {
      ...FF20_PROMO,
      code: 'CAP10',
      maxRedemptions: 10,
      usageCount: 10,
    };
    const exhausted = evaluatePromotion(cappedPromo, {
      rawCode: 'CAP10',
      subtotal: 80,
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(exhausted.valid, false);
    assert.equal(exhausted.message, PROMO_ERROR_MESSAGES.REDEMPTION_CAP_REACHED);

    const firstOrderPromo: PromotionRecord = {
      ...FF20_PROMO,
      code: 'WELCOME',
      firstOrderOnly: true,
    };
    const guestAttempt = evaluatePromotion(firstOrderPromo, {
      rawCode: 'WELCOME',
      subtotal: 80,
      isAuthenticated: false,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(guestAttempt.valid, false);
    assert.equal(guestAttempt.message, PROMO_ERROR_MESSAGES.FIRST_ORDER_SIGN_IN);

    const repeatBuyer = evaluatePromotion(firstOrderPromo, {
      rawCode: 'WELCOME',
      subtotal: 80,
      isAuthenticated: true,
      hasPriorOrder: true,
      now: NOW,
    });
    assert.equal(repeatBuyer.valid, false);
    assert.equal(repeatBuyer.message, PROMO_ERROR_MESSAGES.FIRST_ORDER_INELIGIBLE);

    const firstTimeBuyer = evaluatePromotion(firstOrderPromo, {
      rawCode: 'WELCOME',
      subtotal: 80,
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(firstTimeBuyer.valid, true);
  });

  it('matches FREE_SHIPPING_THRESHOLD = $65 boundary ($64.99 vs $65.00)', () => {
    assert.equal(getShippingPrice('standard', 64.99, true), 4.95);
    assert.equal(getShippingPrice('standard', 65.0, true), 0);
    assert.equal(getShippingPrice('express', 65.0, true), 19.0);
    assert.equal(getShippingPrice('standard', 0, false), 0);
  });

  it('recomputes server unit prices accurately for direct, quick-view, and customizer items', () => {
    const swatchId = sampleProduct.swatches[0].id;

    // Direct: frame price only
    assert.equal(
      computeServerItemUnitPrice(sampleProduct, {
        productId: sampleProduct.id,
        swatchId,
        quantity: 1,
        entrySource: 'direct',
      }),
      25.95
    );

    // Quick view: Blokz Blue Light (+$16.95)
    assert.equal(
      computeServerItemUnitPrice(sampleProduct, {
        productId: sampleProduct.id,
        swatchId,
        quantity: 1,
        entrySource: 'quick-view',
        quickViewOptionId: 'blokz-blue',
      }),
      42.9
    );

    // Customizer: Frame ($25.95) + Standard Progressive (+$49) + Sunglasses ($24.95)
    // + Polarized (+$8) + High Index 1.61 (+$19.95) + AR Hydrophobic (+$14.95) + Care Kit (+$6.95)
    // + Inside engraving (+$1.95)
    assert.equal(
      computeServerItemUnitPrice(sampleProduct, {
        productId: sampleProduct.id,
        swatchId,
        quantity: 1,
        entrySource: 'customizer',
        customization: {
          usageId: 'progressive-standard',
          lensTypeId: 'sunglasses',
          isPolarized: true,
          lensIndexId: '1.61-high',
          coatingId: 'ar-hydrophobic',
          insideEngraving: true,
          extraAddOnIds: ['premium-care-kit'],
        },
      }),
      151.7
    );

    // Rejects incompatible clip-on sun add-on on sunglasses lenses
    assert.throws(() =>
      computeServerItemUnitPrice(sampleProduct, {
        productId: sampleProduct.id,
        swatchId,
        quantity: 1,
        entrySource: 'customizer',
        customization: {
          usageId: 'single-vision',
          lensTypeId: 'sunglasses',
          lensIndexId: '1.61-high',
          coatingId: 'standard-uv',
          extraAddOnIds: ['clip-on-sun'],
        },
      })
    );
  });

  it('serializes legacy and modern CartItems accurately for /api/orders/preview', () => {
    const items: CartItem[] = [
      {
        product: sampleProduct,
        swatch: sampleProduct.swatches[0],
        quantity: 1,
        lensOption: 'Blokz® Blue Light (+$16.95)',
        unitPrice: 999.99, // intentionally stale/tampered on client
      },
      {
        product: sampleProduct,
        swatch: sampleProduct.swatches[1],
        quantity: 2,
        lensOption: 'Frame Only',
        unitPrice: 0.01,
      },
    ];

    const serialized = serializeCartItemsForPreview(items);
    assert.equal(serialized[0].entrySource, 'quick-view');
    assert.equal(serialized[0].quickViewOptionId, 'blokz-blue');
    assert.equal(serialized[1].entrySource, 'direct');
    // Serializer strips unitPrice so client cannot forge unit price
    assert.equal('unitPrice' in serialized[0], false);
    assert.equal('unitPrice' in serialized[1], false);
  });
});
