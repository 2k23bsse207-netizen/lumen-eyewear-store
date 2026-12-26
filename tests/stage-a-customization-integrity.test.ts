import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import {
  LENS_PACKAGE_OPTIONS,
  QUICK_SELECT_OPTION_IDS,
  QUICK_VIEW_LENS_OPTIONS,
  resolveQuickSelectLensOption,
  roundCurrency,
} from '@/lib/quickViewPricing';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';
import {
  ENGRAVING_INSIDE_PRICE,
  ENGRAVING_MAX_CHARS,
  ENGRAVING_OUTSIDE_PRICE,
  EXTRA_ADD_ONS,
  LENS_COATING_OPTIONS,
  LENS_INDEX_OPTIONS,
  LENS_TYPE_OPTIONS,
  USAGE_OPTIONS,
  getLensPolarizedUpcharge,
} from '@/lib/lensConfig';
import { serializeCartItemToAddInput } from '@/lib/cartShared';
import { serializeCartItemsForPreview } from '@/lib/promoShared';
import {
  addCartItemSchema,
  computeCartAddMutation,
  repriceCartLines,
} from '@/lib/api/cartService';
import { computeOrderSnapshot } from '@/lib/api/orderService';
import {
  computeServerItemUnitPrice,
  previewItemSchema,
  resolveServerCustomizationPricing,
} from '@/lib/api/promoPricing';
import { toCustomizationDto } from '@/lib/api/dto/customization';
import { EngravingConfigSchema } from '@/models/subschemas';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { CartItem, EyewearProduct, LensCustomizationSummary } from '@/types/eyewear';

const testProduct: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  id: 'prod-stage-a-custom',
  name: 'Solstice Frame',
  price: 120,
  stock: 20,
  status: 'active',
  swatches: [
    {
      ...HOLIDAY_BEST_SELLERS[0].swatches[0],
      id: 'sw-tortoise',
      name: 'Classic Tortoise',
      priceDelta: 10,
      stock: 10,
    },
    {
      ...HOLIDAY_BEST_SELLERS[0].swatches[0],
      id: 'sw-black',
      name: 'Jet Black',
      priceDelta: 0,
      stock: 10,
    },
  ],
};

function makeBaseCustomization(
  overrides: Partial<LensCustomizationSummary> = {}
): LensCustomizationSummary {
  return {
    configKey: 'single-vision|manual|-1.00|sunglasses|Classic G-15 Green|pol|1.61-high|anti-glare-plus',
    usageId: 'single-vision',
    usageLabel: 'Single Vision',
    prescriptionSummary: 'OD -1.00 / OS -1.00 · PD 63',
    prescriptionData: {
      method: 'manual',
      od: { sph: '-1.00', cyl: '0.00', axis: '', add: 'None' },
      os: { sph: '-1.00', cyl: '0.00', axis: '', add: 'None' },
      pdMode: 'single',
      pdSingle: '63',
      pdRight: '31.50',
      pdLeft: '31.50',
    },
    lensTypeId: 'sunglasses',
    lensTypeLabel: 'Polarized Sunglasses (Classic G-15 Green) · Polarized',
    tintColor: 'Classic G-15 Green',
    lensIndexId: '1.61-high',
    lensIndexLabel: '1.61 High-Index',
    coatingId: 'standard-uv',
    coatingLabel: 'Standard Anti-Scratch UV',
    isPolarized: true,
    insideEngraving: true,
    outsideEngraving: true,
    engraving: {
      insideEnabled: true,
      insideText: 'LUMEN 2026',
      outsideEnabled: true,
      outsideText: 'ALEX',
      outsideColor: '#7E22CE',
      outsideFont: 'Script',
    },
    extraAddOnIds: ['premium-care-kit'],
    enhancementsSummary: ['TAMPERED CLIENT SUMMARY'],
    breakdown: [{ label: 'TAMPERED FREE LINE', price: 0.01 }],
    ...overrides,
  };
}

describe('Stage A — Customization Integrity & Pricing Unification', () => {
  it('unifies PDP, Quick View, and server quick-select lens options including polarized-sun', () => {
    const seededQuickSelect = buildSeedCustomizationOptions().filter(
      (opt) => opt.group === 'quick-select'
    );
    assert.equal(QUICK_VIEW_LENS_OPTIONS.length, 3);
    assert.equal(seededQuickSelect.length, LENS_PACKAGE_OPTIONS.length);
    assert.ok(QUICK_SELECT_OPTION_IDS.includes('polarized-sun'));

    for (const pkgOpt of LENS_PACKAGE_OPTIONS) {
      const matched = resolveQuickSelectLensOption(pkgOpt.pdpLabel);
      assert.ok(matched, `Expected PDP option "${pkgOpt.pdpLabel}" to resolve`);
      assert.equal(matched.id, pkgOpt.id);
      assert.equal(matched.priceAdd, pkgOpt.priceAdd);

      const cartItem: CartItem = {
        product: testProduct,
        swatch: testProduct.swatches[0], // base $120 + $10 delta = $130
        quantity: 1,
        lensOption: pkgOpt.pdpLabel,
        quickViewOptionId: pkgOpt.id,
        unitPrice: 1, // deliberately stale client price
      };

      const addInput = serializeCartItemToAddInput(cartItem);
      assert.equal(addInput.entrySource, 'quick-view');
      assert.equal(addInput.quickViewOptionId, pkgOpt.id);

      const previewItems = serializeCartItemsForPreview([cartItem]);
      assert.equal(previewItems[0].entrySource, 'quick-view');
      assert.equal(previewItems[0].quickViewOptionId, pkgOpt.id);

      const serverPrice = computeServerItemUnitPrice(testProduct, previewItems[0]);
      assert.equal(serverPrice, roundCurrency(130 + pkgOpt.priceAdd));
    }

    // Quick View labels resolve to the same option IDs.
    for (const qvOpt of QUICK_VIEW_LENS_OPTIONS) {
      const matched = resolveQuickSelectLensOption(qvOpt.label);
      assert.ok(matched);
      assert.equal(matched.id, qvOpt.id);
      assert.equal(matched.priceAdd, qvOpt.priceAdd);
    }
  });

  it('keeps direct Frame Only items as direct entrySource priced at frame base only', () => {
    const frameOnlyItem: CartItem = {
      product: testProduct,
      swatch: testProduct.swatches[1],
      quantity: 1,
      lensOption: 'Frame Only',
      unitPrice: 120,
    };
    const addInput = serializeCartItemToAddInput(frameOnlyItem);
    assert.equal(addInput.entrySource, 'direct');
    assert.equal(addInput.quickViewOptionId, undefined);

    const previewItems = serializeCartItemsForPreview([frameOnlyItem]);
    assert.equal(previewItems[0].entrySource, 'direct');
    assert.equal(computeServerItemUnitPrice(testProduct, previewItems[0]), 120);
  });

  it('round-trips structured engraving and tintColor and overwrites tampered breakdown/summary', () => {
    const productObjId = new Types.ObjectId();
    const usage = USAGE_OPTIONS.find((u) => u.id === 'single-vision')!;
    const lensType = LENS_TYPE_OPTIONS.find((t) => t.id === 'sunglasses')!;
    const indexOpt = LENS_INDEX_OPTIONS.find((i) => i.id === '1.61-high')!;
    const coatingOpt = LENS_COATING_OPTIONS.find((c) => c.id === 'standard-uv')!;
    const careKit = EXTRA_ADD_ONS.find((a) => a.id === 'premium-care-kit')!;

    const expectedUnitPrice = roundCurrency(
      130 +
        usage.priceAdd +
        lensType.priceAdd +
        getLensPolarizedUpcharge(lensType) +
        indexOpt.priceAdd +
        coatingOpt.priceAdd +
        ENGRAVING_INSIDE_PRICE +
        ENGRAVING_OUTSIDE_PRICE +
        careKit.priceAdd
    );

    const customization = makeBaseCustomization({
      coatingId: coatingOpt.id,
      coatingLabel: coatingOpt.title,
    });

    const cartItem: CartItem = {
      product: testProduct,
      swatch: testProduct.swatches[0],
      quantity: 1,
      lensOption: 'Custom Lenses',
      unitPrice: 1.0, // tampered client price
      customization,
    };

    const addInput = serializeCartItemToAddInput(cartItem);
    assert.equal(addInput.entrySource, 'customizer');
    assert.equal(addInput.customization?.tintColor, 'Classic G-15 Green');
    assert.deepEqual(addInput.customization?.engraving, customization.engraving);

    const mutatedLines = computeCartAddMutation({
      existingLines: [],
      input: addInput,
      product: testProduct,
      productObjectId: productObjId,
    });
    assert.equal(mutatedLines.length, 1);
    const storedLine = mutatedLines[0];
    assert.equal(storedLine.unitPrice, expectedUnitPrice);
    assert.ok(storedLine.customization);
    assert.equal(storedLine.customization.tintColor, 'Classic G-15 Green');
    assert.deepEqual(storedLine.customization.engraving, customization.engraving);
    assert.ok(
      !storedLine.customization.enhancementsSummary.includes('TAMPERED CLIENT SUMMARY')
    );
    assert.ok(
      !storedLine.customization.breakdown.some((b) => b.label === 'TAMPERED FREE LINE')
    );
    assert.equal(
      roundCurrency(
        storedLine.customization.breakdown.reduce((sum, b) => sum + b.price, 0)
      ),
      expectedUnitPrice
    );

    // DTO preserves all structured fields.
    const dto = toCustomizationDto(storedLine.customization);
    assert.equal(dto.lensTypeId, 'sunglasses');
    assert.equal(dto.tintColor, 'Classic G-15 Green');
    assert.equal(dto.lensIndexId, '1.61-high');
    assert.equal(dto.coatingId, coatingOpt.id);
    assert.equal(dto.isPolarized, true);
    assert.equal(dto.insideEngraving, true);
    assert.equal(dto.outsideEngraving, true);
    assert.deepEqual(dto.engraving, customization.engraving);
    assert.deepEqual(dto.extraAddOnIds, ['premium-care-kit']);

    // Order snapshot also re-computes authoritative pricing, breakdown, summary & engraving.
    const tamperedStoredLine = {
      ...storedLine,
      unitPrice: 2.0,
      customization: {
        ...storedLine.customization,
        enhancementsSummary: ['TAMPERED ORDER SUMMARY'],
        breakdown: [{ label: 'TAMPERED ORDER LINE', price: 2.0 }],
      },
    };

    const snapshot = computeOrderSnapshot({
      owner: { type: 'guest', guestSessionId: 'guest-stage-a' },
      cartItems: [tamperedStoredLine],
      productsByObjectId: new Map([[String(productObjId), testProduct]]),
      promoRecord: null,
      hasPriorOrder: false,
      input: {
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
        shippingMethodId: 'standard',
        payment: {
          method: 'card',
          cardLast4: '4242',
        },
        billingAddress: {
          sameAsShipping: true,
        },
      },
    });

    assert.equal(snapshot.items[0].unitPrice, expectedUnitPrice);
    const orderCustom = snapshot.items[0].customization!;
    assert.equal(orderCustom.tintColor, 'Classic G-15 Green');
    assert.deepEqual(orderCustom.engraving, customization.engraving);
    assert.ok(!orderCustom.enhancementsSummary.includes('TAMPERED ORDER SUMMARY'));
    assert.ok(!orderCustom.breakdown.some((b) => b.label === 'TAMPERED ORDER LINE'));
    assert.equal(
      roundCurrency(orderCustom.breakdown.reduce((sum, b) => sum + b.price, 0)),
      expectedUnitPrice
    );
  });

  it('enforces ENGRAVING_MAX_CHARS (15) across cart Zod, preview Zod, and Mongoose schema', () => {
    const tooLong = 'A'.repeat(ENGRAVING_MAX_CHARS + 1);
    const exactMax = 'B'.repeat(ENGRAVING_MAX_CHARS);

    const previewTooLong = previewItemSchema.safeParse({
      productId: testProduct.id,
      swatchId: testProduct.swatches[0].id,
      quantity: 1,
      entrySource: 'customizer',
      customization: {
        usageId: 'single-vision',
        lensTypeId: 'clear',
        lensIndexId: '1.57-standard',
        coatingId: 'standard-uv',
        engraving: {
          insideEnabled: true,
          insideText: tooLong,
          outsideEnabled: false,
          outsideText: '',
          outsideColor: '#7E22CE',
          outsideFont: 'Arial',
        },
      },
    });
    assert.equal(previewTooLong.success, false);

    const cartTooLong = addCartItemSchema.safeParse({
      productId: testProduct.id,
      swatchId: testProduct.swatches[0].id,
      quantity: 1,
      entrySource: 'customizer',
      lensOption: 'Custom Lenses',
      customization: makeBaseCustomization({
        engraving: {
          insideEnabled: false,
          insideText: '',
          outsideEnabled: true,
          outsideText: tooLong,
          outsideColor: '#7E22CE',
          outsideFont: 'Arial',
        },
      }),
    });
    assert.equal(cartTooLong.success, false);

    const TempModel =
      mongoose.models.__StageAEngravingCheck ||
      mongoose.model(
        '__StageAEngravingCheck',
        new mongoose.Schema({ engraving: EngravingConfigSchema })
      );

    const badDoc = new TempModel({
      engraving: {
        insideEnabled: true,
        insideText: tooLong,
        outsideEnabled: false,
        outsideText: '',
        outsideColor: '#7E22CE',
        outsideFont: 'Arial',
      },
    });
    assert.ok(badDoc.validateSync(), 'Expected Mongoose validation error for 16-char insideText');

    const okDoc = new TempModel({
      engraving: {
        insideEnabled: true,
        insideText: exactMax,
        outsideEnabled: true,
        outsideText: exactMax,
        outsideColor: '#7E22CE',
        outsideFont: 'Arial',
      },
    });
    assert.equal(okDoc.validateSync(), undefined);
  });

  it('prices and snapshots legacy boolean-only engraving payloads cleanly', () => {
    const pricing = resolveServerCustomizationPricing(testProduct, {
      productId: testProduct.id,
      swatchId: testProduct.swatches[1].id, // $120
      quantity: 1,
      entrySource: 'customizer',
      customization: {
        usageId: 'single-vision',
        lensTypeId: 'clear',
        lensIndexId: '1.57-standard',
        coatingId: 'standard-uv',
        insideEngraving: true,
        outsideEngraving: false,
      },
    });

    assert.equal(pricing.unitPrice, roundCurrency(120 + ENGRAVING_INSIDE_PRICE));
    assert.equal(pricing.insideEngraving, true);
    assert.equal(pricing.outsideEngraving, false);
    assert.equal(pricing.engraving?.insideEnabled, true);
    assert.equal(pricing.engraving?.outsideEnabled, false);
    assert.ok(pricing.breakdown.some((b) => b.label === 'Inside Engraving' && b.price === ENGRAVING_INSIDE_PRICE));
    assert.ok(pricing.enhancementsSummary.includes('Inside engraving'));
  });

  it('refreshes customization breakdown when repriceCartLines detects a price change', () => {
    const productObjId = new Types.ObjectId();
    const customization = makeBaseCustomization({
      coatingId: 'standard-uv',
      coatingLabel: 'Standard Anti-Scratch UV',
      engraving: undefined,
      insideEngraving: false,
      outsideEngraving: false,
      extraAddOnIds: [],
    });

    const added = computeCartAddMutation({
      existingLines: [],
      input: {
        productId: testProduct.id,
        swatchId: testProduct.swatches[1].id,
        quantity: 1,
        entrySource: 'customizer',
        lensOption: 'Custom Lenses',
        customization,
      },
      product: testProduct,
      productObjectId: productObjId,
    });

    const repricedProduct: EyewearProduct = {
      ...testProduct,
      price: 150, // +$30 frame price increase
    };

    const repriced = repriceCartLines(
      added,
      new Map([[String(productObjId), repricedProduct]])
    );
    assert.equal(repriced[0].unitPrice, roundCurrency((added[0].unitPrice ?? 0) + 30));
    assert.equal(
      roundCurrency(
        repriced[0].customization!.breakdown.reduce((sum, b) => sum + b.price, 0)
      ),
      repriced[0].unitPrice
    );
  });
});
