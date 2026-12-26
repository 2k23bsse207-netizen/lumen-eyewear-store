import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import {
  CustomizationOptionModel,
  customizationOptionSchema,
  type ICustomizationOption,
} from '@/models/CustomizationOption';
import { CartModel } from '@/models/Cart';
import { CustomizationSnapshotSchema } from '@/models/subschemas';
import {
  buildSeedCustomizationOptions,
  seedCustomizationOptions,
  type CustomizationSeedStore,
} from '@/lib/db/seedCustomization';
import {
  CustomizationConfigError,
  buildCustomizationCatalog,
  getCompatibleOptionsForSelection,
  getCustomizationCacheStatus,
  getOptionsForGroup,
  inspectLegacyOptionStatus,
  invalidateCustomizationCache,
  loadCustomizationCatalog,
  resolveCustomizationConfiguration,
  resolveOption,
  resolveQuickSelectPackage,
} from '@/lib/api/customizationResolver';
import { resolveServerCustomizationPricing } from '@/lib/api/promoPricing';
import {
  DEFAULT_POLARIZED_UPCHARGE,
  ENGRAVING_INSIDE_PRICE,
  ENGRAVING_MAX_CHARS,
  ENGRAVING_OUTSIDE_PRICE,
  EXTRA_ADD_ONS,
  LENS_COATING_OPTIONS,
  LENS_INDEX_OPTIONS,
  LENS_TYPE_OPTIONS,
  USAGE_OPTIONS,
  getCompatibleCoatings,
  getCompatibleIndexes,
} from '@/lib/lensConfig';
import { LENS_PACKAGE_OPTIONS } from '@/lib/quickViewPricing';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { EyewearProduct } from '@/types/eyewear';

const baseProduct: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  id: 'prod-stage-b-1',
  slug: 'solstice-stage-b',
  name: 'Solstice Frame',
  price: 120,
  categoryTags: ['eyeglasses', 'bestsellers'],
  stock: 15,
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
      stock: 5,
    },
  ],
};

function makeInMemorySeedStore(): {
  store: CustomizationSeedStore;
  rows: Map<string, ICustomizationOption>;
} {
  const rows = new Map<string, ICustomizationOption>();
  const key = (g: string, c: string) => `${g}:${c}`;
  const store: CustomizationSeedStore = {
    async ensureIndexes() {
      return ['group_1_code_1'];
    },
    async existsByGroupAndCode(group, code) {
      return rows.has(key(group, code));
    },
    async insertValidated(option) {
      const doc = new CustomizationOptionModel(option);
      await doc.validate();
      const k = key(option.group, option.code);
      if (rows.has(k)) {
        throw new Error(`Duplicate key error for ${k}`);
      }
      rows.set(k, structuredClone(option));
    },
    async countAll() {
      return rows.size;
    },
  };
  return { store, rows };
}

describe('Stage B — CustomizationOption Model Validation & Indexes', () => {
  it('declares compound unique index on (group, code), immutable group/code, and query indexes', () => {
    const indexes = customizationOptionSchema.indexes();
    const hasUniqueGroupCode = indexes.some(
      ([spec, opts]) =>
        spec.group === 1 && spec.code === 1 && opts?.unique === true
    );
    assert.equal(hasUniqueGroupCode, true);

    const hasGroupActiveOrder = indexes.some(
      ([spec]) => spec.group === 1 && spec.isActive === 1 && spec.displayOrder === 1
    );
    assert.equal(hasGroupActiveOrder, true);

    const hasCategoryScopeIdx = indexes.some(
      ([spec]) => spec.scopeType === 1 && spec.categoryTags === 1
    );
    assert.equal(hasCategoryScopeIdx, true);

    const hasProductScopeIdx = indexes.some(
      ([spec]) => spec.scopeType === 1 && spec.productIds === 1
    );
    assert.equal(hasProductScopeIdx, true);

    assert.equal(customizationOptionSchema.path('group').options.immutable, true);
    assert.equal(customizationOptionSchema.path('code').options.immutable, true);
  });

  it('rejects invalid codes, negative prices, non-integer order, scope mismatches, bad configs, and compatibility conflicts', async () => {
    const baseValid: ICustomizationOption = {
      group: 'addon',
      code: 'case-deluxe',
      name: 'Deluxe Case',
      description: 'Hardshell protective case.',
      priceAdd: 9.95,
      isActive: true,
      displayOrder: 10,
      scopeType: 'global',
      categoryTags: [],
      productIds: [],
      config: { compatibleWith: 'all' },
      compatibility: {},
    };

    // Valid baseline
    await new CustomizationOptionModel(baseValid).validate();

    // Invalid codes
    for (const badCode of ['Bad Code!', '-leading-dash', 'a'.repeat(61)]) {
      await assert.rejects(
        () => new CustomizationOptionModel({ ...baseValid, code: badCode }).validate()
      );
    }

    // Negative priceAdd & non-integer displayOrder
    await assert.rejects(
      () => new CustomizationOptionModel({ ...baseValid, priceAdd: -1 }).validate()
    );
    await assert.rejects(
      () => new CustomizationOptionModel({ ...baseValid, displayOrder: 1.5 }).validate()
    );

    // Scope rules
    await assert.rejects(
      () =>
        new CustomizationOptionModel({
          ...baseValid,
          scopeType: 'global',
          categoryTags: ['sunglasses'],
        }).validate()
    );
    await assert.rejects(
      () =>
        new CustomizationOptionModel({
          ...baseValid,
          scopeType: 'category',
          categoryTags: [],
        }).validate()
    );
    await assert.rejects(
      () =>
        new CustomizationOptionModel({
          ...baseValid,
          scopeType: 'product',
          productIds: [],
        }).validate()
    );
    await new CustomizationOptionModel({
      ...baseValid,
      scopeType: 'category',
      categoryTags: ['Sunglasses'],
    }).validate();
    await new CustomizationOptionModel({
      ...baseValid,
      scopeType: 'product',
      productIds: ['prod-1'],
    }).validate();

    // Wrong typed config for group
    await assert.rejects(
      () =>
        new CustomizationOptionModel({
          ...baseValid,
          config: { requiresRx: true }, // usage config on addon group
        }).validate()
    );

    // Compatibility conflict (same code in allowed and excluded)
    await assert.rejects(
      () =>
        new CustomizationOptionModel({
          ...baseValid,
          compatibility: {
            allowedLensTypeCodes: ['sunglasses'],
            excludedLensTypeCodes: ['sunglasses'],
          },
        }).validate()
    );
  });
});

describe('Stage B — Idempotent Seed & Exact Price Preservation', () => {
  it('builds all 32 existing options with zero duplicate (group, code) keys and exact prices', () => {
    const options = buildSeedCustomizationOptions();
    assert.equal(options.length, 32);

    const seen = new Set<string>();
    for (const opt of options) {
      const k = `${opt.group}:${opt.code}`;
      assert.equal(seen.has(k), false, `Duplicate seed key ${k}`);
      seen.add(k);
    }

    const byKey = new Map(options.map((o) => [`${o.group}:${o.code}`, o]));

    for (const u of USAGE_OPTIONS) {
      assert.equal(byKey.get(`usage:${u.id}`)?.priceAdd, u.priceAdd);
    }
    for (const lt of LENS_TYPE_OPTIONS) {
      assert.equal(byKey.get(`lens-type:${lt.id}`)?.priceAdd, lt.priceAdd);
    }
    for (const idx of LENS_INDEX_OPTIONS) {
      assert.equal(byKey.get(`lens-index:${idx.id}`)?.priceAdd, idx.priceAdd);
    }
    for (const c of LENS_COATING_OPTIONS) {
      assert.equal(byKey.get(`coating:${c.id}`)?.priceAdd, c.priceAdd);
    }
    for (const a of EXTRA_ADD_ONS) {
      assert.equal(byKey.get(`addon:${a.id}`)?.priceAdd, a.priceAdd);
    }
    for (const pkg of LENS_PACKAGE_OPTIONS) {
      assert.equal(byKey.get(`quick-select:${pkg.id}`)?.priceAdd, pkg.priceAdd);
    }

    assert.equal(byKey.get('polarization:polarized-upgrade')?.priceAdd, DEFAULT_POLARIZED_UPCHARGE);
    assert.equal(byKey.get('engraving:engraving-inside')?.priceAdd, ENGRAVING_INSIDE_PRICE);
    assert.equal(byKey.get('engraving:engraving-outside')?.priceAdd, ENGRAVING_OUTSIDE_PRICE);
    assert.equal(
      (byKey.get('engraving:engraving-inside')?.config as { maxChars: number }).maxChars,
      ENGRAVING_MAX_CHARS
    );
  });

  it('is insert-only idempotent and never overwrites admin-modified records', async () => {
    const { store, rows } = makeInMemorySeedStore();

    const first = await seedCustomizationOptions({ store });
    assert.equal(first.options.inserted, 32);
    assert.equal(first.options.unchanged, 0);
    assert.equal(first.options.totalInDb, 32);
    assert.equal(rows.size, 32);

    // Simulate an admin editing an option price & disabling another.
    const edited = rows.get('addon:premium-care-kit')!;
    edited.priceAdd = 11.5;
    edited.isActive = false;

    const second = await seedCustomizationOptions({ store });
    assert.equal(second.options.inserted, 0);
    assert.equal(second.options.unchanged, 32);
    assert.equal(second.options.totalInDb, 32);

    // Admin edit must be untouched.
    assert.equal(rows.get('addon:premium-care-kit')?.priceAdd, 11.5);
    assert.equal(rows.get('addon:premium-care-kit')?.isActive, false);
  });

  it('supports --dry-run validation without writing to any store', async () => {
    const result = await seedCustomizationOptions({ dryRun: true });
    assert.equal(result.dryRun, true);
    assert.equal(result.options.totalSource, 32);
    assert.equal(result.options.totalInDb, 0);
  });
});

describe('Stage B — Dynamic Option Codes in Cart & Customization Snapshots', () => {
  it('accepts new dynamic option codes while rejecting malformed codes and preserving legacy Rx validation', async () => {
    const TempSnapshot =
      mongoose.models.__StageBSnapshotCheck ||
      mongoose.model(
        '__StageBSnapshotCheck',
        new mongoose.Schema({ customization: CustomizationSnapshotSchema })
      );

    // Brand-new DB-driven dynamic option codes must validate cleanly.
    const dynamicDoc = new TempSnapshot({
      customization: {
        configKey: 'custom-progressive-v2|mirror-bronze|1.74-ultra|nano-shield',
        usageId: 'custom-progressive-v2',
        usageLabel: 'Custom Progressive V2',
        lensTypeId: 'mirror-bronze',
        lensTypeLabel: 'Mirror Bronze',
        lensIndexId: '1.74-ultra',
        lensIndexLabel: '1.74 Ultra Thin',
        coatingId: 'nano-shield',
        coatingLabel: 'Nano Shield Pro',
        extraAddOns: ['sports-strap'],
        prescriptionSummary: 'Provide Prescription Later',
        prescriptionData: {
          method: 'later',
          od: { sph: '0.00', cyl: '0.00', axis: '', add: 'None' },
          os: { sph: '0.00', cyl: '0.00', axis: '', add: 'None' },
          pdMode: 'single',
          pdSingle: '63',
          pdRight: '31.50',
          pdLeft: '31.50',
        },
        enhancementsSummary: [],
        breakdown: [],
      },
    });
    await dynamicDoc.validate();

    // Malformed dynamic code rejected.
    const badCodeDoc = new TempSnapshot({
      customization: {
        configKey: 'bad',
        usageId: 'INVALID CODE!',
        usageLabel: 'Bad',
        lensTypeLabel: 'Clear',
        lensIndexLabel: '1.57',
        coatingLabel: 'Standard',
        prescriptionSummary: 'Plano',
        enhancementsSummary: [],
        breakdown: [],
      },
    });
    await assert.rejects(() => badCodeDoc.validate());

    // Legacy usage code with invalid Rx (non-rx method on single-vision) still rejected.
    const badLegacyRxDoc = new TempSnapshot({
      customization: {
        configKey: 'sv-bad',
        usageId: 'single-vision',
        usageLabel: 'Single Vision',
        lensTypeLabel: 'Clear',
        lensIndexLabel: '1.57',
        coatingLabel: 'Standard',
        prescriptionSummary: 'Invalid',
        prescriptionData: {
          method: 'non-rx',
          od: { sph: '0.00', cyl: '0.00', axis: '', add: 'None' },
          os: { sph: '0.00', cyl: '0.00', axis: '', add: 'None' },
          pdMode: 'single',
          pdSingle: '63',
          pdRight: '31.50',
          pdLeft: '31.50',
        },
        enhancementsSummary: [],
        breakdown: [],
      },
    });
    await assert.rejects(() => badLegacyRxDoc.validate());

    // CartItemSchema accepts dynamic quickViewOptionId.
    const dynamicCart = new CartModel({
      guestSessionId: 'guest-stage-b',
      items: [
        {
          productId: new Types.ObjectId(),
          swatchId: 'sw-black',
          quantity: 1,
          entrySource: 'quick-view',
          quickViewOptionId: 'weekend-sun-pack',
          lensOption: 'Weekend Sun Pack',
          configKey: 'weekend-sun-pack',
          unitPrice: 149,
        },
      ],
    });
    await dynamicCart.validate();
  });
});

describe('Stage B — Centralized Resolver, Scope, Compatibility & Parity', () => {
  beforeEach(() => {
    invalidateCustomizationCache();
  });

  it('reproduces legacy compatibility rules and exact Stage A pricing', () => {
    const catalog = buildCustomizationCatalog(buildSeedCustomizationOptions(), {
      version: 1,
    });

    // Compatibility parity: coatings & indexes
    assert.deepEqual(
      getCompatibleOptionsForSelection(catalog, 'coating', { lensTypeCode: 'id-guard' }, baseProduct).map(
        (o) => o.code
      ),
      getCompatibleCoatings('id-guard').map((o) => o.id)
    );
    assert.deepEqual(
      getCompatibleOptionsForSelection(catalog, 'coating', { lensTypeCode: 'clear' }, baseProduct).map(
        (o) => o.code
      ),
      getCompatibleCoatings('clear').map((o) => o.id)
    );
    assert.deepEqual(
      getCompatibleOptionsForSelection(
        catalog,
        'lens-index',
        { lensTypeCode: 'sunglasses', usageCode: 'single-vision' },
        baseProduct
      ).map((o) => o.code),
      getCompatibleIndexes('sunglasses', 'single-vision').map((o) => o.id)
    );
    assert.deepEqual(
      getCompatibleOptionsForSelection(
        catalog,
        'lens-index',
        { lensTypeCode: 'clear', usageCode: 'progressive-premium' },
        baseProduct
      ).map((o) => o.code),
      getCompatibleIndexes('clear', 'progressive-premium').map((o) => o.id)
    );

    // Price & breakdown parity against Stage A resolver
    const engraving = {
      insideEnabled: true,
      insideText: 'LUMEN',
      outsideEnabled: true,
      outsideText: 'ALEX',
      outsideColor: '#7E22CE',
      outsideFont: 'Script' as const,
    };

    const stageAResult = resolveServerCustomizationPricing(baseProduct, {
      productId: baseProduct.id,
      swatchId: 'sw-tortoise',
      quantity: 1,
      entrySource: 'customizer',
      customization: {
        usageId: 'single-vision',
        lensTypeId: 'sunglasses',
        tintColor: 'Classic G-15 Green',
        lensIndexId: '1.61-high',
        coatingId: 'ar-hydrophobic',
        isPolarized: true,
        engraving,
        extraAddOnIds: ['premium-care-kit'],
      },
    });

    const stageBResult = resolveCustomizationConfiguration(catalog, baseProduct, {
      swatchId: 'sw-tortoise',
      usageCode: 'single-vision',
      lensTypeCode: 'sunglasses',
      tintColor: 'Classic G-15 Green',
      lensIndexCode: '1.61-high',
      coatingCode: 'ar-hydrophobic',
      isPolarized: true,
      engraving,
      extraAddOnCodes: ['premium-care-kit'],
    });

    assert.equal(stageBResult.unitPrice, stageAResult.unitPrice);
    assert.deepEqual(stageBResult.enhancementsSummary, stageAResult.enhancementsSummary);
    assert.equal(stageBResult.breakdown.length, stageAResult.breakdown.length);
  });

  it('filters by global/category/product scope and distinguishes missing, inactive, out-of-scope, and incompatible options', () => {
    const seeded = buildSeedCustomizationOptions();
    seeded.push(
      {
        group: 'addon',
        code: 'sun-case-only',
        name: 'Sunglass Hard Case',
        description: 'For sunglasses category only.',
        priceAdd: 15,
        isActive: true,
        displayOrder: 5,
        scopeType: 'category',
        categoryTags: ['sunglasses'],
        productIds: [],
        config: { compatibleWith: 'all' },
        compatibility: {},
      },
      {
        group: 'addon',
        code: 'vip-etch-case',
        name: 'VIP Collector Case',
        description: 'Exclusive to Solstice frame.',
        priceAdd: 25,
        isActive: true,
        displayOrder: 1,
        scopeType: 'product',
        categoryTags: [],
        productIds: [baseProduct.slug],
        config: { compatibleWith: 'all' },
        compatibility: {},
      },
      {
        group: 'addon',
        code: 'retired-spray',
        name: 'Retired Lens Spray',
        description: 'Discontinued.',
        priceAdd: 4.5,
        isActive: false,
        displayOrder: 99,
        scopeType: 'global',
        categoryTags: [],
        productIds: [],
        config: { compatibleWith: 'all' },
        compatibility: {},
      }
    );

    const catalog = buildCustomizationCatalog(seeded, { version: 2 });

    // Sorted by displayOrder, excludes inactive & out-of-scope category option.
    const addonsForBase = getOptionsForGroup(catalog, 'addon', baseProduct);
    assert.deepEqual(
      addonsForBase.map((a) => a.code),
      ['vip-etch-case', 'clip-on-sun', 'premium-care-kit']
    );

    // Sunglass product gets category-scoped option instead of product-scoped Solstice option.
    const sunProduct = {
      id: 'prod-sun-1',
      slug: 'aviator-sun',
      categoryTags: ['Sunglasses'],
    };
    assert.deepEqual(
      getOptionsForGroup(catalog, 'addon', sunProduct).map((a) => a.code),
      ['sun-case-only', 'clip-on-sun', 'premium-care-kit']
    );

    // Typed error distinctions
    assert.throws(
      () => resolveOption(catalog, 'addon', 'does-not-exist', { product: baseProduct }),
      (err: unknown) => err instanceof CustomizationConfigError && err.code === 'OPTION_NOT_FOUND'
    );
    assert.throws(
      () => resolveOption(catalog, 'addon', 'retired-spray', { product: baseProduct }),
      (err: unknown) => err instanceof CustomizationConfigError && err.code === 'OPTION_INACTIVE'
    );
    assert.throws(
      () => resolveOption(catalog, 'addon', 'sun-case-only', { product: baseProduct }),
      (err: unknown) => err instanceof CustomizationConfigError && err.code === 'OPTION_OUT_OF_SCOPE'
    );
    assert.throws(
      () =>
        resolveOption(catalog, 'addon', 'clip-on-sun', {
          product: baseProduct,
          context: { lensTypeCode: 'sunglasses' },
        }),
      (err: unknown) => err instanceof CustomizationConfigError && err.code === 'OPTION_INCOMPATIBLE'
    );

    // Quick-select lookup by PDP label & ID
    assert.equal(
      resolveQuickSelectPackage(catalog, 'Polarized Sun Tint', baseProduct)?.code,
      'polarized-sun'
    );
    assert.equal(
      resolveQuickSelectPackage(catalog, 'blokz-blue', baseProduct)?.priceAdd,
      16.95
    );

    // Non-throwing legacy inspection
    assert.equal(inspectLegacyOptionStatus(catalog, 'addon', 'premium-care-kit').status, 'active');
    assert.equal(inspectLegacyOptionStatus(catalog, 'addon', 'retired-spray').status, 'inactive');
    assert.equal(inspectLegacyOptionStatus(catalog, 'addon', 'old-removed-id').status, 'missing');
  });

  it('caches loads, deduplicates concurrent requests, invalidates cleanly, and fails closed when unavailable', async () => {
    const seed = buildSeedCustomizationOptions();
    let calls = 0;

    const fetcher = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return seed;
    };

    const [catA, catB] = await Promise.all([
      loadCustomizationCatalog({ fetcher, ttlMs: 5_000 }),
      loadCustomizationCatalog({ fetcher, ttlMs: 5_000 }),
    ]);
    assert.equal(calls, 1);
    assert.equal(catA.version, catB.version);
    assert.equal(getCustomizationCacheStatus(5_000).cached, true);

    // Warm cache hit
    await loadCustomizationCatalog({ fetcher, ttlMs: 5_000 });
    assert.equal(calls, 1);

    // Explicit invalidation forces fresh load
    invalidateCustomizationCache();
    assert.equal(getCustomizationCacheStatus(5_000).cached, false);
    const catC = await loadCustomizationCatalog({ fetcher, ttlMs: 5_000 });
    assert.equal(calls, 2);
    assert.ok(catC.version > catA.version);

    // Fail-closed: empty DB result raises CONFIG_UNAVAILABLE (503) instead of silent fallback.
    invalidateCustomizationCache();
    await assert.rejects(
      () => loadCustomizationCatalog({ fetcher: async () => [] }),
      (err: unknown) =>
        err instanceof CustomizationConfigError &&
        err.code === 'CONFIG_UNAVAILABLE' &&
        err.status === 503
    );

    // Fail-closed: DB error raises CONFIG_UNAVAILABLE (503).
    await assert.rejects(
      () =>
        loadCustomizationCatalog({
          fetcher: async () => {
            throw new Error('Mongo network error');
          },
        }),
      (err: unknown) =>
        err instanceof CustomizationConfigError &&
        err.code === 'CONFIG_UNAVAILABLE' &&
        err.status === 503
    );
  });
});
