import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Types } from 'mongoose';
import {
  buildCustomizationCatalog,
  buildProductCustomizationPayload,
} from '@/lib/api/customizationResolver';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';
import {
  buildUsageComparisonRows,
  filterCompatibleAddOns,
  filterCompatibleOptions,
  formatOptionAddPrice,
  formatQuickViewOptionLabel,
  getEngravingOption,
  getPolarizationOption,
  getRecommendedHighIndexCode,
  isOptionCompatibleWithContext,
  normalizeEngravingForOptions,
  safeHexColor,
  serializePrescriptionKeyForUsage,
  type ProductCustomizationCatalog,
} from '@/lib/productCustomizationShared';
import { applyAddToCartState } from '@/lib/cartStock';
import { serializeCartItemToAddInput } from '@/lib/cartShared';
import { serializeCartItemsForPreview } from '@/lib/promoShared';
import { toCartItemDto } from '@/lib/api/dto/cart';
import {
  previewOrderWithStore,
  type PromotionPricingStore,
} from '@/lib/api/promoPricing';
import { computeCartAddMutation } from '@/lib/api/cartService';
import { computeOrderSnapshot } from '@/lib/api/orderService';
import { productCustomizationKeys } from '@/hooks/useProductCustomization';
import { ProductPurchasePanel } from '@/components/pdp/ProductPurchasePanel';
import { QuickViewModal } from '@/components/ui/QuickViewModal';
import { LensCustomizerFlow } from '@/components/customizer/LensCustomizerFlow';
import { StepUsageSelector } from '@/components/customizer/StepUsageSelector';
import { StepPrescriptionForm } from '@/components/customizer/StepPrescriptionForm';
import { StepLensEnhancements } from '@/components/customizer/StepLensEnhancements';
import { StepAddOnsAndReview } from '@/components/customizer/StepAddOnsAndReview';
import { DEFAULT_PRESCRIPTION, validatePrescription } from '@/lib/lensConfig';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { ICartItem } from '@/models/Cart';
import type { EyewearProduct, PrescriptionData } from '@/types/eyewear';
import type { ICustomizationOption } from '@/models/CustomizationOption';

const STOREFRONT_COMPONENTS = [
  'src/components/pdp/ProductDetailPageClient.tsx',
  'src/components/pdp/ProductPurchasePanel.tsx',
  'src/components/ui/QuickViewModal.tsx',
  'src/components/customizer/LensCustomizerFlow.tsx',
  'src/components/customizer/StepUsageSelector.tsx',
  'src/components/customizer/StepPrescriptionForm.tsx',
  'src/components/customizer/StepLensEnhancements.tsx',
  'src/components/customizer/StepAddOnsAndReview.tsx',
  'src/components/customizer/CustomizerSidebarSummary.tsx',
];

const FORBIDDEN_HARDCODED_IMPORTS = [
  'LENS_TYPE_OPTIONS',
  'LENS_INDEX_OPTIONS',
  'LENS_COATING_OPTIONS',
  'USAGE_OPTIONS',
  'EXTRA_ADD_ONS',
  'ENGRAVING_COLORS',
  'ENGRAVING_FONTS',
  'ENGRAVING_INSIDE_PRICE',
  'ENGRAVING_OUTSIDE_PRICE',
  'LENS_PACKAGE_OPTIONS',
  'QUICK_VIEW_LENS_OPTIONS',
  'QUICK_SELECT_OPTION_IDS',
  'USAGE_COMPARISON_ROWS',
  'getCompatibleCoatings',
  'getCompatibleIndexes',
  'getLensPolarizedUpcharge',
];

const testProduct: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0]!,
  id: 'prod-stage-e-db',
  slug: 'solstice-stage-e',
  name: 'Solstice DB',
  price: 100,
  stock: 20,
  status: 'active',
  categoryTags: ['eyeglasses', 'best-sellers'],
  swatches: [
    {
      ...HOLIDAY_BEST_SELLERS[0]!.swatches[0]!,
      id: 'sw-black',
      name: 'Matte Black',
      priceDelta: 10,
      stock: 10,
    },
  ],
};

function cloneSeedOptions(): ICustomizationOption[] {
  return buildSeedCustomizationOptions().map((o) =>
    structuredClone(o)
  ) as ICustomizationOption[];
}

function makeCatalogAndPayload(
  options: ICustomizationOption[],
  version = 1
): {
  catalog: ReturnType<typeof buildCustomizationCatalog>;
  payload: ProductCustomizationCatalog;
} {
  const catalog = buildCustomizationCatalog(options, { version });
  const payload = buildProductCustomizationPayload(catalog, testProduct);
  return { catalog, payload };
}

describe('Stage E — Storefront Database Integration', () => {
  it('ensures no migrated storefront component imports hardcoded option lists', () => {
    for (const relPath of STOREFRONT_COMPONENTS) {
      const fullPath = path.join(process.cwd(), relPath);
      const source = fs.readFileSync(fullPath, 'utf8');
      for (const forbidden of FORBIDDEN_HARDCODED_IMPORTS) {
        const re = new RegExp(`\\b${forbidden}\\b`);
        assert.equal(
          re.test(source),
          false,
          `Expected ${relPath} NOT to reference hardcoded "${forbidden}"`
        );
      }
    }
  });

  it('filters compatibility, polarization, engraving, add-ons, and hex colors safely', () => {
    const options = cloneSeedOptions();
    const { payload } = makeCatalogAndPayload(options);

    // All 8 groups are present in the serialized product customization payload.
    assert.ok(payload.groups.usage.length >= 8);
    assert.ok(payload.groups.lensType.length >= 7);
    assert.ok(payload.groups.lensIndex.length >= 4);
    assert.ok(payload.groups.coating.length >= 4);
    assert.equal(payload.groups.polarization.length, 1);
    assert.ok(payload.groups.addon.length >= 2);
    assert.equal(payload.groups.engraving.length, 2);
    assert.ok(payload.groups.quickSelect.length >= 4);

    // Compatibility: id-guard allows only id-guard-ar coating.
    const idGuardCoatings = filterCompatibleOptions(payload.groups.coating, {
      lensTypeCode: 'id-guard',
    });
    assert.deepEqual(
      idGuardCoatings.map((c) => c.code),
      ['id-guard-ar']
    );

    const clearCoatings = filterCompatibleOptions(payload.groups.coating, {
      lensTypeCode: 'clear',
    });
    assert.equal(
      clearCoatings.some((c) => c.code === 'id-guard-ar'),
      false
    );

    // Add-ons: clip-on-sun excluded for sunglasses.
    const sunAddons = filterCompatibleAddOns(payload.groups.addon, {
      lensTypeCode: 'sunglasses',
    });
    assert.equal(
      sunAddons.some((a) => a.code === 'clip-on-sun'),
      false
    );

    // Polarization fails closed when deactivated.
    const withoutPolarized = options.map((o) =>
      o.group === 'polarization' && o.code === 'polarized-upgrade'
        ? { ...o, isActive: false }
        : o
    );
    const { payload: noPolPayload } = makeCatalogAndPayload(withoutPolarized);
    assert.equal(getPolarizationOption(noPolPayload, { lensTypeCode: 'sunglasses' }), null);

    // Engraving normalization respects DB maxChars/fonts/colors.
    const insideOpt = getEngravingOption(payload, 'inside');
    const outsideOpt = getEngravingOption(payload, 'outside');
    const normalized = normalizeEngravingForOptions(
      {
        insideEnabled: true,
        insideText: '12345678901234567890',
        outsideEnabled: true,
        outsideText: 'ABCDEFGHIJKLMNOPQRST',
        outsideColor: '#NOTVALID',
        outsideFont: 'Script',
      },
      insideOpt,
      outsideOpt
    );
    assert.ok(normalized);
    assert.equal(normalized.insideText.length, 15);
    assert.equal(normalized.outsideText.length, 15);
    assert.match(normalized.outsideColor, /^#[0-9A-Fa-f]{6}$/);

    // High-index recommendation & dynamic comparison rows.
    const strongRx: PrescriptionData = {
      ...DEFAULT_PRESCRIPTION,
      method: 'manual',
      od: { sph: '-5.50', cyl: '0.00', axis: '', add: 'None' },
      os: { sph: '-5.25', cyl: '0.00', axis: '', add: 'None' },
    };
    assert.equal(
      getRecommendedHighIndexCode(strongRx, payload.groups.lensIndex),
      '1.67-ultra'
    );

    const rows = buildUsageComparisonRows(payload.groups.usage);
    const startingRow = rows.find((r) => r.metric === 'Starting Add-On');
    assert.ok(startingRow);
    assert.equal(startingRow.single, 'Included ($0)');
    assert.match(startingRow.progressive, /^\+\$/);

    // Dynamic usage validation & prescription key.
    assert.equal(
      validatePrescription(DEFAULT_PRESCRIPTION, 'custom-plano', {
        requiresRx: false,
        requiresAdd: false,
      }).valid,
      true
    );
    assert.equal(
      serializePrescriptionKeyForUsage(DEFAULT_PRESCRIPTION, {
        requiresRx: false,
        requiresAdd: false,
      }),
      'non-rx'
    );

    // Unsafe CSS color strings are rejected.
    assert.equal(safeHexColor('javascript:alert(1)'), '#64748B');
    assert.equal(safeHexColor('#054A50'), '#054A50');

    // Incompatible option check works for explicit rules.
    assert.equal(
      isOptionCompatibleWithContext(
        {
          ...payload.groups.addon[0]!,
          compatibility: { excludedUsageCodes: ['non-prescription'] },
        },
        { usageCode: 'non-prescription' }
      ),
      false
    );
  });

  it('preserves quickViewOptionId end-to-end for renamed and brand-new DB quick-select packages', () => {
    const options = cloneSeedOptions();
    // Rename existing option and add a brand-new quick-select option.
    const modified = options.map((o) =>
      o.group === 'quick-select' && o.code === 'blue-light'
        ? { ...o, name: 'Studio Screen Guard', priceAdd: 29, config: { ...o.config, pdpLabel: 'Studio Screen Guard' } }
        : o
    );
    modified.push({
      group: 'quick-select',
      code: 'driving-amber',
      name: 'Driving Amber Pro',
      description: 'Contrast-boosting tint for dawn/dusk driving',
      badge: 'New',
      priceAdd: 44,
      isActive: true,
      displayOrder: 90,
      scopeType: 'global',
      categoryTags: [],
      productIds: [],
      config: {
        pdpLabel: 'Driving Amber Pro',
        subtitle: 'Contrast tint for driving',
        tint: 'transition-amber',
        showInQuickView: true,
      },
      compatibility: {},
    } as ICustomizationOption);

    const { catalog, payload } = makeCatalogAndPayload(modified, 2);
    const customQuick = payload.groups.quickSelect.find((o) => o.code === 'driving-amber')!;
    assert.ok(customQuick);

    const addState = applyAddToCartState([], {
      product: testProduct,
      swatch: testProduct.swatches[0]!,
      lensOption: formatQuickViewOptionLabel(customQuick),
      quickViewOptionId: customQuick.code,
      quantity: 1,
      unitPrice: 110 + customQuick.priceAdd,
    });
    assert.equal(addState.added, true);
    assert.equal(addState.items[0]!.quickViewOptionId, 'driving-amber');

    const addInput = serializeCartItemToAddInput(addState.items[0]!);
    assert.equal(addInput.entrySource, 'quick-view');
    assert.equal(addInput.quickViewOptionId, 'driving-amber');

    const previewItems = serializeCartItemsForPreview(addState.items);
    assert.equal(previewItems[0]!.entrySource, 'quick-view');
    assert.equal(previewItems[0]!.quickViewOptionId, 'driving-amber');

    // DTO round-trip preserves quickViewOptionId.
    const productObjId = new Types.ObjectId();
    const cartLines: ICartItem[] = computeCartAddMutation({
      existingLines: [],
      input: addInput,
      product: testProduct,
      productObjectId: productObjId,
      catalog,
    });
    assert.equal(cartLines[0]!.unitPrice, 154); // $100 + $10 delta + $44 DB priceAdd
    assert.equal(cartLines[0]!.quickViewOptionId, 'driving-amber');

    const dto = toCartItemDto(cartLines[0]!, {
      ...testProduct,
      _id: productObjId,
      slug: testProduct.slug,
    } as unknown as Parameters<typeof toCartItemDto>[1]);
    assert.ok(dto);
    assert.equal(dto.quickViewOptionId, 'driving-amber');
  });

  it('propagates admin price and deactivation updates across storefront, preview, and checkout', async () => {
    const updatedOptions = cloneSeedOptions().map((o) => {
      if (o.group === 'polarization' && o.code === 'polarized-upgrade') {
        return { ...o, priceAdd: 19 };
      }
      if (o.group === 'lens-type' && o.code === 'sunglasses') {
        return { ...o, priceAdd: 35 };
      }
      if (o.group === 'addon' && o.code === 'clip-on-sun') {
        return { ...o, isActive: false };
      }
      return o;
    });

    const { catalog, payload } = makeCatalogAndPayload(updatedOptions, 3);
    assert.equal(getPolarizationOption(payload, { lensTypeCode: 'sunglasses' })?.priceAdd, 19);
    assert.equal(
      payload.groups.addon.some((a) => a.code === 'clip-on-sun'),
      false
    );

    const store: PromotionPricingStore = {
      findProductsByIds: async (ids) =>
        ids.includes(testProduct.id) ? new Map([[testProduct.id, testProduct]]) : new Map(),
      findPromotionByCode: async () => null,
      hasUserPriorOrder: async () => false,
      loadCustomizationCatalog: async () => catalog,
    };

    const preview = await previewOrderWithStore(
      {
        items: [
          {
            productId: testProduct.id,
            swatchId: testProduct.swatches[0]!.id,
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

    // $100 frame + $10 swatch delta + $35 sunglasses + $19 polarized + $19.95 1.61-high = $183.95
    assert.equal(preview.items[0]!.unitPrice, 183.95);

    const productObjId = new Types.ObjectId();
    const lines = computeCartAddMutation({
      existingLines: [],
      input: {
        productId: testProduct.id,
        swatchId: testProduct.swatches[0]!.id,
        quantity: 1,
        entrySource: 'customizer',
        lensOption: 'Custom Lenses',
        customization: {
          configKey: 'stage-e-checkout-check',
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
      },
      product: testProduct,
      productObjectId: productObjId,
      catalog,
    });

    const snapshot = computeOrderSnapshot({
      owner: { type: 'guest', guestSessionId: 'guest-stage-e' },
      cartItems: lines,
      productsByObjectId: new Map([[String(productObjId), testProduct]]),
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
    });
    assert.equal(snapshot.items[0]!.unitPrice, 183.95);

    // Deactivated add-on fails closed in cart add mutation.
    assert.throws(() =>
      computeCartAddMutation({
        existingLines: [],
        input: {
          productId: testProduct.id,
          swatchId: testProduct.swatches[0]!.id,
          quantity: 1,
          entrySource: 'customizer',
          lensOption: 'Custom Lenses',
          customization: {
            configKey: 'stage-e-deactivated-addon',
            usageId: 'single-vision',
            usageLabel: 'Single Vision',
            lensTypeId: 'clear',
            lensTypeLabel: 'Clear',
            lensIndexId: '1.57-standard',
            lensIndexLabel: '1.57 Mid-Index',
            coatingId: 'standard-uv',
            coatingLabel: 'Standard',
            extraAddOnIds: ['clip-on-sun'],
            prescriptionSummary: 'OD 0.00 / OS 0.00',
            enhancementsSummary: [],
            breakdown: [],
          },
        },
        product: testProduct,
        productObjectId: productObjId,
        catalog,
      })
    );
  });

  it('renders loading, error, and dynamic DB states cleanly across PDP, Quick View, and Customizer', () => {
    const { payload } = makeCatalogAndPayload(cloneSeedOptions());
    const qc = new QueryClient();
    qc.setQueryData(productCustomizationKeys.bySlug(testProduct.slug), payload);

    // PDP error state disables actions and never falls back to hardcoded pricing.
    const pdpErrorHtml = renderToStaticMarkup(
      React.createElement(ProductPurchasePanel, {
        product: testProduct,
        selectedSwatch: testProduct.swatches[0]!,
        onSelectSwatch: () => {},
        lensOptions: [],
        selectedLens: null,
        onSelectLens: () => {},
        customizationError: 'Configuration unavailable',
        onRetryCustomization: () => {},
        isFavorite: false,
        onToggleFavorite: () => {},
        onAddToBag: () => {},
        onStartCustomizer: () => {},
        totalReviewsCount: 3,
      })
    );
    assert.match(pdpErrorHtml, /Configuration unavailable/);
    assert.match(pdpErrorHtml, /Lens Builder Unavailable/);

    // Quick View renders DB options from query cache.
    const qvHtml = renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: qc },
        React.createElement(QuickViewModal, {
          product: testProduct,
          initialSwatch: testProduct.swatches[0]!,
          onClose: () => {},
          onAddToCart: () => {},
        })
      )
    );
    assert.match(qvHtml, /Standard Clear Lenses \(Included\)/);
    assert.match(qvHtml, /Blokz® Blue Light Blocking \(\+\$16\.95\)/);
    assert.match(qvHtml, /Transitions® Gen S™ \(\+\$49\.00\)/);
    assert.doesNotMatch(qvHtml, /\(Included\)\s*\(Included\)/);
    assert.doesNotMatch(qvHtml, /\(\+\$\d+\.\d{2}\)\s*\(\+\$\d+\.\d{2}\)/);

    // Customizer error state fails closed with Retry & Return to Frame.
    const customizerErrHtml = renderToStaticMarkup(
      React.createElement(LensCustomizerFlow, {
        product: testProduct,
        selectedSwatch: testProduct.swatches[0]!,
        onSelectSwatch: () => {},
        customization: null,
        customizationError: 'Catalog unavailable',
        onRetryCustomization: () => {},
        onBackToFrame: () => {},
        onCompleteCustomization: () => {},
      })
    );
    assert.match(customizerErrHtml, /Lens Builder Temporarily Unavailable/);
    assert.match(customizerErrHtml, /Try Again/);

    // All 4 step components render cleanly against DB payload.
    const usageHtml = renderToStaticMarkup(
      React.createElement(StepUsageSelector, {
        usageOptions: payload.groups.usage,
        selectedUsageCode: payload.groups.usage[0]!.code,
        onSelectUsage: () => {},
        onContinue: () => {},
      })
    );
    assert.match(usageHtml, /How will you use your glasses\?/);

    const rxHtml = renderToStaticMarkup(
      React.createElement(StepPrescriptionForm, {
        selectedUsage: payload.groups.usage[0]!,
        prescription: DEFAULT_PRESCRIPTION,
        onChangePrescription: () => {},
        onSwitchToSingleVision: () => {},
        onContinue: () => {},
      })
    );
    assert.match(rxHtml, /How would you like to provide your prescription\?/);

    const lensHtml = renderToStaticMarkup(
      React.createElement(StepLensEnhancements, {
        lensTypeOptions: payload.groups.lensType,
        compatibleIndexes: payload.groups.lensIndex,
        compatibleCoatings: payload.groups.coating,
        polarizationOption: payload.groups.polarization[0]!,
        prescription: DEFAULT_PRESCRIPTION,
        selectedLensTypeCode: 'sunglasses',
        selectedTintColor: 'Classic G-15 Green',
        isPolarized: true,
        selectedIndexCode: '1.61-high',
        selectedCoatingCode: 'standard-uv',
        onSelectLensType: () => {},
        onSelectTintColor: () => {},
        onTogglePolarized: () => {},
        onSelectIndex: () => {},
        onSelectCoating: () => {},
        onContinue: () => {},
      })
    );
    assert.match(lensHtml, /Polarized/);
    assert.match(
      lensHtml,
      new RegExp(formatOptionAddPrice(payload.groups.polarization[0]!.priceAdd).replace('$', '\\$').replace('+', '\\+'))
    );

    const addonsHtml = renderToStaticMarkup(
      React.createElement(StepAddOnsAndReview, {
        product: testProduct,
        selectedSwatch: testProduct.swatches[0]!,
        insideEngravingOption: getEngravingOption(payload, 'inside'),
        outsideEngravingOption: getEngravingOption(payload, 'outside'),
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
        breakdown: [{ label: 'Frame', price: 110 }],
        unitPrice: 110,
        quantity: 1,
        onJumpToStep: () => {},
        onAddToBag: () => {},
      })
    );
    assert.match(addonsHtml, /Engraving/);
    assert.match(addonsHtml, /Compatible Accessories/);
  });
});
