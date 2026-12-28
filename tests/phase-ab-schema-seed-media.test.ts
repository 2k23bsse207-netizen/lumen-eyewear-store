import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  AdminNotificationModel,
  AuditLogModel,
  OrderModel,
  ProductModel,
  StockMovementModel,
} from '@/models';
import {
  adminProductCreateSchema,
  frameSwatchInputSchema,
  productImageAssetInputSchema,
} from '@/lib/api/adminProductSchema';
import {
  assertProductReadyToPublish,
  buildAdminProductFilter,
} from '@/lib/api/adminProductService';
import {
  cleanupOrphanedStorageKeys,
  findRemovedStorageKeys,
  formatProductReferenceError,
  hasProductReferences,
  preserveImageAssetStorageKeys,
} from '@/lib/db/adminProductStore';
import {
  assertDemoSeedAllowed,
  mapProductToDocument,
  REGISTERED_MODELS,
  seedDatabase,
} from '@/lib/db/seed';
import { analyzeSwatchIntegrity } from '@/lib/db/migrateSwatchIndexes';
import { toOrderSwatchSnapshot } from '@/lib/api/orderService';
import { toSwatchDto } from '@/lib/api/dto/product';
import { sanitizeImageAssets } from '@/lib/productMedia';
import { resolveProductStock, resolveSwatchStock } from '@/lib/cartStock';
import { selectHomepageCarousels } from '@/lib/homepageCatalog';
import { resolveCampaignProducts } from '@/lib/campaignProducts';
import { scoreRelatedProducts } from '@/lib/api/catalogQuery';
import {
  getActiveCatalogProducts,
  getProductBySlug,
  getProductsForCollection,
  getCollectionBySlug,
} from '@/lib/data';
import { resolveDefaultMediaStorageProvider } from '@/lib/media/storage';
import { validateCloudinaryEnv } from '@/lib/media/cloudinary';
import type { EyewearProduct, FrameSwatch, ProductImageAsset } from '@/types/eyewear';

function makeBaseProduct(overrides: Partial<EyewearProduct> = {}): EyewearProduct {
  return {
    id: 'prod-1',
    slug: 'solstice-round',
    sku: 'LUM-100',
    name: 'Solstice Round',
    brandLine: 'Lumen Studio',
    description: 'Hand-finished acetate round frame with balanced weight.',
    price: 95,
    stock: 15,
    status: 'active',
    categoryTags: ['eyeglasses', 'best-sellers'],
    shape: 'round',
    lensType: 'clear',
    deliveryNote: 'Ships in 48 hours',
    features: ['Spring hinges'],
    specifications: {
      sizeLabel: 'Medium',
      material: 'Italian Acetate',
      lensWidthMm: 49,
      bridgeWidthMm: 21,
      templeLengthMm: 145,
    },
    swatches: [
      {
        id: 'sw-black',
        name: 'Obsidian Black',
        hex: '#111111',
      },
    ],
    rating: 4.8,
    reviewCount: '12',
    ...overrides,
  };
}

describe('Phase A & B — Product Schema, Seed Safety & Media Hardening', () => {
  it('1. validates unique variant SKUs and registers partial unique index on swatches.sku', async () => {
    const indexes = ProductModel.schema.indexes();
    const swatchSkuIndex = indexes.find(
      ([fields]) => (fields as Record<string, unknown>)['swatches.sku'] === 1
    );
    assert.ok(swatchSkuIndex);
    assert.equal(swatchSkuIndex[1].unique, true);
    assert.deepEqual(swatchSkuIndex[1].partialFilterExpression, {
      'swatches.sku': { $type: 'string', $gt: '' },
    });

    const dupDoc = new ProductModel({
      slug: 'dup-sku-frame',
      sku: 'LUM-DUP-1',
      name: 'Dup SKU Frame',
      brandLine: 'Lumen Studio',
      description: 'Frame testing duplicate variant SKUs.',
      price: 100,
      stock: 10,
      status: 'draft',
      shape: 'round',
      swatches: [
        { id: 'sw-1', name: 'Black', hex: '#111111', sku: 'SKU-SAME' },
        { id: 'sw-2', name: 'Tortoise', hex: '#553311', sku: 'sku-same' },
      ],
    });
    await assert.rejects(() => dupDoc.validate(), /Duplicate swatch SKU/i);
  });

  it('2. strips missing and empty variant SKUs so pooled/un-SKUed variants remain valid', async () => {
    const doc = new ProductModel({
      slug: 'empty-sku-frame',
      sku: 'LUM-EMPTY-1',
      name: 'Empty SKU Frame',
      brandLine: 'Lumen Studio',
      description: 'Frame testing empty variant SKUs.',
      price: 90,
      stock: 10,
      status: 'draft',
      shape: 'square',
      swatches: [
        { id: 'sw-1', name: 'Black', hex: '#111111', sku: '   ' },
        { id: 'sw-2', name: 'Crystal', hex: '#cccccc', sku: '' },
        { id: 'sw-3', name: 'Amber', hex: '#aa6622' },
      ],
    });
    await doc.validate();
    assert.equal(doc.swatches[0]?.sku, undefined);
    assert.equal(doc.swatches[1]?.sku, undefined);
    assert.equal(doc.swatches[2]?.sku, undefined);

    const parsed = frameSwatchInputSchema.parse({
      id: 'sw-1',
      name: 'Black',
      hex: '#111111',
      sku: '   ',
    });
    assert.equal(parsed.sku, undefined);
  });

  it('3. rejects duplicate variant IDs in both Mongoose and Zod', async () => {
    const doc = new ProductModel({
      slug: 'dup-id-frame',
      sku: 'LUM-DUP-ID',
      name: 'Dup ID Frame',
      brandLine: 'Lumen Studio',
      description: 'Frame testing duplicate variant IDs.',
      price: 90,
      stock: 5,
      status: 'draft',
      shape: 'oval',
      swatches: [
        { id: 'sw-same', name: 'Black', hex: '#111111' },
        { id: 'sw-same', name: 'Blue', hex: '#1133aa' },
      ],
    });
    await assert.rejects(() => doc.validate(), /Duplicate swatch id/i);

    const parsed = adminProductCreateSchema.safeParse({
      name: 'Dup ID',
      slug: 'dup-id',
      sku: 'LUM-DUP-ID-Z',
      status: 'draft',
      swatches: [
        { id: 'sw-same', name: 'Black', hex: '#111111' },
        { id: 'sw-same', name: 'Blue', hex: '#1133aa' },
      ],
    });
    assert.equal(parsed.success, false);
  });

  it('4. enforces at most one default variant across Mongoose, Zod, and publish readiness', async () => {
    const doc = new ProductModel({
      slug: 'multi-default-frame',
      sku: 'LUM-DEF-1',
      name: 'Multi Default Frame',
      brandLine: 'Lumen Studio',
      description: 'Two defaults should fail.',
      price: 95,
      stock: 5,
      status: 'draft',
      shape: 'round',
      swatches: [
        { id: 'sw-1', name: 'Black', hex: '#111111', isDefault: true },
        { id: 'sw-2', name: 'Gold', hex: '#ccaa33', isDefault: true },
      ],
    });
    await assert.rejects(
      () => doc.validate(),
      /At most one frame color swatch can be marked as default/i
    );

    const parsed = adminProductCreateSchema.safeParse({
      name: 'Multi Default',
      slug: 'multi-default',
      sku: 'LUM-DEF-Z',
      status: 'draft',
      swatches: [
        { id: 'sw-1', name: 'Black', hex: '#111111', isDefault: true },
        { id: 'sw-2', name: 'Gold', hex: '#ccaa33', isDefault: true },
      ],
    });
    assert.equal(parsed.success, false);

    assert.throws(
      () =>
        assertProductReadyToPublish(
          makeBaseProduct({
            swatches: [
              { id: 'sw-1', name: 'Black', hex: '#111111', isDefault: true },
              { id: 'sw-2', name: 'Gold', hex: '#ccaa33', isDefault: true },
            ],
          })
        ),
      /default/i
    );
  });

  it('5. keeps legacy products without new variant or image fields valid', async () => {
    const legacy = new ProductModel({
      slug: 'legacy-frame',
      sku: 'LUM-LEG-1',
      name: 'Legacy Frame',
      brandLine: 'Lumen Studio',
      description: 'Legacy record without Phase A optional fields.',
      price: 75,
      stock: 20,
      status: 'active',
      categoryTags: ['eyeglasses'],
      shape: 'rectangle',
      specifications: {
        sizeLabel: 'Medium',
        material: 'Acetate',
        lensWidthMm: 52,
        bridgeWidthMm: 18,
        templeLengthMm: 145,
      },
      swatches: [{ id: 'c1', name: 'Matte Black', hex: '#1a1a1a' }],
      galleryImages: [
        {
          id: 'img-1',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/frame.jpg',
          alt: 'Front view',
          sortOrder: 0,
        },
      ],
    });
    await legacy.validate();
    assert.equal(legacy.swatches[0]?.isActive, true);
    assert.equal(legacy.swatches[0]?.isDefault, false);
    assert.equal(legacy.swatches[0]?.lowStockThreshold, undefined);
    assert.equal(legacy.swatches[0]?.weightGrams, undefined);
    assert.equal(legacy.galleryImages?.[0]?.provider, undefined);

    const dto = toSwatchDto({
      id: 'c1',
      name: 'Matte Black',
      hex: '#1a1a1a',
      isActive: false,
      isDefault: true,
      lowStockThreshold: 4,
      weightGrams: 18,
    });
    assert.equal(dto.isActive, false);
    assert.equal(dto.isDefault, true);
    assert.equal(dto.lowStockThreshold, 4);
    assert.equal(dto.weightGrams, 18);
  });

  it('6. enforces draft/active/inactive/archived visibility across storefront, cart, campaigns, and admin filters', () => {
    const products: EyewearProduct[] = [
      makeBaseProduct({ id: 'p-active', slug: 'p-active', status: 'active' }),
      makeBaseProduct({ id: 'p-draft', slug: 'p-draft', status: 'draft' }),
      makeBaseProduct({ id: 'p-inactive', slug: 'p-inactive', status: 'inactive' }),
      makeBaseProduct({ id: 'p-archived', slug: 'p-archived', status: 'archived' }),
    ];

    assert.deepEqual(
      getActiveCatalogProducts(products).map((p) => p.id),
      ['p-active']
    );
    assert.equal(getProductBySlug('p-draft', products), undefined);
    assert.equal(getProductBySlug('p-archived', products), undefined);
    assert.equal(getProductBySlug('p-active', products)?.id, 'p-active');

    for (const nonActive of ['draft', 'inactive', 'archived'] as const) {
      const prod = makeBaseProduct({ id: `na-${nonActive}`, status: nonActive, stock: 12 });
      assert.equal(resolveProductStock(prod), 0);
      assert.equal(resolveSwatchStock(prod, prod.swatches[0]), 0);
    }

    const carousels = selectHomepageCarousels(products);
    assert.deepEqual(
      carousels.bestSellers.map((p) => p.id),
      ['p-active']
    );

    const campaignResolved = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'manual',
        featuredProductIds: ['p-active', 'p-draft', 'p-inactive', 'p-archived'],
        maxProducts: 10,
      },
      products
    );
    assert.deepEqual(
      campaignResolved.map((p) => p.id),
      ['p-active']
    );

    const related = scoreRelatedProducts(
      makeBaseProduct({ id: 'p-other', slug: 'p-other' }),
      products,
      10
    );
    assert.deepEqual(
      related.map((p) => p.id),
      ['p-active']
    );

    const collection = getCollectionBySlug('all-frames');
    if (collection) {
      assert.deepEqual(
        getProductsForCollection(collection, products).map((p) => p.id),
        ['p-active']
      );
    }

    assert.equal(buildAdminProductFilter({ status: 'draft' }).status, 'draft');
    assert.equal(buildAdminProductFilter({ status: 'archived' }).status, 'archived');
    assert.equal(buildAdminProductFilter({ status: 'inactive' }).status, 'inactive');
    assert.equal(buildAdminProductFilter({ status: 'active' }).status, 'active');
  });

  it('7. detects references across orders, reviews, stock movements, carts, and wishlists before delete', () => {
    const empty = { orders: 0, reviews: 0, stockMovements: 0, carts: 0, wishlists: 0 };
    assert.equal(hasProductReferences(empty), false);

    const refs = { orders: 2, reviews: 1, stockMovements: 5, carts: 1, wishlists: 3 };
    assert.equal(hasProductReferences(refs), true);
    const msg = formatProductReferenceError(refs);
    assert.ok(msg.includes('2 orders'));
    assert.ok(msg.includes('1 review'));
    assert.ok(msg.includes('5 stock movements'));
    assert.ok(msg.includes('1 cart'));
    assert.ok(msg.includes('3 customer wishlists'));
    assert.ok(msg.toLowerCase().includes('archive'));
  });

  it('8. preserves optional image provider, mimeType, and fileSize metadata while stripping storageKey', () => {
    const input: ProductImageAsset = {
      id: 'img-meta',
      url: 'https://res.cloudinary.com/demo/image/upload/v1/test.webp',
      alt: 'Side angle',
      sortOrder: 0,
      provider: 'cloudinary',
      mimeType: 'image/webp',
      fileSize: 123456,
    };
    const parsed = productImageAssetInputSchema.parse(input);
    assert.equal(parsed.provider, 'cloudinary');
    assert.equal(parsed.mimeType, 'image/webp');
    assert.equal(parsed.fileSize, 123456);

    const sanitized = sanitizeImageAssets([
      { ...input, storageKey: 'lumen-eyewear/secret-key' } as ProductImageAsset & {
        storageKey: string;
      },
    ]);
    assert.equal(sanitized?.[0]?.provider, 'cloudinary');
    assert.equal(sanitized?.[0]?.mimeType, 'image/webp');
    assert.equal(sanitized?.[0]?.fileSize, 123456);
    assert.equal((sanitized?.[0] as { storageKey?: string })?.storageKey, undefined);

    const preserved = preserveImageAssetStorageKeys(
      [input],
      [{ ...input, storageKey: 'lumen-eyewear/persisted-key' }]
    );
    assert.equal(preserved[0]?.storageKey, 'lumen-eyewear/persisted-key');
    assert.equal(preserved[0]?.provider, 'cloudinary');
  });

  it('9. computes removed storage keys and skips deletion for keys still referenced elsewhere', async () => {
    const removed = findRemovedStorageKeys(['k1', 'k2', 'k3', 'k2'], ['k2', 'k4']);
    assert.deepEqual(removed, ['k1', 'k3']);

    const deletedCalls: string[] = [];
    const result = await cleanupOrphanedStorageKeys(removed, {
      findReferenced: async () => new Set(['k3']),
      storageProvider: {
        delete: async (key) => {
          deletedCalls.push(key);
        },
      },
    });
    assert.deepEqual(deletedCalls, ['k1']);
    assert.deepEqual(result, { deleted: ['k1'], skipped: ['k3'], failed: [] });
  });

  it('10. logs safe redacted warnings and never throws when Cloudinary cleanup fails', async () => {
    const warnings: string[] = [];
    const result = await cleanupOrphanedStorageKeys(['orphan-1'], {
      findReferenced: async () => new Set(),
      storageProvider: {
        delete: async () => {
          throw new Error('Request failed api_secret=SUPER_SECRET_123 Bearer tok_abc');
        },
      },
      logWarning: (msg) => warnings.push(msg),
    });

    assert.deepEqual(result, { deleted: [], skipped: [], failed: ['orphan-1'] });
    assert.equal(warnings.length, 1);
    assert.ok(!warnings[0]!.includes('SUPER_SECRET_123'));
    assert.ok(!warnings[0]!.includes('tok_abc'));
    assert.ok(warnings[0]!.includes('[redacted]'));
  });

  it('11. compacts new order swatch snapshots and remains compatible with legacy orders containing images[]', async () => {
    const swatch: FrameSwatch = {
      id: 'sw-tortoise',
      name: 'Tortoise',
      hex: '#5c3a21',
      secondaryHex: '#2b1810',
      pattern: 'tortoise',
      sku: 'LUM-100-TOR',
      priceDelta: 15,
      stock: 9,
      coverImageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/tor.jpg',
      images: [
        {
          id: 'sw-img-1',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/tor.jpg',
          alt: 'Tortoise front',
          sortOrder: 0,
        },
      ],
    };

    const compact = toOrderSwatchSnapshot(swatch);
    assert.equal(compact.id, 'sw-tortoise');
    assert.equal(compact.sku, 'LUM-100-TOR');
    assert.equal(compact.coverImageUrl, 'https://res.cloudinary.com/demo/image/upload/v1/tor.jpg');
    assert.equal((compact as { images?: unknown }).images, undefined);
    assert.equal((compact as { stock?: unknown }).stock, undefined);

    const legacyOrder = new OrderModel({
      orderNumber: 'LUM-TEST-0001',
      contact: {
        firstName: 'Test',
        lastName: 'Buyer',
        email: 'buyer@example.com',
        phone: '555-0100',
      },
      shippingAddress: {
        fullName: 'Test Buyer',
        street: '123 Main St',
        city: 'Austin',
        state: 'TX',
        zipCode: '78701',
        country: 'US',
      },
      shippingMethod: {
        id: 'standard',
        label: 'Standard Shipping',
        eta: '5-7 business days',
        price: 0,
      },
      paymentSummary: {
        method: 'card',
        status: 'pending',
        label: 'Credit Card',
      },
      pricing: {
        subtotal: 95,
        promoCode: null,
        discountAmount: 0,
        shippingCost: 0,
        total: 95,
      },
      items: [
        {
          productId: new Types.ObjectId(),
          productSnapshot: {
            productId: 'prod-legacy-1',
            name: 'Legacy Frame',
            slug: 'legacy-frame',
            sku: 'LUM-LEG-1',
            brandLine: 'Lumen Studio',
            basePrice: 95,
            shape: 'round',
            lensType: 'clear',
            specifications: {
              sizeLabel: 'Medium',
              material: 'Acetate',
              lensWidthMm: 49,
              bridgeWidthMm: 21,
              templeLengthMm: 145,
            },
          },
          swatchSnapshot: {
            ...compact,
            images: swatch.images,
          },
          quantity: 1,
          lensOption: 'Standard Clear (Included)',
          unitPrice: 95,
          lineTotal: 95,
        },
      ],
      status: 'Confirmed',
    });
    await legacyOrder.validate();
  });

  it('12. blocks demo seeding when NODE_ENV=production even with opt-in flags', async () => {
    assert.throws(
      () =>
        assertDemoSeedAllowed({
          allowDemoSeed: true,
          env: { NODE_ENV: 'production', ALLOW_DEMO_SEED: 'true' },
        }),
      /production/i
    );

    await assert.rejects(
      () =>
        seedDatabase({
          allowDemoSeed: true,
          env: { NODE_ENV: 'production', ALLOW_DEMO_SEED: 'true' },
        }),
      /production/i
    );
  });

  it('13. rejects demo seeding in non-production without explicit opt-in', () => {
    assert.throws(
      () => assertDemoSeedAllowed({ env: { NODE_ENV: 'development' } }),
      /explicit opt-in/i
    );

    assert.doesNotThrow(() =>
      assertDemoSeedAllowed({ env: { NODE_ENV: 'development', ALLOW_DEMO_SEED: 'true' } })
    );

    assert.doesNotThrow(() =>
      assertDemoSeedAllowed({ allowDemoSeed: true, env: { NODE_ENV: 'test' } })
    );
  });

  it('14. maps sourceId and optional variant/gallery fields in mapProductToDocument without inventing URLs', () => {
    const product = makeBaseProduct({
      id: 'seed-frame-42',
      coverImageId: 'g-1',
      galleryImages: [
        {
          id: 'g-1',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/g1.jpg',
          alt: 'Front',
          sortOrder: 0,
          provider: 'cloudinary',
        },
      ],
      swatches: [
        {
          id: 'sw-1',
          name: 'Black',
          hex: '#111111',
          sku: 'LUM-42-BLK',
          priceDelta: 10,
          stock: 6,
          isActive: true,
          isDefault: true,
          lowStockThreshold: 2,
          weightGrams: 19,
        },
      ],
    });
    const doc = mapProductToDocument(product);
    assert.equal(doc.sourceId, 'seed-frame-42');
    assert.equal(doc.galleryImages?.length, 1);
    assert.equal(doc.coverImageId, 'g-1');
    assert.equal(doc.swatches[0]?.sku, 'LUM-42-BLK');
    assert.equal(doc.swatches[0]?.stock, 6);
    assert.equal(doc.swatches[0]?.isDefault, true);
    assert.equal(doc.swatches[0]?.lowStockThreshold, 2);
    assert.equal(doc.swatches[0]?.weightGrams, 19);

    const noMedia = mapProductToDocument(makeBaseProduct({ id: 'no-media', imageUrl: undefined }));
    assert.equal(noMedia.imageUrl, undefined);
    assert.deepEqual(noMedia.galleryImages, []);
  });

  it('15. registers all 12 models, exports operational models, analyzes swatch integrity, and forbids local disk in prod/Cloud Run', () => {
    assert.equal(REGISTERED_MODELS.length, 12);
    const names: string[] = REGISTERED_MODELS.map((m) => m.name);
    for (const expected of [
      'User',
      'Product',
      'Cart',
      'Order',
      'Review',
      'Promotion',
      'Session',
      'CustomizationOption',
      'Campaign',
      'StockMovement',
      'AdminNotification',
      'AuditLog',
    ]) {
      assert.ok(names.includes(expected));
    }
    assert.ok(StockMovementModel);
    assert.ok(AdminNotificationModel);
    assert.ok(AuditLogModel);

    const auditClean = analyzeSwatchIntegrity([
      {
        id: '1',
        slug: 'a',
        sku: 'A',
        swatches: [{ id: 's1', sku: 'A-1', isDefault: true }],
      },
      {
        id: '2',
        slug: 'b',
        sku: 'B',
        swatches: [{ id: 's1' }, { id: 's2', sku: 'B-2' }],
      },
    ]);
    assert.equal(auditClean.readyForPartialUniqueIndex, true);

    const auditDirty = analyzeSwatchIntegrity([
      {
        id: '1',
        slug: 'a',
        sku: 'A',
        swatches: [
          { id: 's1', sku: 'DUP', isDefault: true },
          { id: 's1', sku: '', isDefault: true },
        ],
      },
      { id: '2', slug: 'b', sku: 'B', swatches: [{ id: 's2', sku: 'DUP' }] },
    ]);
    assert.equal(auditDirty.readyForPartialUniqueIndex, false);
    assert.equal(auditDirty.duplicateSwatchSkus.length, 1);
    assert.equal(auditDirty.duplicateSwatchIds.length, 1);
    assert.equal(auditDirty.emptySwatchSkus.length, 1);
    assert.equal(auditDirty.multipleDefaultSwatches.length, 1);

    const prodProvider = resolveDefaultMediaStorageProvider({
      NODE_ENV: 'production',
      LUMEN_MEDIA_STORAGE: 'local-disk',
    });
    assert.equal(prodProvider.providerName, 'unconfigured');

    const cloudRunProvider = resolveDefaultMediaStorageProvider({
      NODE_ENV: 'development',
      K_SERVICE: 'lumen-eyewear',
      LUMEN_MEDIA_STORAGE: 'local-disk',
    });
    assert.equal(cloudRunProvider.providerName, 'unconfigured');

    const envCheck = validateCloudinaryEnv({});
    assert.equal(envCheck.ok, false);
    if (!envCheck.ok) {
      assert.deepEqual(envCheck.missing, [
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
      ]);
    }
  });
});
