import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Types } from 'mongoose';
import { ProductModel } from '@/models/Product';
import {
  adminProductUpdateSchema,
  productCustomizationSettingsInputSchema,
  productRelatedProductsConfigInputSchema,
} from '@/lib/api/adminProductSchema';
import {
  buildCustomizationCatalog,
  buildProductCustomizationPayload,
  CustomizationConfigError,
  resolveCustomizationConfiguration,
  resolveQuickSelectPackage,
} from '@/lib/api/customizationResolver';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';
import { scoreRelatedProducts } from '@/lib/api/catalogQuery';
import { toProductDto } from '@/lib/api/dto/product';
import {
  computeCartAddMutation,
  repriceCartLinesWithWarnings,
} from '@/lib/api/cartService';
import { computeOrderSnapshot } from '@/lib/api/orderService';
import {
  previewOrderWithStore,
  type PromotionPricingStore,
} from '@/lib/api/promoPricing';
import { productCustomizationKeys } from '@/hooks/useProductCustomization';
import { ProductPurchasePanel } from '@/components/pdp/ProductPurchasePanel';
import { QuickViewModal } from '@/components/ui/QuickViewModal';
import { StepLensEnhancements } from '@/components/customizer/StepLensEnhancements';
import { StepAddOnsAndReview } from '@/components/customizer/StepAddOnsAndReview';
import { RelatedProductsSection } from '@/components/pdp/RelatedProductsSection';
import { DEFAULT_PRESCRIPTION } from '@/lib/lensConfig';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { ICustomizationOption } from '@/models/CustomizationOption';
import type { EyewearProduct } from '@/types/eyewear';
import type { ICartItem } from '@/models/Cart';

const baseProduct: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0]!,
  id: 'prod-stage-f-base',
  slug: 'aurum-stage-f',
  name: 'Aurum Frame',
  sku: 'AUR-100',
  price: 120,
  stock: 25,
  status: 'active',
  shape: 'round',
  categoryTags: ['eyeglasses', 'best-sellers'],
  swatches: [
    {
      ...HOLIDAY_BEST_SELLERS[0]!.swatches[0]!,
      id: 'sw-tortoise',
      name: 'Amber Tortoise',
      priceDelta: 0,
      stock: 15,
    },
  ],
};

function cloneSeedOptions(): ICustomizationOption[] {
  return buildSeedCustomizationOptions().map((o) =>
    structuredClone(o)
  ) as ICustomizationOption[];
}

function makeCandidate(
  id: string,
  shape: EyewearProduct['shape'],
  categoryTags: string[],
  status: 'active' | 'inactive' = 'active'
): EyewearProduct {
  return {
    ...baseProduct,
    id,
    slug: `slug-${id}`,
    sku: `SKU-${id}`,
    name: `Frame ${id}`,
    shape,
    categoryTags,
    status,
  };
}

function makeProductDocFields(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'stage-f-model-test',
    sku: 'SFM-001',
    name: 'Stage F Model Test',
    brandLine: 'Lumen Studio',
    description: 'A refined frame for Stage F product customization tests.',
    price: 95,
    shape: 'round',
    material: 'acetate',
    categoryTags: ['eyeglasses'],
    status: 'active',
    stock: 10,
    swatches: [
      {
        id: 'sw-1',
        name: 'Onyx',
        hex: '#111111',
        frameColor: '#111111',
        templeColor: '#111111',
        stock: 10,
        priceDelta: 0,
      },
    ],
    specifications: {
      sizeLabel: 'Medium',
      material: 'Acetate',
      lensWidthMm: 50,
      bridgeWidthMm: 20,
      templeLengthMm: 145,
    },
    ...overrides,
  };
}

describe('Stage F — Product-Specific Customization & Related Products', () => {
  it('validates optional ProductModel fields and rejects self-reference or pin/exclude overlap', async () => {
    const legacyDoc = new ProductModel(makeProductDocFields());
    await legacyDoc.validate();
    assert.equal(legacyDoc.customizationSettings, undefined);
    assert.equal(legacyDoc.relatedProductsConfig, undefined);

    const validConfigured = new ProductModel(
      makeProductDocFields({
        slug: 'stage-f-configured',
        sku: 'SFM-002',
        customizationSettings: {
          disabledOptions: { coating: ['ar-hydrophobic'] },
          defaults: { usageCode: 'single-vision' },
        },
        relatedProductsConfig: {
          pinnedProductIds: ['other-1'],
          excludedProductIds: ['other-2'],
          fillRemaining: false,
        },
      })
    );
    await validConfigured.validate();

    const selfPinDoc = new ProductModel(
      makeProductDocFields({
        slug: 'self-pin-slug',
        sku: 'SFM-003',
        relatedProductsConfig: {
          pinnedProductIds: ['self-pin-slug'],
          fillRemaining: true,
        },
      })
    );
    await assert.rejects(() => selfPinDoc.validate(), /cannot pin itself/i);

    const selfExcludeDoc = new ProductModel(
      makeProductDocFields({
        slug: 'self-exclude-slug',
        sku: 'SFM-004',
        relatedProductsConfig: {
          excludedProductIds: ['self-exclude-slug'],
          fillRemaining: true,
        },
      })
    );
    await assert.rejects(() => selfExcludeDoc.validate(), /cannot exclude itself/i);

    const overlapDoc = new ProductModel(
      makeProductDocFields({
        slug: 'overlap-slug',
        sku: 'SFM-005',
        relatedProductsConfig: {
          pinnedProductIds: ['other-a'],
          excludedProductIds: ['other-a'],
          fillRemaining: true,
        },
      })
    );
    await assert.rejects(() => overlapDoc.validate(), /both pinned and excluded/i);
  });

  it('validates admin Zod schemas for defaults, allow/disable conflicts, overlap, and null clearing', () => {
    const defaultDisabled = productCustomizationSettingsInputSchema.safeParse({
      disabledOptions: { usage: ['progressive'] },
      defaults: { usageCode: 'progressive' },
    });
    assert.equal(defaultDisabled.success, false);

    const defaultNotAllowed = productCustomizationSettingsInputSchema.safeParse({
      allowedOptions: { 'lens-index': ['1.57-standard'] },
      defaults: { lensIndexCode: '1.67-ultra' },
    });
    assert.equal(defaultNotAllowed.success, false);

    const allowedDisabledOverlap = productCustomizationSettingsInputSchema.safeParse({
      allowedOptions: { coating: ['standard-uv', 'oil-resistant'] },
      disabledOptions: { coating: ['oil-resistant'] },
    });
    assert.equal(allowedDisabledOverlap.success, false);

    const validSettings = productCustomizationSettingsInputSchema.safeParse({
      allowedOptions: { 'lens-type': ['clear', 'bluelight'] },
      disabledOptions: { addon: ['clip-on-sun'] },
      defaults: { lensTypeCode: 'bluelight', isPolarized: false },
      recommendedUpgrades: { coatingCodes: ['oil-resistant', 'oil-resistant'] },
    });
    assert.equal(validSettings.success, true);

    const relatedOverlap = productRelatedProductsConfigInputSchema.safeParse({
      pinnedProductIds: ['prod-1'],
      excludedProductIds: ['prod-1'],
      fillRemaining: true,
    });
    assert.equal(relatedOverlap.success, false);

    const relatedDedup = productRelatedProductsConfigInputSchema.safeParse({
      pinnedProductIds: ['prod-a', 'prod-b', 'prod-a'],
      excludedProductIds: ['prod-c', 'prod-c'],
      fillRemaining: false,
    });
    assert.equal(relatedDedup.success, true);
    if (relatedDedup.success) {
      assert.deepEqual(relatedDedup.data.pinnedProductIds, ['prod-a', 'prod-b']);
      assert.deepEqual(relatedDedup.data.excludedProductIds, ['prod-c']);
      assert.equal(relatedDedup.data.fillRemaining, false);
    }

    const clearPatch = adminProductUpdateSchema.safeParse({
      customizationSettings: null,
      relatedProductsConfig: null,
    });
    assert.equal(clearPatch.success, true);
  });

  it('enforces product-specific disabledOptions, allowedOptions, polarization, quick-select, and filtered defaults/recommendations', () => {
    const options = cloneSeedOptions().map((o) =>
      o.group === 'addon' && o.code === 'premium-care-kit'
        ? { ...o, isActive: false }
        : o
    );
    const catalog = buildCustomizationCatalog(options, { version: 5 });

    // Unconfigured product sees all global active options identically to Stage E.
    const defaultPayload = buildProductCustomizationPayload(catalog, baseProduct);
    assert.ok(defaultPayload.groups.coating.length >= 4);
    assert.equal(defaultPayload.groups.polarization.length, 1);
    assert.equal(defaultPayload.defaults, undefined);
    assert.equal(defaultPayload.recommendedUpgrades, undefined);

    // Configured product restricts groups, disables polarization & quick-select, sets defaults & recommendations.
    const restrictedProduct: EyewearProduct = {
      ...baseProduct,
      customizationSettings: {
        allowedOptions: {
          'lens-index': ['1.57-standard', '1.61-high'],
        },
        disabledOptions: {
          coating: ['id-guard-ar'],
          polarization: ['polarized-upgrade'],
          'quick-select': ['transitions'],
          addon: ['clip-on-sun'],
        },
        defaults: {
          quickSelectCode: 'blokz-blue',
          usageCode: 'single-vision',
          lensTypeCode: 'sunglasses',
          lensIndexCode: '1.67-ultra', // excluded by allowedOptions -> must be filtered out
          coatingCode: 'id-guard-ar', // disabled -> must be filtered out
          isPolarized: true, // polarization disabled -> must be filtered out
        },
        recommendedUpgrades: {
          quickSelectCodes: ['blokz-blue', 'transitions'], // second disabled -> filtered
          lensTypeCodes: ['bluelight'],
          lensIndexCodes: ['1.61-high', '1.67-ultra'], // second not allowed -> filtered
          coatingCodes: ['ar-hydrophobic', 'id-guard-ar'], // second disabled -> filtered
          addonCodes: ['clip-on-sun', 'premium-care-kit'], // disabled + inactive -> empty
        },
      },
    };

    const restrictedPayload = buildProductCustomizationPayload(catalog, restrictedProduct);
    assert.deepEqual(
      restrictedPayload.groups.lensIndex.map((i) => i.code),
      ['1.57-standard', '1.61-high']
    );
    assert.equal(restrictedPayload.groups.polarization.length, 0);
    assert.equal(
      restrictedPayload.groups.quickSelect.some((q) => q.code === 'transitions'),
      false
    );
    assert.equal(
      restrictedPayload.groups.addon.some((a) => a.code === 'clip-on-sun'),
      false
    );

    assert.deepEqual(restrictedPayload.defaults, {
      quickSelectCode: 'blokz-blue',
      usageCode: 'single-vision',
      lensTypeCode: 'sunglasses',
    });
    assert.deepEqual(restrictedPayload.recommendedUpgrades, {
      quickSelectCodes: ['blokz-blue'],
      lensTypeCodes: ['bluelight'],
      lensIndexCodes: ['1.61-high'],
      coatingCodes: ['ar-hydrophobic'],
    });

    // Direct resolver rejects allowlist-excluded index with OPTION_OUT_OF_SCOPE.
    assert.throws(
      () =>
        resolveCustomizationConfiguration(catalog, restrictedProduct, {
          swatchId: restrictedProduct.swatches[0]!.id,
          usageCode: 'single-vision',
          lensTypeCode: 'clear',
          lensIndexCode: '1.67-ultra',
          coatingCode: 'standard-uv',
          isPolarized: false,
        }),
      (err: unknown) =>
        err instanceof CustomizationConfigError && err.code === 'OPTION_OUT_OF_SCOPE'
    );

    // Direct resolver rejects disabled polarization with OPTION_OUT_OF_SCOPE.
    assert.throws(
      () =>
        resolveCustomizationConfiguration(catalog, restrictedProduct, {
          swatchId: restrictedProduct.swatches[0]!.id,
          usageCode: 'single-vision',
          lensTypeCode: 'sunglasses',
          lensIndexCode: '1.61-high',
          coatingCode: 'standard-uv',
          isPolarized: true,
        }),
      (err: unknown) =>
        err instanceof CustomizationConfigError && err.code === 'OPTION_OUT_OF_SCOPE'
    );

    // Quick-select resolver rejects disabled quick-select package.
    assert.throws(
      () =>
        resolveQuickSelectPackage(catalog, 'transitions', {
          id: restrictedProduct.id,
          slug: restrictedProduct.slug,
          categoryTags: restrictedProduct.categoryTags,
          customizationSettings: restrictedProduct.customizationSettings,
        }),
      (err: unknown) =>
        err instanceof CustomizationConfigError && err.code === 'OPTION_OUT_OF_SCOPE'
    );
  });

  it('resolves related products with pinned priority, exclusions, self/inactive/duplicate guards, and fillRemaining fallback', () => {
    const cShape = makeCandidate('c-shape', 'round', ['sunglasses']); // +3
    const cShapeTag = makeCandidate('c-shape-tag', 'round', ['eyeglasses']); // +4
    const cTag = makeCandidate('c-tag', 'square', ['eyeglasses']); // +1
    const cOther = makeCandidate('c-other', 'aviator', ['sunglasses']); // 0
    const cInactive = makeCandidate('c-inactive', 'round', ['eyeglasses'], 'inactive');

    const candidates = [cOther, cTag, cShape, cShapeTag, cInactive, baseProduct];

    // Unconfigured: exact automatic scoring (shape +3, shared tag +1).
    const auto = scoreRelatedProducts(baseProduct, candidates, 4);
    assert.deepEqual(
      auto.map((p) => p.id),
      ['c-shape-tag', 'c-shape', 'c-tag', 'c-other']
    );

    // Pinned order + exclusions + self + inactive + duplicates + missing + fillRemaining: true.
    const configuredFill: EyewearProduct = {
      ...baseProduct,
      relatedProductsConfig: {
        pinnedProductIds: [
          'missing-id',
          baseProduct.id,
          baseProduct.slug,
          'c-inactive',
          'c-other',
          'c-other',
          'c-tag',
        ],
        excludedProductIds: ['c-shape-tag'],
        fillRemaining: true,
      },
    };
    const filled = scoreRelatedProducts(configuredFill, candidates, 4);
    assert.deepEqual(
      filled.map((p) => p.id),
      ['c-other', 'c-tag', 'c-shape']
    );

    // fillRemaining: false returns only valid pinned products.
    const manualOnly: EyewearProduct = {
      ...baseProduct,
      relatedProductsConfig: {
        pinnedProductIds: ['c-other'],
        excludedProductIds: [],
        fillRemaining: false,
      },
    };
    assert.deepEqual(
      scoreRelatedProducts(manualOnly, candidates, 4).map((p) => p.id),
      ['c-other']
    );

    // fillRemaining: false with no valid pins returns empty array.
    const emptyManual: EyewearProduct = {
      ...baseProduct,
      relatedProductsConfig: {
        pinnedProductIds: ['c-inactive'],
        fillRemaining: false,
      },
    };
    assert.deepEqual(scoreRelatedProducts(emptyManual, candidates, 4), []);
  });

  it('blocks product-disabled options across cart add, cart repricing warnings, promo preview, and checkout snapshot', async () => {
    const catalog = buildCustomizationCatalog(cloneSeedOptions(), { version: 7 });
    const productObjId = new Types.ObjectId();

    const lineInput = {
      productId: baseProduct.id,
      swatchId: baseProduct.swatches[0]!.id,
      quantity: 1,
      entrySource: 'customizer' as const,
      lensOption: 'Custom Lenses',
      customization: {
        configKey: 'stage-f-line',
        usageId: 'single-vision',
        usageLabel: 'Single Vision',
        lensTypeId: 'sunglasses',
        lensTypeLabel: 'Polarized Sunglasses',
        lensIndexId: '1.61-high',
        lensIndexLabel: '1.61 High-Index',
        coatingId: 'standard-uv',
        coatingLabel: 'Standard Anti-Scratch UV',
        isPolarized: true,
        prescriptionSummary: 'OD -1.00 / OS -1.00',
        enhancementsSummary: [],
        breakdown: [],
      },
    };

    // Valid before product restriction.
    const cartLines: ICartItem[] = computeCartAddMutation({
      existingLines: [],
      input: lineInput,
      product: baseProduct,
      productObjectId: productObjId,
      catalog,
    });
    assert.equal(cartLines.length, 1);

    // Admin disables polarization on this specific product.
    const updatedProduct: EyewearProduct = {
      ...baseProduct,
      customizationSettings: {
        disabledOptions: {
          polarization: ['polarized-upgrade'],
          'quick-select': ['blokz-blue'],
        },
      },
    };

    // New customizer add fails closed.
    assert.throws(
      () =>
        computeCartAddMutation({
          existingLines: [],
          input: lineInput,
          product: updatedProduct,
          productObjectId: productObjId,
          catalog,
        }),
      (err: unknown) =>
        err instanceof CustomizationConfigError && err.code === 'OPTION_OUT_OF_SCOPE'
    );

    // New quick-select add fails closed.
    assert.throws(
      () =>
        computeCartAddMutation({
          existingLines: [],
          input: {
            productId: updatedProduct.id,
            swatchId: updatedProduct.swatches[0]!.id,
            quantity: 1,
            entrySource: 'quick-view',
            quickViewOptionId: 'blokz-blue',
            lensOption: 'Blokz® Blue Light Blocking',
          },
          product: updatedProduct,
          productObjectId: productObjId,
          catalog,
        }),
      (err: unknown) =>
        err instanceof CustomizationConfigError && err.code === 'OPTION_OUT_OF_SCOPE'
    );

    // Repricing the existing cart line surfaces an explicit blocking warning.
    const repriced = repriceCartLinesWithWarnings(
      cartLines,
      new Map([[String(productObjId), updatedProduct]]),
      catalog
    );
    assert.equal(repriced.items.length, 1);
    const warning = Array.from(repriced.warningsByLineKey.values())[0];
    assert.ok(warning);
    assert.equal(warning.code, 'OPTION_OUT_OF_SCOPE');

    // Promo preview rejects disabled option.
    const store: PromotionPricingStore = {
      findProductsByIds: async (ids) =>
        ids.includes(updatedProduct.id)
          ? new Map([[updatedProduct.id, updatedProduct]])
          : new Map(),
      findPromotionByCode: async () => null,
      hasUserPriorOrder: async () => false,
      loadCustomizationCatalog: async () => catalog,
    };
    const previewResult = await previewOrderWithStore(
      {
        items: [
          {
            productId: updatedProduct.id,
            swatchId: updatedProduct.swatches[0]!.id,
            quantity: 1,
            entrySource: 'customizer',
            customization: {
              usageId: 'single-vision',
              lensTypeId: 'sunglasses',
              lensIndexId: '1.61-high',
              coatingId: 'standard-uv',
              isPolarized: true,
            },
          },
        ],
        shippingMethodId: 'standard',
      },
      null,
      store
    );
    assert.equal(previewResult.items.length, 0);
    assert.equal(previewResult.stockValidation.valid, false);
    assert.equal(previewResult.stockValidation.errors.length, 1);
    assert.match(previewResult.stockValidation.errors[0]!, /Polarized|not available|disabled/i);

    // Checkout snapshot rejects disabled option.
    assert.throws(
      () =>
        computeOrderSnapshot({
          owner: { type: 'guest', guestSessionId: 'guest-stage-f' },
          cartItems: cartLines,
          productsByObjectId: new Map([[String(productObjId), updatedProduct]]),
          promoRecord: null,
          hasPriorOrder: false,
          catalog,
          input: {
            contact: {
              email: 'buyer@example.com',
              firstName: 'Jordan',
              lastName: 'Lee',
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
            payment: { method: 'card', cardLast4: '4242' },
            billingAddress: { sameAsShipping: true },
          },
        }),
      (err: unknown) =>
        err instanceof CustomizationConfigError && err.code === 'OPTION_OUT_OF_SCOPE'
    );
  });

  it('sanitizes DTOs and renders Recommended badges & empty RelatedProductsSection cleanly', () => {
    const bareDto = toProductDto({
      _id: new Types.ObjectId(),
      slug: 'bare-frame',
      sku: 'BAR-1',
      name: 'Bare Frame',
      brandLine: 'Lumen',
      description: 'Clean minimal test frame.',
      price: 89,
      shape: 'round',
      material: 'acetate',
      lensType: 'clear',
      deliveryNote: 'Free standard shipping',
      images: [],
      features: [],
      categoryTags: ['eyeglasses'],
      status: 'active',
      stock: 5,
      swatches: baseProduct.swatches,
      specifications: {
        sizeLabel: 'Medium',
        material: 'Acetate',
        lensWidthMm: 50,
        bridgeWidthMm: 20,
        templeLengthMm: 145,
      },
      rating: 4.8,
      reviewCount: 12,
    } as Parameters<typeof toProductDto>[0]);
    assert.equal(bareDto.customizationSettings, undefined);
    assert.equal(bareDto.relatedProductsConfig, undefined);

    const configuredProduct: EyewearProduct = {
      ...baseProduct,
      customizationSettings: {
        defaults: { quickSelectCode: 'blokz-blue' },
        recommendedUpgrades: {
          quickSelectCodes: ['blokz-blue'],
          lensTypeCodes: ['bluelight'],
          lensIndexCodes: ['1.61-high'],
          coatingCodes: ['ar-hydrophobic'],
          addonCodes: ['clip-on-sun'],
        },
      },
    };
    const catalog = buildCustomizationCatalog(cloneSeedOptions(), { version: 9 });
    const payload = buildProductCustomizationPayload(catalog, configuredProduct);

    // PDP renders Recommended badge without removing admin badge.
    const pdpHtml = renderToStaticMarkup(
      React.createElement(ProductPurchasePanel, {
        product: configuredProduct,
        selectedSwatch: configuredProduct.swatches[0]!,
        onSelectSwatch: () => {},
        lensOptions: payload.groups.quickSelect,
        selectedLens: payload.groups.quickSelect.find((o) => o.code === 'blokz-blue')!,
        onSelectLens: () => {},
        isFavorite: false,
        onToggleFavorite: () => {},
        onAddToBag: () => {},
        onStartCustomizer: () => {},
        totalReviewsCount: 4,
        recommendedCodes: payload.recommendedUpgrades?.quickSelectCodes,
      })
    );
    assert.match(pdpHtml, /Recommended/);

    // Quick View renders Recommended badge from query cache.
    const qc = new QueryClient();
    qc.setQueryData(productCustomizationKeys.bySlug(configuredProduct.slug), payload);
    const qvHtml = renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: qc },
        React.createElement(QuickViewModal, {
          product: configuredProduct,
          initialSwatch: configuredProduct.swatches[0]!,
          onClose: () => {},
          onAddToCart: () => {},
        })
      )
    );
    assert.match(qvHtml, /Recommended/);

    // Customizer lens step renders Recommended badge.
    const lensHtml = renderToStaticMarkup(
      React.createElement(StepLensEnhancements, {
        lensTypeOptions: payload.groups.lensType,
        compatibleIndexes: payload.groups.lensIndex,
        compatibleCoatings: payload.groups.coating,
        polarizationOption: payload.groups.polarization[0] ?? null,
        prescription: DEFAULT_PRESCRIPTION,
        selectedLensTypeCode: 'bluelight',
        selectedTintColor: '',
        isPolarized: false,
        selectedIndexCode: '1.61-high',
        selectedCoatingCode: 'oil-resistant',
        onSelectLensType: () => {},
        onSelectTintColor: () => {},
        onTogglePolarized: () => {},
        onSelectIndex: () => {},
        onSelectCoating: () => {},
        onContinue: () => {},
        recommendedLensTypeCodes: payload.recommendedUpgrades?.lensTypeCodes,
        recommendedIndexCodes: payload.recommendedUpgrades?.lensIndexCodes,
        recommendedCoatingCodes: payload.recommendedUpgrades?.coatingCodes,
      })
    );
    assert.match(lensHtml, /Recommended/);

    // Customizer add-ons step renders Recommended badge.
    const addonHtml = renderToStaticMarkup(
      React.createElement(StepAddOnsAndReview, {
        product: configuredProduct,
        selectedSwatch: configuredProduct.swatches[0]!,
        insideEngravingOption: null,
        outsideEngravingOption: null,
        addonOptions: payload.groups.addon,
        engraving: {
          insideEnabled: false,
          insideText: '',
          outsideEnabled: false,
          outsideText: '',
          outsideColor: '#7E22CE',
          outsideFont: 'Arial',
        },
        selectedExtraAddOns: [],
        onChangeEngraving: () => {},
        onToggleExtraAddOn: () => {},
        summaryRows: [],
        breakdown: [{ label: 'Frame', price: 120 }],
        unitPrice: 120,
        quantity: 1,
        onJumpToStep: () => {},
        onAddToBag: () => {},
        recommendedAddonCodes: payload.recommendedUpgrades?.addonCodes,
      })
    );
    assert.match(addonHtml, /Recommended/);

    // RelatedProductsSection renders nothing when list is empty.
    const emptyRelatedHtml = renderToStaticMarkup(
      React.createElement(RelatedProductsSection, {
        products: [],
        favorites: [],
        onToggleFavorite: () => {},
        onOpenQuickView: () => {},
        onAddToCart: () => {},
        shopAllHref: '/collections/eyeglasses',
      })
    );
    assert.equal(emptyRelatedHtml, '');

    // Verify client cache invalidation hook includes product-customization key.
    const hooksSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/hooks/useAdminProducts.ts'),
      'utf8'
    );
    assert.match(hooksSrc, /product-customization/);
  });
});
