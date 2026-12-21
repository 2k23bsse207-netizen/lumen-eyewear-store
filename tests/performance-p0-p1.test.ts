import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Types } from 'mongoose';
import {
  isAdminPathname,
  isAuthOnlyPathname,
  shouldLoadStorefrontData,
} from '@/lib/routeScope';
import {
  CatalogCache,
  PUBLIC_CATALOG_CACHE_CONTROL,
  canonicalizeSearchParams,
} from '@/lib/api/catalogCache';
import {
  createCollectionProductsHandler,
  createProductDetailHandler,
  createProductsHandler,
  createRelatedProductsHandler,
} from '@/lib/api/catalogRoutes';
import {
  makeAdminCreateProductHandler,
  makeAdminDeleteProductHandler,
  makeAdminRestockProductHandler,
  makeAdminSetProductStatusHandler,
  makeAdminUpdateProductHandler,
  type AdminProductDeps,
  type AdminProductStore,
} from '@/lib/api/adminProductService';
import {
  makeAdminAdjustInventoryHandler,
  type AdminInventoryDeps,
  type AdminInventoryStore,
} from '@/lib/api/adminInventoryService';
import { makePlaceOrderHandler, type OrderDeps } from '@/lib/api/orderRoutes';
import {
  CATALOG_GC_TIME_MS,
  CATALOG_PAGE_LIMIT,
  CATALOG_STALE_TIME_MS,
  catalogKeys,
} from '@/hooks/useCatalog';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { RateLimiter } from '@/lib/api/rateLimit';
import { hashPassword } from '@/lib/api/password';
import type { CatalogSource } from '@/lib/db/catalog';
import type { ApiEnvelope } from '@/lib/api/response';
import type { EyewearProduct } from '@/types/eyewear';
import type { OrderStore } from '@/lib/db/orderStore';
import { getInitialCatalogProducts } from '@/lib/data';
import { createMemoryAuthDeps } from './auth-routes.test';
import { GET as getCustomerSession } from '@/app/api/auth/session/route';
import { GET as getAdminSession } from '@/app/api/admin/auth/session/route';
import { GET as getCart } from '@/app/api/cart/route';
import { GET as getLastOrder } from '@/app/api/orders/last/route';
import { GET as getAccountSummary } from '@/app/api/account/summary/route';

const SAME_ORIGIN_HEADERS: Record<string, string> = {
  'sec-fetch-site': 'same-origin',
  'Content-Type': 'application/json',
};

function makeSeededProduct(overrides: Partial<EyewearProduct> = {}): EyewearProduct {
  const base = structuredClone(getInitialCatalogProducts()[0]!);
  return { ...base, status: 'active', stock: 25, ...overrides };
}

function makeFakeCatalogSource(products: EyewearProduct[]) {
  const calls = { list: 0, detail: 0, related: 0, collection: 0 };
  const source: CatalogSource = {
    async listProducts() {
      calls.list += 1;
      const active = products.filter((p) => p.status !== 'inactive');
      return { items: structuredClone(active), total: active.length };
    },
    async getProductBySlug(slug) {
      calls.detail += 1;
      const found = products.find((p) => p.slug === slug && p.status !== 'inactive');
      return found ? structuredClone(found) : null;
    },
    async getRelatedProducts(product, limit) {
      calls.related += 1;
      return structuredClone(
        products.filter((p) => p.id !== product.id && p.status !== 'inactive').slice(0, limit)
      );
    },
    async getCollectionProducts(_collection, input) {
      calls.collection += 1;
      const active = products.filter((p) => p.status !== 'inactive');
      return { items: structuredClone(active.slice(0, input.limit)), total: active.length };
    },
  };
  return { source, calls };
}

async function createAdminSessionCookie(authDeps: ReturnType<typeof createMemoryAuthDeps>) {
  const adminPasswordHash = await hashPassword('StrongPass!123');
  const created = await authDeps.deps.userStore.createUser({
    firstName: 'Admin',
    lastName: 'Tester',
    email: 'admin-perf@example.com',
    phone: '415-555-0199',
    passwordHash: adminPasswordHash,
  });
  const userRecord = authDeps.usersById.get(created.user.id)!;
  userRecord.role = 'admin';
  userRecord.status = 'active';
  const session = await createSession(authDeps.deps.sessionStore, {
    userId: created.user.id,
  });
  const findUser = async (userId: string) => {
    const rec = authDeps.usersById.get(userId);
    return rec ? { role: rec.role, status: rec.status } : null;
  };
  return {
    adminUser: created.user,
    findUser,
    cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
  };
}

describe('P0/P1: route & authentication isolation', () => {
  it('classifies admin, auth-only, and storefront pathnames accurately', () => {
    assert.equal(isAdminPathname('/admin'), true);
    assert.equal(isAdminPathname('/admin/'), true);
    assert.equal(isAdminPathname('/admin/login'), true);
    assert.equal(isAdminPathname('/admin/products/123?tab=media'), true);
    assert.equal(isAdminPathname('/administrator'), false);

    assert.equal(isAuthOnlyPathname('/login'), true);
    assert.equal(isAuthOnlyPathname('/register/'), true);
    assert.equal(isAuthOnlyPathname('/forgot-password?step=1'), true);
    assert.equal(isAuthOnlyPathname('/account/login'), false);

    assert.equal(shouldLoadStorefrontData('/admin'), false);
    assert.equal(shouldLoadStorefrontData('/admin/login'), false);
    assert.equal(shouldLoadStorefrontData('/admin/products'), false);
    assert.equal(shouldLoadStorefrontData('/login'), false);
    assert.equal(shouldLoadStorefrontData('/register'), false);
    assert.equal(shouldLoadStorefrontData('/forgot-password'), false);
    assert.equal(shouldLoadStorefrontData(null), false);
    assert.equal(shouldLoadStorefrontData(undefined), false);
    assert.equal(shouldLoadStorefrontData(''), false);

    assert.equal(shouldLoadStorefrontData('/'), true);
    assert.equal(shouldLoadStorefrontData('/collections/eyeglasses'), true);
    assert.equal(shouldLoadStorefrontData('/products/marseille-round'), true);
    assert.equal(shouldLoadStorefrontData('/checkout'), true);
    assert.equal(shouldLoadStorefrontData('/account'), true);
  });

  it('scopes AdminProvider to src/app/(admin)/layout.tsx and removes it from root AppProviders', () => {
    const appProvidersSrc = readFileSync(
      join(process.cwd(), 'src/context/AppProviders.tsx'),
      'utf8'
    );
    const adminLayoutSrc = readFileSync(
      join(process.cwd(), 'src/app/(admin)/layout.tsx'),
      'utf8'
    );

    assert.equal(appProvidersSrc.includes('AdminProvider'), false);
    assert.equal(adminLayoutSrc.includes('AdminProvider'), true);
  });

  it('keeps React Query catalog cache configuration conservative and deduplicated', () => {
    assert.equal(CATALOG_PAGE_LIMIT, 100);
    assert.equal(CATALOG_STALE_TIME_MS, 30_000);
    assert.equal(CATALOG_GC_TIME_MS, 5 * 60_000);
    assert.deepEqual(catalogKeys.all, ['catalog']);
    assert.deepEqual(catalogKeys.list(100), ['catalog', 'list', { limit: 100 }]);
  });

  it('keeps private auth/admin/cart/order/account endpoints dynamic and no-store', async () => {
    const checks: Array<[string, (req: Request) => Promise<Response>]> = [
      ['/api/auth/session', getCustomerSession],
      ['/api/admin/auth/session', getAdminSession],
      ['/api/cart', getCart],
      ['/api/orders/last', getLastOrder],
      ['/api/account/summary', getAccountSummary],
    ];

    for (const [path, handler] of checks) {
      const res = await handler(new Request(`http://localhost:3000${path}`));
      const cacheControl = (res.headers.get('cache-control') ?? '').toLowerCase();
      assert.ok(
        cacheControl.includes('no-store') && cacheControl.includes('private'),
        `${path} must return private, no-store Cache-Control; got "${cacheControl}"`
      );
      assert.equal(res.headers.get('etag'), null, `${path} must not emit a public ETag`);
    }
  });
});

describe('P1: public catalog caching, ETag, and singleflight coalescing', () => {
  it('canonicalizes query parameters regardless of order', () => {
    const a = canonicalizeSearchParams(
      new Request('http://localhost:3000/api/products?sort=price-asc&limit=12&shape=round')
    );
    const b = canonicalizeSearchParams(
      new Request('http://localhost:3000/api/products?shape=round&limit=12&sort=price-asc')
    );
    assert.equal(a, b);
  });

  it('caches hits within TTL, expires after TTL, and enforces bounded LRU size', async () => {
    let clock = 1_000;
    const cache = new CatalogCache({ ttlMs: 1_000, maxEntries: 2, now: () => clock });
    let loads = 0;

    const e1 = await cache.getOrLoad('k1', async () => ({ v: ++loads }));
    const e1Hit = await cache.getOrLoad('k1', async () => ({ v: ++loads }));
    assert.equal(loads, 1);
    assert.equal(e1.etag, e1Hit.etag);

    clock += 1_500;
    const e1Expired = await cache.getOrLoad('k1', async () => ({ v: ++loads }));
    assert.equal(loads, 2);
    assert.notEqual(e1Expired.etag, e1.etag);

    await cache.getOrLoad('k2', async () => ({ v: ++loads }));
    await cache.getOrLoad('k1', async () => ({ v: ++loads })); // touch k1 so k2 is oldest
    await cache.getOrLoad('k3', async () => ({ v: ++loads }));
    assert.equal(cache.size, 2);

    await cache.getOrLoad('k2', async () => ({ v: ++loads }));
    assert.equal(loads, 5, 'k2 should have been evicted as LRU');
  });

  it('coalesces concurrent cold misses and never repopulates stale data after mid-flight invalidation', async () => {
    const cache = new CatalogCache({ ttlMs: 30_000 });
    let loads = 0;
    let releaseFirst!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const p1 = cache.getOrLoad('list', async () => {
      loads += 1;
      await gate;
      return { price: 100 };
    });
    const p2 = cache.getOrLoad('list', async () => {
      loads += 1;
      return { price: 100 };
    });

    assert.equal(loads, 1, 'concurrent callers should share one loader');

    // Invalidate while the first load is still in flight.
    cache.invalidate();
    releaseFirst();
    await Promise.all([p1, p2]);
    assert.equal(cache.size, 0, 'stale in-flight result must not repopulate cache');

    const fresh = await cache.getOrLoad('list', async () => {
      loads += 1;
      return { price: 199 };
    });
    assert.equal(loads, 2);
    assert.deepEqual(JSON.parse(fresh.bodyJson).data, { price: 199 });
  });

  it('adds Cache-Control + ETag on public catalog routes, supports 304, and skips caching 404s', async () => {
    const product = makeSeededProduct({ price: 120 });
    const other = makeSeededProduct({
      id: 'prod-second',
      slug: 'second-frame',
      sku: 'SEC-001',
      name: 'Second Frame',
    });
    const { source, calls } = makeFakeCatalogSource([product, other]);
    const cache = new CatalogCache({ ttlMs: 30_000 });

    const listHandler = createProductsHandler(source, { cache });
    const detailHandler = createProductDetailHandler(source, { cache });
    const relatedHandler = createRelatedProductsHandler(source, { cache });
    const collectionHandler = createCollectionProductsHandler(source, { cache });

    // List: param order independent hit + ETag/304
    const r1 = await listHandler(
      new Request('http://localhost:3000/api/products?limit=100&sort=price-asc')
    );
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('cache-control'), PUBLIC_CATALOG_CACHE_CONTROL);
    const etag = r1.headers.get('etag');
    assert.ok(etag);
    assert.equal(calls.list, 1);

    const r2 = await listHandler(
      new Request('http://localhost:3000/api/products?sort=price-asc&limit=100', {
        headers: { 'If-None-Match': etag },
      })
    );
    assert.equal(r2.status, 304);
    assert.equal(calls.list, 1);

    // Detail + 404 non-caching
    const d1 = await detailHandler(
      new Request(`http://localhost:3000/api/products/${product.slug}`),
      { params: Promise.resolve({ slug: product.slug }) }
    );
    assert.equal(d1.status, 200);
    assert.equal(d1.headers.get('cache-control'), PUBLIC_CATALOG_CACHE_CONTROL);
    assert.equal(calls.detail, 1);

    const d2 = await detailHandler(
      new Request(`http://localhost:3000/api/products/${product.slug}`),
      { params: Promise.resolve({ slug: product.slug }) }
    );
    assert.equal(d2.status, 200);
    assert.equal(calls.detail, 1);

    const missing1 = await detailHandler(
      new Request('http://localhost:3000/api/products/does-not-exist'),
      { params: Promise.resolve({ slug: 'does-not-exist' }) }
    );
    const missing2 = await detailHandler(
      new Request('http://localhost:000/api/products/does-not-exist'.replace('http://localhost:000', 'http://localhost:3000')),
      { params: Promise.resolve({ slug: 'does-not-exist' }) }
    );
    assert.equal(missing1.status, 404);
    assert.equal(missing2.status, 404);
    assert.equal(calls.detail, 3, '404 responses must never be cached');

    // Related + collection endpoints also emit public cache headers and coalesce hits
    const rel1 = await relatedHandler(
      new Request(`http://localhost:3000/api/products/${product.slug}/related?limit=4`),
      { params: Promise.resolve({ slug: product.slug }) }
    );
    const rel2 = await relatedHandler(
      new Request(`http://localhost:3000/api/products/${product.slug}/related?limit=4`),
      { params: Promise.resolve({ slug: product.slug }) }
    );
    assert.equal(rel1.status, 200);
    assert.equal(rel2.status, 200);
    assert.equal(rel1.headers.get('cache-control'), PUBLIC_CATALOG_CACHE_CONTROL);
    assert.equal(calls.related, 1);

    const col1 = await collectionHandler(
      new Request('http://localhost:3000/api/collections/eyeglasses/products?limit=12'),
      { params: Promise.resolve({ slug: 'eyeglasses' }) }
    );
    const col2 = await collectionHandler(
      new Request('http://localhost:3000/api/collections/eyeglasses/products?limit=12'),
      { params: Promise.resolve({ slug: 'eyeglasses' }) }
    );
    assert.equal(col1.status, 200);
    assert.equal(col2.status, 200);
    assert.equal(col1.headers.get('cache-control'), PUBLIC_CATALOG_CACHE_CONTROL);
    assert.equal(calls.collection, 1);
  });
});

describe('P1: product update visibility & immediate cache invalidation', () => {
  it('invalidates cached storefront data immediately on admin product create/update/status/restock/delete', async () => {
    const products: EyewearProduct[] = [
      makeSeededProduct({ price: 95, originalPrice: undefined, stock: 10 }),
    ];
    const { source } = makeFakeCatalogSource(products);
    const cache = new CatalogCache({ ttlMs: 60_000 });
    const listHandler = createProductsHandler(source, { cache });
    const detailHandler = createProductDetailHandler(source, { cache });

    // Warm the cache
    const initial = (await (
      await listHandler(new Request('http://localhost:3000/api/products?limit=100'))
    ).json()) as ApiEnvelope<{ items: EyewearProduct[] }>;
    assert.equal(initial.data?.items[0]?.price, 95);

    const authDeps = createMemoryAuthDeps();
    const { cookie, findUser } = await createAdminSessionCookie(authDeps);
    const productStore: AdminProductStore = {
      async listProducts() {
        return {
          items: structuredClone(products),
          total: products.length,
          summary: {
            total: products.length,
            active: products.length,
            inactive: 0,
            lowStock: 0,
          },
        };
      },
      async findById(id) {
        return products.find((p) => p.id === id) ?? null;
      },
      async createProduct(input) {
        const created = makeSeededProduct({
          id: new Types.ObjectId().toString(),
          slug: input.slug,
          sku: input.sku,
          name: input.name,
          brandLine: input.brandLine,
          description: input.description,
          price: input.price,
          stock: input.stock,
          status: input.status,
          categoryTags: input.categoryTags,
          shape: input.shape,
          lensType: input.lensType,
          deliveryNote: input.deliveryNote,
          features: input.features,
          specifications: input.specifications as EyewearProduct['specifications'],
          swatches: input.swatches,
        });
        products.push(created);
        return created;
      },
      async updateProduct(id, input) {
        const target = products.find((p) => p.id === id);
        if (!target) return null;
        if (input.price !== undefined) target.price = input.price;
        if (input.name !== undefined) target.name = input.name;
        return structuredClone(target);
      },
      async deleteProduct(id) {
        const idx = products.findIndex((p) => p.id === id);
        if (idx < 0) return null;
        const [removed] = products.splice(idx, 1);
        return { deleted: true, id: removed!.id, sku: removed!.sku, name: removed!.name };
      },
      async setStatus(id, status) {
        const target = products.find((p) => p.id === id);
        if (!target) return null;
        target.status = status;
        return structuredClone(target);
      },
      async adjustStock(id, input) {
        const target = products.find((p) => p.id === id);
        if (!target) return null;
        target.stock =
          'delta' in input ? (target.stock ?? 0) + input.delta : input.stock;
        return structuredClone(target);
      },
    };

    const deps: AdminProductDeps = {
      sessionStore: authDeps.deps.sessionStore,
      findUser,
      productStore,
      rateLimiter: new RateLimiter(),
      invalidateCatalogCache: () => cache.invalidate(),
    };

    const targetId = products[0]!.id;
    const targetSlug = products[0]!.slug;
    const idCtx = { params: Promise.resolve({ id: targetId }) };

    // Update price
    const updateRes = await makeAdminUpdateProductHandler(deps)(
      new Request(`http://localhost:3000/api/admin/products/${targetId}`, {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookie },
        body: JSON.stringify({ price: 149 }),
      }),
      idCtx
    );
    assert.equal(updateRes.status, 200);
    const afterUpdate = (await (
      await detailHandler(
        new Request(`http://localhost:3000/api/products/${targetSlug}`),
        { params: Promise.resolve({ slug: targetSlug }) }
      )
    ).json()) as ApiEnvelope<EyewearProduct>;
    assert.equal(afterUpdate.data?.price, 149);

    // Restock
    const restockRes = await makeAdminRestockProductHandler(deps)(
      new Request(`http://localhost:3000/api/admin/products/${targetId}/restock`, {
        method: 'POST',
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookie },
        body: JSON.stringify({ stock: 42 }),
      }),
      idCtx
    );
    assert.equal(restockRes.status, 200);
    const afterRestock = (await (
      await detailHandler(
        new Request(`http://localhost:3000/api/products/${targetSlug}`),
        { params: Promise.resolve({ slug: targetSlug }) }
      )
    ).json()) as ApiEnvelope<EyewearProduct>;
    assert.equal(afterRestock.data?.stock, 42);

    // Create product
    const createRes = await makeAdminCreateProductHandler(deps)(
      new Request('http://localhost:3000/api/admin/products', {
        method: 'POST',
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookie },
        body: JSON.stringify({
          name: 'New Cache Test Frame',
          slug: 'new-cache-test-frame',
          sku: 'NCTF-001',
          brandLine: 'Studio',
          description: 'Fresh frame added via admin API.',
          price: 175,
          stock: 8,
          status: 'active',
          categoryTags: ['eyeglasses'],
          shape: 'round',
          lensType: 'clear',
          deliveryNote: 'Ships in 2 days',
          features: ['Lightweight acetate'],
          specifications: products[0]!.specifications,
          swatches: [{ id: 'noir', name: 'Noir', hex: '#111111', pattern: 'solid' }],
        }),
      })
    );
    assert.equal(createRes.status, 201);
    const afterCreate = (await (
      await listHandler(new Request('http://localhost:3000/api/products?limit=100'))
    ).json()) as ApiEnvelope<{ items: EyewearProduct[] }>;
    assert.equal(afterCreate.data?.items.length, 2);

    // Deactivate product
    const statusRes = await makeAdminSetProductStatusHandler(deps)(
      new Request(`http://localhost:3000/api/admin/products/${targetId}/status`, {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookie },
        body: JSON.stringify({ status: 'inactive' }),
      }),
      idCtx
    );
    assert.equal(statusRes.status, 200);
    const afterDeactivate = await detailHandler(
      new Request(`http://localhost:3000/api/products/${targetSlug}`),
      { params: Promise.resolve({ slug: targetSlug }) }
    );
    assert.equal(afterDeactivate.status, 404);

    // Delete product
    const deleteRes = await makeAdminDeleteProductHandler(deps)(
      new Request(`http://localhost:3000/api/admin/products/${targetId}`, {
        method: 'DELETE',
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookie },
      }),
      idCtx
    );
    assert.equal(deleteRes.status, 200);
    const afterDelete = (await (
      await listHandler(new Request('http://localhost:3000/api/products?limit=100'))
    ).json()) as ApiEnvelope<{ items: EyewearProduct[] }>;
    assert.equal(afterDelete.data?.items.length, 1);
  });

  it('invalidates catalog cache on inventory adjustment and non-replay order placement', async () => {
    const authDeps = createMemoryAuthDeps();
    const { cookie, findUser } = await createAdminSessionCookie(authDeps);
    let invalidations = 0;

    const inventoryStore: AdminInventoryStore = {
      async listInventory() {
        return {
          items: [],
          total: 0,
          summary: {
            totalProducts: 0,
            totalUnits: 0,
            inStock: 0,
            lowStock: 0,
            outOfStock: 0,
          },
        };
      },
      async adjustStock(id) {
        return {
          item: {
            id,
            slug: 'frame',
            sku: 'SKU-1',
            name: 'Frame',
            brandLine: 'Studio',
            shape: 'round',
            stock: 15,
            lowStockThreshold: 5,
            stockState: 'in-stock',
            status: 'active',
            swatchCount: 1,
            stockTracking: 'pooled',
          },
          movement: {
            id: 'mov-1',
            productId: id,
            sku: 'SKU-1',
            productName: 'Frame',
            type: 'add',
            previousStock: 10,
            newStock: 15,
            delta: 5,
            reason: 'Restocked shipment',
            actorName: 'Admin',
            actorEmail: 'admin-perf@example.com',
            createdAt: new Date().toISOString(),
          },
        };
      },
      async updateThreshold() {
        return null;
      },
      async listMovements() {
        return { items: [], total: 0 };
      },
    };

    const invDeps: AdminInventoryDeps = {
      sessionStore: authDeps.deps.sessionStore,
      findUser,
      inventoryStore,
      rateLimiter: new RateLimiter(),
      invalidateCatalogCache: () => {
        invalidations += 1;
      },
    };

    const invRes = await makeAdminAdjustInventoryHandler(invDeps)(
      new Request('http://localhost:3000/api/admin/inventory/prod-1/adjust', {
        method: 'POST',
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookie },
        body: JSON.stringify({
          mode: 'add',
          quantity: 5,
          reason: 'Restocked shipment',
        }),
      }),
      { params: Promise.resolve({ id: 'prod-1' }) }
    );
    assert.equal(invRes.status, 200);
    assert.equal(invalidations, 1);

    let replayFlag = false;
    const orderStore: OrderStore = {
      async createOrderFromCart() {
        return {
          order: { orderNumber: 'LUM-1001' } as never,
          idempotentReplay: replayFlag,
        };
      },
      async listUserOrders() {
        return [];
      },
      async findOwnedOrder() {
        return { orderNumber: 'LUM-1001' } as never;
      },
      async findLastOrder() {
        return null;
      },
    };

    const orderDeps: OrderDeps = {
      sessionStore: authDeps.deps.sessionStore,
      userStore: authDeps.deps.userStore,
      rateLimiter: new RateLimiter(),
      orderStore,
      invalidateCatalogCache: () => {
        invalidations += 1;
      },
    };

    const orderBody = JSON.stringify({
      contact: {
        email: 'shopper@example.com',
        firstName: 'Jordan',
        lastName: 'Taylor',
        phone: '555-234-5678',
      },
      shippingAddress: {
        country: 'United States',
        street: '742 Evergreen Terrace',
        apartment: 'Apt 4B',
        city: 'San Francisco',
        state: 'CA',
        zipCode: '94107',
      },
      shippingMethodId: 'standard',
      payment: {
        method: 'card',
        cardBrand: 'Visa',
        cardLast4: '4242',
      },
    });

    const firstOrder = await makePlaceOrderHandler(orderDeps)(
      new Request('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: SAME_ORIGIN_HEADERS,
        body: orderBody,
      })
    );
    assert.equal(firstOrder.status, 201);
    assert.equal(invalidations, 2);

    replayFlag = true;
    const replayOrder = await makePlaceOrderHandler(orderDeps)(
      new Request('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: SAME_ORIGIN_HEADERS,
        body: orderBody,
      })
    );
    assert.equal(replayOrder.status, 200);
    assert.equal(invalidations, 2, 'idempotent order replay must not re-invalidate catalog cache');
  });
});
