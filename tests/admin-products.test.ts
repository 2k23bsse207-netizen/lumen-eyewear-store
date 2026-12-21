import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { ALL_PRODUCTS } from '@/lib/data';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { ApiError, type ApiEnvelope } from '@/lib/api/response';
import { RateLimiter } from '@/lib/api/rateLimit';
import { toProductDto } from '@/lib/api/dto/product';
import {
  ADMIN_LOW_STOCK_THRESHOLD,
  type AdminProductDeletePayload,
  type AdminProductListPayload,
  type AdminProductPayload,
  type AdminProductWriteInput,
} from '@/lib/adminProductShared';
import {
  adminProductCreateSchema,
  adminProductRestockSchema,
  adminProductUpdateSchema,
  parseProductIdParam,
} from '@/lib/api/adminProductSchema';
import {
  buildAdminProductFilter,
  makeAdminCreateProductHandler,
  makeAdminDeleteProductHandler,
  makeAdminListProductsHandler,
  makeAdminRestockProductHandler,
  makeAdminSetProductStatusHandler,
  makeAdminUpdateProductHandler,
  type AdminProductDeps,
  type AdminProductStore,
} from '@/lib/api/adminProductService';
import type { IProduct, ProductStatus } from '@/models/Product';
import type { EyewearProduct } from '@/types/eyewear';
import { createMemoryAuthDeps } from './auth-routes.test';
import { hashPassword } from '@/lib/api/password';

const SAME_ORIGIN_HEADERS: Record<string, string> = {
  'sec-fetch-site': 'same-origin',
  'Content-Type': 'application/json',
};

const CROSS_SITE_HEADERS: Record<string, string> = {
  'sec-fetch-site': 'cross-site',
  'Content-Type': 'application/json',
};

type StoredProductDoc = IProduct & { _id: Types.ObjectId };

function toStoredDoc(product: EyewearProduct, idx: number): StoredProductDoc {
  const numericRating = Number.isFinite(product.rating) ? product.rating : 5;
  const parsedCount = Number.parseInt(String(product.reviewCount).replace(/[^\d]/g, ''), 10) || 0;
  return {
    _id: new Types.ObjectId(),
    sourceId: product.id,
    slug: product.slug,
    sku: product.sku,
    name: product.name,
    brandLine: product.brandLine,
    description: product.description,
    price: product.price,
    originalPrice: product.originalPrice,
    stock: product.stock ?? 25,
    status: product.status ?? 'active',
    categoryTags: [...product.categoryTags],
    shape: product.shape,
    lensType: product.lensType ?? 'clear',
    badge: product.badge,
    deliveryNote: product.deliveryNote,
    imageUrl: product.imageUrl,
    coverImageId: product.coverImageId,
    galleryImages: product.galleryImages ? product.galleryImages.map((g) => ({ ...g })) : [],
    images: product.galleryImages ? product.galleryImages.map((g) => g.url) : [],
    features: [...product.features],
    specifications: { ...product.specifications },
    swatches: product.swatches.map((sw) => ({
      ...sw,
      pattern: sw.pattern ?? 'solid',
      images: sw.images ? sw.images.map((g) => ({ ...g })) : undefined,
    })),
    rating: numericRating,
    reviewCount: parsedCount,
    createdAt: new Date(Date.UTC(2026, 0, 1 + idx)),
    updatedAt: new Date(Date.UTC(2026, 0, 1 + idx)),
  };
}

function createMemoryAdminProductStore(seedProducts: EyewearProduct[] = []): {
  store: AdminProductStore;
  docs: StoredProductDoc[];
} {
  const docs: StoredProductDoc[] = seedProducts.map(toStoredDoc);

  const findDoc = (id: string): StoredProductDoc | undefined =>
    docs.find((d) => d.sourceId === id || String(d._id) === id);

  const summaryCounts = () => ({
    total: docs.length,
    active: docs.filter((d) => d.status === 'active').length,
    inactive: docs.filter((d) => d.status === 'inactive').length,
    lowStock: docs.filter((d) => d.stock <= ADMIN_LOW_STOCK_THRESHOLD).length,
  });

  const store: AdminProductStore = {
    async listProducts(input) {
      let matches = docs.filter((d) => {
        if (input.status === 'active' && d.status !== 'active') return false;
        if (input.status === 'inactive' && d.status !== 'inactive') return false;
        if (input.status === 'low-stock' && d.stock > ADMIN_LOW_STOCK_THRESHOLD) {
          return false;
        }
        if (input.category && input.category !== 'all') {
          if (
            !d.categoryTags.includes(input.category) &&
            d.shape !== input.category
          ) {
            return false;
          }
        }
        if (input.q) {
          const needle = input.q.toLowerCase();
          const hit =
            d.name.toLowerCase().includes(needle) ||
            d.sku.toLowerCase().includes(needle) ||
            d.brandLine.toLowerCase().includes(needle) ||
            d.shape.toLowerCase().includes(needle) ||
            d.categoryTags.some((t) => t.toLowerCase().includes(needle));
          if (!hit) return false;
        }
        return true;
      });

      matches = [...matches].sort((a, b) => {
        switch (input.sort) {
          case 'price-asc':
            return a.price - b.price;
          case 'price-desc':
            return b.price - a.price;
          case 'stock-asc':
            return a.stock - b.stock || a.name.localeCompare(b.name);
          case 'updated-desc':
            return (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0);
          case 'created-desc':
            return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
          case 'name-asc':
          default:
            return a.name.localeCompare(b.name);
        }
      });

      const pageDocs = matches.slice(input.skip, input.skip + input.limit);
      return {
        items: pageDocs.map(toProductDto),
        total: matches.length,
        summary: summaryCounts(),
      };
    },

    async findById(id) {
      const doc = findDoc(id);
      return doc ? toProductDto(doc) : null;
    },

    async createProduct(input) {
      if (docs.some((d) => d.slug === input.slug)) {
        throw new ApiError('A product with this URL slug already exists.', 409);
      }
      if (docs.some((d) => d.sku === input.sku)) {
        throw new ApiError('A product with this SKU already exists.', 409);
      }
      const now = new Date();
      const doc: StoredProductDoc = {
        _id: new Types.ObjectId(),
        slug: input.slug,
        sku: input.sku,
        name: input.name,
        brandLine: input.brandLine,
        description: input.description,
        price: input.price,
        originalPrice: input.originalPrice,
        stock: input.stock,
        status: input.status,
        categoryTags: [...input.categoryTags],
        shape: input.shape as StoredProductDoc['shape'],
        lensType: input.lensType,
        badge: input.badge,
        deliveryNote: input.deliveryNote,
        imageUrl: input.imageUrl,
        coverImageId: input.coverImageId,
        galleryImages: input.galleryImages.map((g) => ({ ...g })),
        images: input.galleryImages.map((g) => g.url),
        features: [...input.features],
        specifications: { ...input.specifications } as StoredProductDoc['specifications'],
        swatches: input.swatches.map((s) => ({ ...s })),
        rating: 5,
        reviewCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      docs.push(doc);
      return toProductDto(doc);
    },

    async updateProduct(id, input) {
      const existing = findDoc(id);
      if (!existing) return null;

      if (
        input.slug !== undefined &&
        docs.some((d) => d._id !== existing._id && d.slug === input.slug)
      ) {
        throw new ApiError('A product with this URL slug already exists.', 409);
      }
      if (
        input.sku !== undefined &&
        docs.some((d) => d._id !== existing._id && d.sku === input.sku)
      ) {
        throw new ApiError('A product with this SKU already exists.', 409);
      }

      const nextPrice = input.price ?? existing.price;
      const nextOrig =
        input.originalPrice === null
          ? undefined
          : input.originalPrice !== undefined
          ? input.originalPrice
          : existing.originalPrice;

      if (typeof nextOrig === 'number' && nextOrig <= nextPrice) {
        throw new ApiError('Original price must be greater than active price.', 400);
      }

      const nextGallery =
        input.galleryImages !== undefined
          ? input.galleryImages
          : existing.galleryImages ?? [];

      let nextCoverId =
        input.coverImageId === null
          ? undefined
          : input.coverImageId !== undefined
          ? input.coverImageId
          : existing.coverImageId;

      if (nextCoverId && !nextGallery.some((img) => img.id === nextCoverId)) {
        if (input.coverImageId !== undefined && input.coverImageId !== null) {
          throw new ApiError(
            `coverImageId "${nextCoverId}" must reference an image in galleryImages.`,
            400
          );
        }
        nextCoverId = undefined;
      }

      if (input.name !== undefined) existing.name = input.name;
      if (input.slug !== undefined) existing.slug = input.slug;
      if (input.sku !== undefined) existing.sku = input.sku;
      if (input.brandLine !== undefined) existing.brandLine = input.brandLine;
      if (input.description !== undefined) existing.description = input.description;
      existing.price = nextPrice;
      existing.originalPrice = nextOrig;
      if (input.stock !== undefined) existing.stock = input.stock;
      if (input.status !== undefined) existing.status = input.status;
      if (input.categoryTags !== undefined) existing.categoryTags = [...input.categoryTags];
      if (input.shape !== undefined) existing.shape = input.shape;
      if (input.lensType !== undefined) existing.lensType = input.lensType;
      if (input.badge === null) existing.badge = undefined;
      else if (input.badge !== undefined) existing.badge = input.badge;
      if (input.deliveryNote !== undefined) existing.deliveryNote = input.deliveryNote;
      if (input.features !== undefined) existing.features = [...input.features];
      if (input.specifications !== undefined) {
        existing.specifications = { ...input.specifications } as StoredProductDoc['specifications'];
      }
      if (input.swatches !== undefined) {
        existing.swatches = input.swatches.map((s) => ({ ...s }));
      }
      if (input.galleryImages !== undefined) {
        existing.galleryImages = input.galleryImages.map((g) => ({ ...g }));
        existing.images = input.galleryImages.map((g) => g.url);
      }
      existing.coverImageId = nextCoverId;
      if (nextCoverId) {
        existing.imageUrl = nextGallery.find((g) => g.id === nextCoverId)?.url;
      } else if (input.imageUrl === null) {
        existing.imageUrl = undefined;
      } else if (input.imageUrl !== undefined) {
        existing.imageUrl = input.imageUrl;
      }
      existing.updatedAt = new Date();
      return toProductDto(existing);
    },

    async deleteProduct(id) {
      const idx = docs.findIndex((d) => d.sourceId === id || String(d._id) === id);
      if (idx === -1) return null;
      const [removed] = docs.splice(idx, 1);
      return {
        deleted: true,
        id: removed!.sourceId ?? String(removed!._id),
      };
    },

    async setStatus(id, status: ProductStatus) {
      const existing = findDoc(id);
      if (!existing) return null;
      existing.status = status;
      existing.updatedAt = new Date();
      return toProductDto(existing);
    },

    async adjustStock(id, input) {
      const existing = findDoc(id);
      if (!existing) return null;
      if ('stock' in input) {
        existing.stock = input.stock;
      } else {
        const next = existing.stock + input.delta;
        if (next < 0) {
          throw new ApiError('Stock adjustment would make inventory negative.', 400);
        }
        existing.stock = next;
      }
      existing.updatedAt = new Date();
      return toProductDto(existing);
    },
  };

  return { store, docs };
}

async function setupAdminProductEnv(seedProducts: EyewearProduct[] = ALL_PRODUCTS) {
  const authEnv = createMemoryAuthDeps();
  const { store, docs } = createMemoryAdminProductStore(seedProducts);
  const deps: AdminProductDeps = {
    sessionStore: authEnv.deps.sessionStore,
    findUser: async (userId) => {
      const user = authEnv.usersById.get(userId);
      return user ? { role: user.role, status: user.status } : null;
    },
    productStore: store,
    rateLimiter: new RateLimiter(),
  };

  const makeToken = async (
    email: string,
    role: 'customer' | 'admin',
    status: 'active' | 'suspended' = 'active'
  ): Promise<string> => {
    const passwordHash = await hashPassword('StrongPassword123!');
    const created = await authEnv.deps.userStore.createUser({
      firstName: role === 'admin' ? 'Ada' : 'Carl',
      lastName: role === 'admin' ? 'Admin' : 'Customer',
      email,
      phone: '415-555-0199',
      passwordHash,
    });
    const userRecord = authEnv.usersById.get(created.user.id)!;
    userRecord.role = role;
    userRecord.status = status;
    const session = await createSession(authEnv.deps.sessionStore, {
      userId: created.user.id,
      now: new Date(),
    });
    return session.sessionId;
  };

  const adminToken = await makeToken('admin@lumen.test', 'admin', 'active');
  const suspendedAdminToken = await makeToken('suspended@lumen.test', 'admin', 'suspended');
  const customerToken = await makeToken('customer@lumen.test', 'customer', 'active');

  return {
    deps,
    docs,
    adminToken,
    suspendedAdminToken,
    customerToken,
    handlers: {
      list: makeAdminListProductsHandler(deps),
      create: makeAdminCreateProductHandler(deps),
      update: makeAdminUpdateProductHandler(deps),
      remove: makeAdminDeleteProductHandler(deps),
      setStatus: makeAdminSetProductStatusHandler(deps),
      restock: makeAdminRestockProductHandler(deps),
    },
  };
}

function makeCookieHeaders(
  token: string | null,
  extra: Record<string, string> = {}
): Record<string, string> {
  return {
    ...(token ? { cookie: `${SESSION_COOKIE_NAME}=${token}` } : {}),
    ...extra,
  };
}

function validProductPayload(overrides: Partial<AdminProductWriteInput> = {}): AdminProductWriteInput {
  return {
    name: 'Geneva Titanium Round',
    slug: 'geneva-titanium-round',
    sku: 'LUM-990011',
    brandLine: 'Lumen Atelier',
    description: 'Featherlight brushed titanium frame engineered for all-day prescription wear.',
    price: 49.95,
    originalPrice: 69.95,
    stock: 18,
    status: 'active',
    categoryTags: ['eyeglasses', 'round', 'on-sale', 'premium'],
    shape: 'round',
    lensType: 'clear',
    badge: 'NEW',
    deliveryNote: 'Next-day lenses available',
    imageUrl: 'https://cdn.lumeneyewear.example/frames/geneva-front.jpg',
    coverImageId: 'img-front',
    galleryImages: [
      {
        id: 'img-front',
        url: 'https://cdn.lumeneyewear.example/frames/geneva-front.jpg',
        alt: 'Geneva front view',
        angle: 'front',
        sortOrder: 0,
        width: 1200,
        height: 800,
      },
      {
        id: 'img-side',
        url: 'https://cdn.lumeneyewear.example/frames/geneva-side.jpg',
        alt: 'Geneva side view',
        angle: 'side',
        sortOrder: 1,
      },
    ],
    features: ['Pure titanium temples', 'Prescription ready', 'Includes hard case'],
    specifications: {
      frameWidthMm: 136,
      lensWidthMm: 49,
      bridgeWidthMm: 20,
      templeLengthMm: 145,
      lensHeightMm: 44,
      weightGrams: 14,
      sizeLabel: 'Medium',
      material: 'Titanium',
      rimType: 'Full Rim',
      nosePads: 'Adjustable Silicone',
      springHinges: true,
      pdRange: '56–74 mm',
    },
    swatches: [
      {
        id: 'sw-gold',
        name: 'Brushed Gold',
        hex: '#C49A45',
        pattern: 'solid',
        coverImageId: 'gold-front',
        images: [
          {
            id: 'gold-front',
            url: 'https://cdn.lumeneyewear.example/frames/geneva-gold-front.jpg',
            angle: 'front',
            sortOrder: 0,
          },
        ],
      },
      {
        id: 'sw-obsidian',
        name: 'Obsidian Matte',
        hex: '#1C1C1E',
        secondaryHex: '#4A4A4F',
        pattern: 'two-tone',
      },
    ],
    ...overrides,
  };
}

describe('Admin products Stage 2: auth & CSRF protection', () => {
  it('blocks anonymous (401), customer (403), and suspended admin (403 + session revoked) across every endpoint', async () => {
    const env = await setupAdminProductEnv();
    const cases: Array<{ label: string; token: string | null; expectedStatus: number }> = [
      { label: 'anonymous', token: null, expectedStatus: 401 },
      { label: 'customer', token: env.customerToken, expectedStatus: 403 },
      { label: 'suspended admin', token: env.suspendedAdminToken, expectedStatus: 403 },
    ];

    for (const c of cases) {
      const subsequentStatus = c.label === 'suspended admin' ? 401 : c.expectedStatus;
      const listRes = await env.handlers.list(
        new Request('http://localhost:3000/api/admin/products', {
          headers: makeCookieHeaders(c.token),
        })
      );
      assert.equal(listRes.status, c.expectedStatus, `GET list as ${c.label}`);

      const createRes = await env.handlers.create(
        new Request('http://localhost:3000/api/admin/products', {
          method: 'POST',
          headers: makeCookieHeaders(c.token, SAME_ORIGIN_HEADERS),
          body: JSON.stringify(validProductPayload()),
        })
      );
      assert.equal(createRes.status, subsequentStatus, `POST create as ${c.label}`);

      const patchRes = await env.handlers.update(
        new Request('http://localhost:3000/api/admin/products/prod-1124125', {
          method: 'PATCH',
          headers: makeCookieHeaders(c.token, SAME_ORIGIN_HEADERS),
          body: JSON.stringify({ price: 29.95 }),
        }),
        { params: Promise.resolve({ id: 'prod-1124125' }) }
      );
      assert.equal(patchRes.status, subsequentStatus, `PATCH update as ${c.label}`);

      const deleteRes = await env.handlers.remove(
        new Request('http://localhost:3000/api/admin/products/prod-1124125', {
          method: 'DELETE',
          headers: makeCookieHeaders(c.token, { 'sec-fetch-site': 'same-origin' }),
        }),
        { params: Promise.resolve({ id: 'prod-1124125' }) }
      );
      assert.equal(deleteRes.status, subsequentStatus, `DELETE as ${c.label}`);

      const statusRes = await env.handlers.setStatus(
        new Request('http://localhost:3000/api/admin/products/prod-1124125/status', {
          method: 'PATCH',
          headers: makeCookieHeaders(c.token, SAME_ORIGIN_HEADERS),
          body: JSON.stringify({ status: 'inactive' }),
        }),
        { params: Promise.resolve({ id: 'prod-1124125' }) }
      );
      assert.equal(statusRes.status, subsequentStatus, `PATCH status as ${c.label}`);

      const restockRes = await env.handlers.restock(
        new Request('http://localhost:3000/api/admin/products/prod-1124125/restock', {
          method: 'POST',
          headers: makeCookieHeaders(c.token, SAME_ORIGIN_HEADERS),
          body: JSON.stringify({ delta: 5 }),
        }),
        { params: Promise.resolve({ id: 'prod-1124125' }) }
      );
      assert.equal(restockRes.status, subsequentStatus, `POST restock as ${c.label}`);
    }
  });

  it('rejects cross-site CSRF mutations with 403 even with a valid admin session', async () => {
    const env = await setupAdminProductEnv();

    const createRes = await env.handlers.create(
      new Request('http://localhost:3000/api/admin/products', {
        method: 'POST',
        headers: makeCookieHeaders(env.adminToken, CROSS_SITE_HEADERS),
        body: JSON.stringify(validProductPayload()),
      })
    );
    assert.equal(createRes.status, 403);

    const patchRes = await env.handlers.update(
      new Request('http://localhost:3000/api/admin/products/prod-1124125', {
        method: 'PATCH',
        headers: makeCookieHeaders(env.adminToken, CROSS_SITE_HEADERS),
        body: JSON.stringify({ stock: 99 }),
      }),
      { params: Promise.resolve({ id: 'prod-1124125' }) }
    );
    assert.equal(patchRes.status, 403);

    const deleteRes = await env.handlers.remove(
      new Request('http://localhost:3000/api/admin/products/prod-1124125', {
        method: 'DELETE',
        headers: makeCookieHeaders(env.adminToken, { 'sec-fetch-site': 'cross-site' }),
      }),
      { params: Promise.resolve({ id: 'prod-1124125' }) }
    );
    assert.equal(deleteRes.status, 403);
  });
});

describe('Admin products Stage 2: Zod validation & privilege/media hardening', () => {
  it('rejects privileged, server-managed, storageKey, and apparel fields', () => {
    const base = validProductPayload();
    for (const extra of [
      { role: 'admin' },
      { rating: 1 },
      { reviewCount: 9999 },
      { sourceId: 'prod-hacked' },
      { _id: '507f1f77bcf86cd799439011' },
      { sizes: ['S', 'M', 'L'] },
      { inseam: 32 },
    ]) {
      const parsed = adminProductCreateSchema.safeParse({ ...base, ...extra });
      assert.equal(parsed.success, false, `Expected rejection for ${JSON.stringify(extra)}`);
    }

    const withStorageKey = adminProductCreateSchema.safeParse({
      ...base,
      galleryImages: [
        {
          id: 'img-front',
          url: 'https://cdn.lumeneyewear.example/a.jpg',
          sortOrder: 0,
          storageKey: 'internal/secret/path.jpg',
        },
      ],
    });
    assert.equal(withStorageKey.success, false);
  });

  it('rejects invalid prices, unsafe image URLs, duplicate IDs, dangling coverImageId, and bad specs', () => {
    const base = validProductPayload();

    assert.equal(
      adminProductCreateSchema.safeParse({ ...base, price: 0 }).success,
      false
    );
    assert.equal(
      adminProductCreateSchema.safeParse({ ...base, price: 50, originalPrice: 50 }).success,
      false
    );
    assert.equal(
      adminProductCreateSchema.safeParse({ ...base, imageUrl: 'javascript:alert(1)' }).success,
      false
    );
    assert.equal(
      adminProductCreateSchema.safeParse({ ...base, coverImageId: 'missing-id' }).success,
      false
    );
    assert.equal(
      adminProductCreateSchema.safeParse({
        ...base,
        swatches: [
          { id: 'dup', name: 'A', hex: '#000000', pattern: 'solid' },
          { id: 'dup', name: 'B', hex: '#FFFFFF', pattern: 'solid' },
        ],
      }).success,
      false
    );
    assert.equal(
      adminProductCreateSchema.safeParse({
        ...base,
        specifications: { ...base.specifications, bridgeWidthMm: 99 },
      }).success,
      false
    );
    assert.equal(adminProductUpdateSchema.safeParse({}).success, false);
    assert.equal(adminProductRestockSchema.safeParse({ delta: 0 }).success, false);
    assert.equal(
      adminProductRestockSchema.safeParse({ delta: 5, stock: 20 }).success,
      false
    );
    assert.equal(adminProductRestockSchema.safeParse({ stock: -1 }).success, false);
  });

  it('rejects malformed product id params safely', () => {
    assert.equal(parseProductIdParam('prod-1124125'), 'prod-1124125');
    assert.throws(() => parseProductIdParam('%E0%A4%A'), ApiError);
    assert.throws(() => parseProductIdParam('../secret'), ApiError);
    assert.throws(() => parseProductIdParam(''), ApiError);
  });
});

describe('Admin products Stage 2: CRUD, filtering, stock, media & 14-product compatibility', () => {
  it('loads all 14 existing catalog products including legacy sourceIds', async () => {
    assert.equal(ALL_PRODUCTS.length, 14);
    const env = await setupAdminProductEnv(ALL_PRODUCTS);

    const res = await env.handlers.list(
      new Request('http://localhost:3000/api/admin/products?limit=50', {
        headers: makeCookieHeaders(env.adminToken),
      })
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiEnvelope<AdminProductListPayload>;
    assert.equal(body.ok, true);
    assert.equal(body.data!.total, 14);
    assert.equal(body.data!.summary.total, 14);
    assert.equal(body.data!.items.length, 14);

    const returnedIds = new Set(body.data!.items.map((p) => p.id));
    for (const existing of ALL_PRODUCTS) {
      assert.ok(returnedIds.has(existing.id), `Missing legacy product id ${existing.id}`);
    }
  });

  it('supports create, duplicate conflict 409, update preserving sourceId/rating/reviewCount, and delete', async () => {
    const env = await setupAdminProductEnv(ALL_PRODUCTS);

    // Create
    const createRes = await env.handlers.create(
      new Request('http://localhost:3000/api/admin/products', {
        method: 'POST',
        headers: makeCookieHeaders(env.adminToken, SAME_ORIGIN_HEADERS),
        body: JSON.stringify(validProductPayload()),
      })
    );
    assert.equal(createRes.status, 201);
    const createdBody = (await createRes.json()) as ApiEnvelope<AdminProductPayload>;
    const created = createdBody.data!.product;
    assert.equal(created.slug, 'geneva-titanium-round');
    assert.equal(created.sku, 'LUM-990011');
    assert.equal(created.galleryImages?.length, 2);
    assert.equal(created.coverImageId, 'img-front');
    assert.equal(
      created.imageUrl,
      'https://cdn.lumeneyewear.example/frames/geneva-front.jpg'
    );
    assert.equal(
      created.swatches[0]?.coverImageUrl,
      'https://cdn.lumeneyewear.example/frames/geneva-gold-front.jpg'
    );
    assert.equal(created.reviewCount, '0');

    // Duplicate slug/sku -> 409
    const dupSlugRes = await env.handlers.create(
      new Request('http://localhost:3000/api/admin/products', {
        method: 'POST',
        headers: makeCookieHeaders(env.adminToken, SAME_ORIGIN_HEADERS),
        body: JSON.stringify(validProductPayload({ sku: 'LUM-990099' })),
      })
    );
    assert.equal(dupSlugRes.status, 409);

    const dupSkuRes = await env.handlers.create(
      new Request('http://localhost:3000/api/admin/products', {
        method: 'POST',
        headers: makeCookieHeaders(env.adminToken, SAME_ORIGIN_HEADERS),
        body: JSON.stringify(validProductPayload({ slug: 'geneva-titanium-round-2' })),
      })
    );
    assert.equal(dupSkuRes.status, 409);

    // Update legacy product preserves sourceId, rating, reviewCount
    const target = ALL_PRODUCTS[0]!;
    const targetDoc = env.docs.find((d) => d.sourceId === target.id)!;
    const prevRating = targetDoc.rating;
    const prevReviewCount = targetDoc.reviewCount;

    const patchRes = await env.handlers.update(
      new Request(`http://localhost:3000/api/admin/products/${target.id}`, {
        method: 'PATCH',
        headers: makeCookieHeaders(env.adminToken, SAME_ORIGIN_HEADERS),
        body: JSON.stringify({ name: `${target.name} Edition`, price: target.price + 2 }),
      }),
      { params: Promise.resolve({ id: target.id }) }
    );
    assert.equal(patchRes.status, 200);
    const patchedBody = (await patchRes.json()) as ApiEnvelope<AdminProductPayload>;
    assert.equal(patchedBody.data!.product.id, target.id);
    assert.equal(patchedBody.data!.product.name, `${target.name} Edition`);
    assert.equal(targetDoc.sourceId, target.id);
    assert.equal(targetDoc.rating, prevRating);
    assert.equal(targetDoc.reviewCount, prevReviewCount);

    // Delete created product
    const deleteRes = await env.handlers.remove(
      new Request(`http://localhost:3000/api/admin/products/${created.id}`, {
        method: 'DELETE',
        headers: makeCookieHeaders(env.adminToken, { 'sec-fetch-site': 'same-origin' }),
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    assert.equal(deleteRes.status, 200);
    const deleteBody = (await deleteRes.json()) as ApiEnvelope<AdminProductDeletePayload>;
    assert.equal(deleteBody.data!.deleted, true);

    // Missing product -> 404
    const missingRes = await env.handlers.remove(
      new Request(`http://localhost:3000/api/admin/products/${created.id}`, {
        method: 'DELETE',
        headers: makeCookieHeaders(env.adminToken, { 'sec-fetch-site': 'same-origin' }),
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    assert.equal(missingRes.status, 404);
  });

  it('validates partial update price/originalPrice and toggles status + restock safely', async () => {
    const env = await setupAdminProductEnv(ALL_PRODUCTS);
    const first = env.docs[0]!;
    first.price = 30;
    first.originalPrice = 45;
    first.stock = 4;

    // Raising price >= persisted originalPrice fails with 400
    const badPriceRes = await env.handlers.update(
      new Request(`http://localhost:3000/api/admin/products/${first.sourceId}`, {
        method: 'PATCH',
        headers: makeCookieHeaders(env.adminToken, SAME_ORIGIN_HEADERS),
        body: JSON.stringify({ price: 50 }),
      }),
      { params: Promise.resolve({ id: first.sourceId! }) }
    );
    assert.equal(badPriceRes.status, 400);

    // Status toggle to inactive keeps product visible in admin inactive filter
    const deactivateRes = await env.handlers.setStatus(
      new Request(`http://localhost:3000/api/admin/products/${first.sourceId}/status`, {
        method: 'PATCH',
        headers: makeCookieHeaders(env.adminToken, SAME_ORIGIN_HEADERS),
        body: JSON.stringify({ status: 'inactive' }),
      }),
      { params: Promise.resolve({ id: first.sourceId! }) }
    );
    assert.equal(deactivateRes.status, 200);

    const inactiveListRes = await env.handlers.list(
      new Request('http://localhost:3000/api/admin/products?status=inactive', {
        headers: makeCookieHeaders(env.adminToken),
      })
    );
    const inactiveBody = (await inactiveListRes.json()) as ApiEnvelope<AdminProductListPayload>;
    assert.equal(inactiveBody.data!.total, 1);
    assert.equal(inactiveBody.data!.summary.inactive, 1);
    assert.equal(inactiveBody.data!.items[0]!.id, first.sourceId);

    // Restock +15 -> 19
    const plusRes = await env.handlers.restock(
      new Request(`http://localhost:3000/api/admin/products/${first.sourceId}/restock`, {
        method: 'POST',
        headers: makeCookieHeaders(env.adminToken, SAME_ORIGIN_HEADERS),
        body: JSON.stringify({ delta: 15 }),
      }),
      { params: Promise.resolve({ id: first.sourceId! }) }
    );
    assert.equal(plusRes.status, 200);
    assert.equal(
      ((await plusRes.json()) as ApiEnvelope<AdminProductPayload>).data!.product.stock,
      19
    );

    // Restock -25 would make stock negative -> 400
    const negRes = await env.handlers.restock(
      new Request(`http://localhost:3000/api/admin/products/${first.sourceId}/restock`, {
        method: 'POST',
        headers: makeCookieHeaders(env.adminToken, SAME_ORIGIN_HEADERS),
        body: JSON.stringify({ delta: -25 }),
      }),
      { params: Promise.resolve({ id: first.sourceId! }) }
    );
    assert.equal(negRes.status, 400);
    assert.equal(first.stock, 19);

    // Explicit stock set -> 7 (triggers low-stock filter)
    const setRes = await env.handlers.restock(
      new Request(`http://localhost:3000/api/admin/products/${first.sourceId}/restock`, {
        method: 'POST',
        headers: makeCookieHeaders(env.adminToken, SAME_ORIGIN_HEADERS),
        body: JSON.stringify({ stock: 7 }),
      }),
      { params: Promise.resolve({ id: first.sourceId! }) }
    );
    assert.equal(setRes.status, 200);

    const lowStockRes = await env.handlers.list(
      new Request('http://localhost:3000/api/admin/products?status=low-stock', {
        headers: makeCookieHeaders(env.adminToken),
      })
    );
    const lowStockBody = (await lowStockRes.json()) as ApiEnvelope<AdminProductListPayload>;
    assert.ok(lowStockBody.data!.items.some((p) => p.id === first.sourceId));
  });

  it('builds admin product filters without restricting to active status unless requested', () => {
    assert.deepEqual(buildAdminProductFilter({ status: 'all' }), {});
    assert.deepEqual(buildAdminProductFilter({ status: 'inactive' }), {
      status: 'inactive',
    });
    assert.deepEqual(buildAdminProductFilter({ status: 'low-stock' }), {
      stock: { $lte: ADMIN_LOW_STOCK_THRESHOLD },
    });
  });
});
