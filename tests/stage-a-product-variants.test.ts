import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { COLLECTIONS, HOLIDAY_BEST_SELLERS, getProductsForCollection } from '@/lib/data';
import {
  ADMIN_CATEGORY_TAG_VALUES,
  getMatchingCollectionsForProduct,
} from '@/lib/adminCollections';
import { toProductDto, toSwatchDto } from '@/lib/api/dto/product';
import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
} from '@/lib/api/adminProductSchema';
import {
  makeAdminGetProductHandler,
  type AdminProductDeps,
  type AdminProductStore,
} from '@/lib/api/adminProductService';
import { computeOrderSnapshot } from '@/lib/api/orderService';
import { computeServerItemUnitPrice } from '@/lib/api/promoPricing';
import { RateLimiter } from '@/lib/api/rateLimit';
import { ApiError, type ApiEnvelope } from '@/lib/api/response';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { preserveImageAssetStorageKeys } from '@/lib/db/adminProductStore';
import { resolveSwatchFramePrice, resolveVariantSku } from '@/lib/productVariants';
import type { AdminProductPayload } from '@/lib/adminProductShared';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';
import { createMemoryAuthDeps } from './auth-routes.test';
import { hashPassword } from '@/lib/api/password';

const BASE_PRODUCT: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  id: 'prod-variant-test',
  sku: '1124125',
  price: 25.95,
  stock: 10,
  status: 'active',
  swatches: [
    {
      id: 'c1',
      name: 'Classic Tortoise',
      hex: '#6F411E',
      pattern: 'tortoise',
    },
    {
      id: 'c2',
      name: 'Titanium Edition',
      hex: '#334155',
      pattern: 'solid',
      sku: '1124125-TI',
      priceDelta: 12.5,
    },
    {
      id: 'c3',
      name: 'Clearance Finish',
      hex: '#94A3B8',
      pattern: 'crystal',
      sku: '1124125-CLR',
      priceDelta: -5,
    },
  ],
};

function makeValidCreatePayload(swatches: FrameSwatch[]) {
  return {
    name: 'Studio Round Variant',
    slug: 'studio-round-variant',
    sku: '9001001',
    brandLine: 'Lumen Studio',
    description: 'Acetate optical frame with optional premium colorways.',
    price: 30,
    stock: 15,
    status: 'active' as const,
    categoryTags: ['eyeglasses', 'mens-fall-winter'],
    shape: 'round' as const,
    lensType: 'clear' as const,
    deliveryNote: 'Ships in 48 hours',
    features: ['Lightweight acetate'],
    specifications: {
      frameWidthMm: 138,
      lensWidthMm: 50,
      bridgeWidthMm: 19,
      templeLengthMm: 145,
      lensHeightMm: 41,
      weightGrams: 18,
      sizeLabel: 'Medium' as const,
      material: 'Acetate',
      rimType: 'Full Rim',
      nosePads: 'Integrated Saddle Bridge',
      springHinges: true,
      pdRange: '57–75 mm',
    },
    swatches,
  };
}

describe('Stage A: Swatch SKU & priceDelta helpers and DTOs', () => {
  it('resolves variant SKU and adjusted base price safely with $0.01 floor', () => {
    assert.equal(resolveVariantSku('1124125', BASE_PRODUCT.swatches[0]), '1124125');
    assert.equal(resolveVariantSku('1124125', BASE_PRODUCT.swatches[1]), '1124125-TI');

    assert.equal(resolveSwatchFramePrice(25.95, BASE_PRODUCT.swatches[0]), 25.95);
    assert.equal(resolveSwatchFramePrice(25.95, BASE_PRODUCT.swatches[1]), 38.45);
    assert.equal(resolveSwatchFramePrice(25.95, BASE_PRODUCT.swatches[2]), 20.95);
    assert.equal(resolveSwatchFramePrice(10, { priceDelta: -50 }), 0.01);
  });

  it('includes optional sku and non-zero priceDelta in toSwatchDto and strips storageKey', () => {
    const plain = toSwatchDto({
      id: 'c1',
      name: 'Plain',
      hex: '#111111',
      sku: '   ',
      priceDelta: 0,
    });
    assert.ok(!('sku' in plain));
    assert.ok(!('priceDelta' in plain));

    const rich = toSwatchDto({
      id: 'c2',
      name: 'Titanium',
      hex: '#334155',
      sku: ' 1124125-TI ',
      priceDelta: 12.5,
      images: [
        {
          id: 'img-1',
          url: 'https://cdn.example.com/ti.webp',
          sortOrder: 0,
          storageKey: 'products/abc/ti.webp',
        },
      ],
      coverImageId: 'img-1',
    });
    assert.equal(rich.sku, '1124125-TI');
    assert.equal(rich.priceDelta, 12.5);
    assert.ok(rich.images && rich.images.length === 1);
    assert.ok(!('storageKey' in rich.images[0]!));
  });
});

describe('Stage A: Server-authoritative variant pricing across preview and orders', () => {
  it('applies swatch priceDelta in direct, quick-view, and customizer pricing', () => {
    // Direct
    assert.equal(
      computeServerItemUnitPrice(BASE_PRODUCT, {
        productId: BASE_PRODUCT.id,
        swatchId: 'c1',
        quantity: 1,
        entrySource: 'direct',
      }),
      25.95
    );
    assert.equal(
      computeServerItemUnitPrice(BASE_PRODUCT, {
        productId: BASE_PRODUCT.id,
        swatchId: 'c2',
        quantity: 1,
        entrySource: 'direct',
      }),
      38.45
    );

    // Quick-view (+$16.95 Blokz Blue Light)
    assert.equal(
      computeServerItemUnitPrice(BASE_PRODUCT, {
        productId: BASE_PRODUCT.id,
        swatchId: 'c2',
        quantity: 1,
        entrySource: 'quick-view',
        quickViewOptionId: 'blokz-blue',
      }),
      55.4
    );

    // Customizer (single-vision +0, clear +0, 1.57 +0, standard-uv +0)
    assert.equal(
      computeServerItemUnitPrice(BASE_PRODUCT, {
        productId: BASE_PRODUCT.id,
        swatchId: 'c3',
        quantity: 1,
        entrySource: 'customizer',
        customization: {
          usageId: 'single-vision',
          lensTypeId: 'clear',
          lensIndexId: '1.57-standard',
          coatingId: 'standard-uv',
        },
      }),
      20.95
    );
  });

  it('snapshots swatch SKU and priceDelta and computes order totals server-side', () => {
    const productObjId = new Types.ObjectId();
    const snapshot = computeOrderSnapshot({
      owner: { type: 'guest', guestSessionId: 'guest-scope-1234567890' },
      cartItems: [
        {
          productId: productObjId,
          swatchId: 'c2',
          quantity: 2,
          entrySource: 'direct',
          lensOption: 'Frame Only',
          configKey: 'Frame Only',
          unitPrice: 0.01, // spoofed client price must be ignored
        },
      ],
      productsByObjectId: new Map([[String(productObjId), BASE_PRODUCT]]),
      promoRecord: null,
      hasPriorOrder: false,
      input: {
        contact: {
          email: 'buyer@example.com',
          firstName: 'Alex',
          lastName: 'Chen',
          phone: '4155550199',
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
        payment: { method: 'paypal' },
      },
      now: new Date('2026-12-19T12:00:00.000Z'),
    });

    assert.equal(snapshot.items[0]!.unitPrice, 38.45);
    assert.equal(snapshot.items[0]!.lineTotal, 76.9);
    assert.equal(snapshot.items[0]!.swatchSnapshot.sku, '1124125-TI');
    assert.equal(snapshot.items[0]!.swatchSnapshot.priceDelta, 12.5);
    assert.equal(snapshot.pricing.subtotal, 76.9);
    assert.equal(snapshot.pricing.shippingCost, 0);
    assert.equal(snapshot.pricing.total, 76.9);
  });
});

describe('Stage A: Admin product schema & storageKey preservation', () => {
  it('validates swatch sku uniqueness and prevents negative effective price', () => {
    const ok = adminProductCreateSchema.safeParse(
      makeValidCreatePayload([
        { id: 'c1', name: 'Black', hex: '#111111', pattern: 'solid', sku: 'SKU-BLK' },
        {
          id: 'c2',
          name: 'Gold',
          hex: '#D4AF37',
          pattern: 'solid',
          sku: 'SKU-GLD',
          priceDelta: 9.95,
        },
      ])
    );
    assert.equal(ok.success, true);

    const dupSku = adminProductCreateSchema.safeParse(
      makeValidCreatePayload([
        { id: 'c1', name: 'Black', hex: '#111111', pattern: 'solid', sku: 'SAME-1' },
        { id: 'c2', name: 'Tortoise', hex: '#6F411E', pattern: 'tortoise', sku: 'same-1' },
      ])
    );
    assert.equal(dupSku.success, false);

    const tooNegative = adminProductCreateSchema.safeParse(
      makeValidCreatePayload([
        {
          id: 'c1',
          name: 'Invalid',
          hex: '#111111',
          pattern: 'solid',
          priceDelta: -30,
        },
      ])
    );
    assert.equal(tooNegative.success, false);

    const updateTooNegative = adminProductUpdateSchema.safeParse({
      price: 15,
      swatches: [
        { id: 'c1', name: 'Invalid', hex: '#111111', pattern: 'solid', priceDelta: -15 },
      ],
    });
    assert.equal(updateTooNegative.success, false);
  });

  it('preserves server storageKey values across client updates matched by asset id', () => {
    const existing = [
      {
        id: 'asset-a',
        url: 'https://cdn.example.com/a.webp',
        sortOrder: 0,
        storageKey: 'products/p1/a.webp',
      },
      {
        id: 'asset-b',
        url: 'https://cdn.example.com/b.webp',
        sortOrder: 1,
        storageKey: 'products/p1/b.webp',
      },
    ];
    const incoming = [
      {
        id: 'asset-b',
        url: 'https://cdn.example.com/b.webp',
        sortOrder: 0,
        alt: 'Updated alt',
      },
      {
        id: 'asset-new',
        url: 'https://cdn.example.com/new.webp',
        sortOrder: 1,
      },
    ];

    const merged = preserveImageAssetStorageKeys(incoming, existing);
    assert.equal(merged.length, 2);
    assert.equal(merged[0]!.storageKey, 'products/p1/b.webp');
    assert.equal(merged[0]!.alt, 'Updated alt');
    assert.equal(merged[1]!.storageKey, undefined);
  });
});

describe('Stage A: GET /api/admin/products/[id]', () => {
  it('enforces admin auth, returns active/inactive DTO without storageKey, and handles 400/404', async () => {
    const env = createMemoryAuthDeps();
    const adminRec = await env.deps.userStore.createUser({
      firstName: 'Admin',
      lastName: 'User',
      email: 'admin@lumen.test',
      phone: '',
      passwordHash: await hashPassword('StrongAdminPass123!'),
    });
    const storedAdmin = env.usersById.get(adminRec.user.id)!;
    storedAdmin.role = 'admin';

    const customerRec = await env.deps.userStore.createUser({
      firstName: 'Cust',
      lastName: 'User',
      email: 'cust@lumen.test',
      phone: '',
      passwordHash: await hashPassword('StrongCustPass123!'),
    });

    const inactiveProduct = toProductDto({
      _id: new Types.ObjectId(),
      sourceId: 'prod-inactive-99',
      slug: 'inactive-frame',
      sku: '9999001',
      name: 'Archived Frame',
      brandLine: 'Lumen Studio',
      description: 'Archived test frame.',
      price: 39.95,
      stock: 0,
      status: 'inactive',
      categoryTags: ['eyeglasses'],
      shape: 'round',
      lensType: 'clear',
      deliveryNote: 'Ships in 48 hours',
      galleryImages: [
        {
          id: 'g1',
          url: 'https://cdn.example.com/g1.webp',
          sortOrder: 0,
          storageKey: 'private/secret-key.webp',
        },
      ],
      images: ['https://cdn.example.com/g1.webp'],
      features: [],
      specifications: BASE_PRODUCT.specifications,
      swatches: BASE_PRODUCT.swatches.map((s) => ({ ...s, pattern: s.pattern ?? 'solid' })),
      rating: 4.5,
      reviewCount: 10,
    });

    const productStore: AdminProductStore = {
      async listProducts() {
        return {
          items: [inactiveProduct],
          total: 1,
          summary: { total: 1, active: 0, inactive: 1, lowStock: 1 },
        };
      },
      async findById(id) {
        return id === inactiveProduct.id ? inactiveProduct : null;
      },
      async createProduct() {
        throw new ApiError('Not implemented', 501);
      },
      async updateProduct() {
        return null;
      },
      async deleteProduct() {
        return null;
      },
      async setStatus() {
        return null;
      },
      async adjustStock() {
        return null;
      },
    };

    const deps: AdminProductDeps = {
      sessionStore: env.deps.sessionStore,
      findUser: async (userId) => {
        const u = env.usersById.get(userId);
        return u ? { role: u.role, status: u.status } : null;
      },
      productStore,
      rateLimiter: new RateLimiter(),
    };

    const handler = makeAdminGetProductHandler(deps);

    const anonRes = await handler(
      new Request('http://localhost:3000/api/admin/products/prod-inactive-99'),
      { params: Promise.resolve({ id: 'prod-inactive-99' }) }
    );
    assert.equal(anonRes.status, 401);

    const custSession = await createSession(env.deps.sessionStore, {
      userId: customerRec.user.id,
    });
    const custRes = await handler(
      new Request('http://localhost:3000/api/admin/products/prod-inactive-99', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${custSession.sessionId}` },
      }),
      { params: Promise.resolve({ id: 'prod-inactive-99' }) }
    );
    assert.equal(custRes.status, 403);

    const adminSession = await createSession(env.deps.sessionStore, {
      userId: adminRec.user.id,
    });
    const adminHeaders = { cookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}` };

    const badIdRes = await handler(
      new Request('http://localhost:3000/api/admin/products/bad!id', {
        headers: adminHeaders,
      }),
      { params: Promise.resolve({ id: 'bad!id' }) }
    );
    assert.equal(badIdRes.status, 400);

    const missingRes = await handler(
      new Request('http://localhost:3000/api/admin/products/prod-missing', {
        headers: adminHeaders,
      }),
      { params: Promise.resolve({ id: 'prod-missing' }) }
    );
    assert.equal(missingRes.status, 404);

    const okRes = await handler(
      new Request('http://localhost:3000/api/admin/products/prod-inactive-99', {
        headers: adminHeaders,
      }),
      { params: Promise.resolve({ id: 'prod-inactive-99' }) }
    );
    assert.equal(okRes.status, 200);
    const body = (await okRes.json()) as ApiEnvelope<AdminProductPayload>;
    assert.equal(body.data!.product.id, 'prod-inactive-99');
    assert.equal(body.data!.product.status, 'inactive');
    assert.ok(!('storageKey' in body.data!.product.galleryImages![0]!));
  });
});

describe('Stage A: Synchronized admin category tags & collection matching', () => {
  const SHAPE_TAGS = new Set([
    'square',
    'rectangle',
    'round',
    'cat-eye',
    'oval',
    'aviator',
    'browline',
    'geometric',
  ]);

  it('includes every non-shape requiredTag used by storefront COLLECTIONS', () => {
    const tagSet = new Set(ADMIN_CATEGORY_TAG_VALUES);
    for (const collection of COLLECTIONS) {
      for (const tag of collection.requiredTags ?? []) {
        if (!SHAPE_TAGS.has(tag)) {
          assert.ok(
            tagSet.has(tag),
            `Missing tag "${tag}" required by collection "${collection.slug}"`
          );
        }
      }
    }
  });

  it('matches storefront getProductsForCollection rules exactly', () => {
    const sample = HOLIDAY_BEST_SELLERS[0]!;
    const predicted = new Set(
      getMatchingCollectionsForProduct(sample).map((c) => c.slug)
    );
    for (const collection of COLLECTIONS) {
      const actuallyIn = getProductsForCollection(collection, [sample]).length > 0;
      assert.equal(
        predicted.has(collection.slug),
        actuallyIn,
        `Mismatch for collection "${collection.slug}"`
      );
    }
  });
});
