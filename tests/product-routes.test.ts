import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createCollectionProductsHandler,
  createProductDetailHandler,
  createProductsHandler,
  createRelatedProductsHandler,
} from '@/lib/api/catalogRoutes';
import {
  MAX_FILTER_LIST_COUNT,
  MAX_FILTER_VALUE_LENGTH,
  MAX_IDS_COUNT,
  MAX_IDS_VALUE_LENGTH,
  MAX_SEARCH_QUERY_LENGTH,
  buildCollectionFilter,
  buildProductFilter,
  scoreRelatedProducts,
  sortSpecFor,
} from '@/lib/api/catalogQuery';
import type { CatalogSource } from '@/lib/db/catalog';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import type { ApiEnvelope } from '@/lib/api/response';
import type { EyewearProduct } from '@/types/eyewear';
import { getInitialCatalogProducts } from '@/lib/data';
import { evaluateQuery, toCatalogDocs, type Doc } from './helpers/mongoQuery';

// DB-shaped fixtures: the 14 seeded products plus one inactive document that
// must never surface in any customer-facing response.
const baseDocs = toCatalogDocs();
const docs: Doc[] = [
  ...baseDocs,
  {
    ...baseDocs[0],
    _id: 999,
    sourceId: 'ghost-inactive',
    slug: 'ghost-inactive',
    sku: 'GHOST-1',
    status: 'inactive',
  },
];

const catalog = getInitialCatalogProducts();
const firstProduct = catalog[0];

/** In-memory CatalogSource: same builders + evaluator the Mongo impl uses. */
function fakeCatalog(source: Doc[]): CatalogSource {
  const dto = (doc: Doc): EyewearProduct => toProductDto(doc as unknown as ProductRecord);
  const count = (filter: Record<string, unknown>) =>
    evaluateQuery(source, { filter }).length;

  return {
    async listProducts(input) {
      const filter = buildProductFilter(input);
      const items = evaluateQuery(source, {
        filter,
        sort: sortSpecFor(input.sort),
        skip: input.skip,
        limit: input.limit,
      });
      return { items: items.map(dto), total: count(filter) };
    },
    async getProductBySlug(slug) {
      const doc = source.find((d) => d.slug === slug && d.status === 'active');
      return doc ? dto(doc) : null;
    },
    async getRelatedProducts(product, limit) {
      const candidates = source
        .filter((d) => d.status === 'active')
        .map(dto);
      return scoreRelatedProducts(product, candidates, limit);
    },
    async getCollectionProducts(collection, input) {
      const filter = buildCollectionFilter(collection, input);
      const items = evaluateQuery(source, {
        filter,
        sort: sortSpecFor(input.sort ?? 'relevance'),
        skip: input.skip,
        limit: input.limit,
      });
      return { items: items.map(dto), total: count(filter) };
    },
  };
}

const catalogSource = fakeCatalog(docs);
const listHandler = createProductsHandler(catalogSource);
const detailHandler = createProductDetailHandler(catalogSource);
const relatedHandler = createRelatedProductsHandler(catalogSource);
const collectionHandler = createCollectionProductsHandler(catalogSource);

function slugCtx(slug: string): { params: Promise<{ slug: string }> } {
  return { params: Promise.resolve({ slug }) };
}

const ALLOWED_PRODUCT_KEYS = [
  'id',
  'slug',
  'sku',
  'name',
  'brandLine',
  'price',
  'originalPrice',
  'rating',
  'reviewCount',
  'badge',
  'deliveryNote',
  'shape',
  'lensType',
  'categoryTags',
  'swatches',
  'description',
  'features',
  'specifications',
  'stock',
  'status',
  'imageUrl',
  // Product media (Sub-Phase A): optional, present only when the source has assets.
  'coverImageId',
  'galleryImages',
];

function assertCleanProductShape(item: Record<string, unknown>): void {
  for (const key of Object.keys(item)) {
    assert.ok(
      ALLOWED_PRODUCT_KEYS.includes(key),
      `unexpected field in response: ${key}`
    );
  }
  assert.ok(!('_id' in item));
  assert.ok(!('sourceId' in item));
  assert.ok(!('images' in item));
  assert.ok(!('createdAt' in item));
  assert.equal(typeof item.id, 'string');
  assert.equal(typeof item.reviewCount, 'string');
}

async function readEnvelope<T>(
  response: Response
): Promise<{ status: number; body: ApiEnvelope<T> }> {
  return { status: response.status, body: (await response.json()) as ApiEnvelope<T> };
}

interface ProductListData {
  items: EyewearProduct[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

describe('GET /api/products', () => {
  it('serves all 14 seeded products with the shared envelope and no internal fields', async () => {
    const { status, body } = await readEnvelope<ProductListData>(
      await listHandler(new Request('http://localhost/api/products?limit=100'))
    );
    assert.equal(status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.message, 'OK');

    const data = body.data!;
    assert.equal(data.total, 14);
    assert.equal(data.items.length, 14);
    assert.equal(data.page, 1);
    assert.equal(data.limit, 100);
    assert.equal(data.totalPages, 1);
    assert.equal(data.hasMore, false);

    for (const item of data.items) assertCleanProductShape(item as unknown as Record<string, unknown>);

    // D1: legacy frontend ids preserved via sourceId.
    const ids = data.items.map((item) => item.id);
    assert.ok(ids.includes('prod-1124125'), 'guest default favorite id must resolve');
    assert.equal(new Set(ids).size, ids.length, 'ids must be unique');
    assert.ok(!ids.includes('ghost-inactive'), 'inactive products must be excluded');

    // reviewCount serialized exactly as the frontend expects (string, k-suffix).
    const formatted = data.items.find((item) => item.reviewCount.endsWith('k'));
    assert.ok(formatted, 'at least one product has a k-formatted review count');
    assert.match(formatted!.reviewCount, /^\d+(\.\d+)?k$/);
  });

  it('paginates with Phase 1 defaults (page 1, limit 12)', async () => {
    const first = await readEnvelope<ProductListData>(
      await listHandler(new Request('http://localhost/api/products'))
    );
    assert.equal(first.body.data!.items.length, 12);
    assert.equal(first.body.data!.total, 14);
    assert.equal(first.body.data!.totalPages, 2);
    assert.equal(first.body.data!.hasMore, true);

    const second = await readEnvelope<ProductListData>(
      await listHandler(new Request('http://localhost/api/products?page=2'))
    );
    assert.equal(second.body.data!.items.length, 2);
    assert.equal(second.body.data!.page, 2);
    assert.equal(second.body.data!.hasMore, false);

    const beyond = await readEnvelope<ProductListData>(
      await listHandler(new Request('http://localhost/api/products?page=3&limit=12'))
    );
    assert.equal(beyond.body.data!.items.length, 0);
    assert.equal(beyond.body.data!.total, 14);
    assert.equal(beyond.body.data!.hasMore, false);
  });

  it('applies search, filters, and sort server-side', async () => {
    const target = firstProduct;
    const search = await readEnvelope<ProductListData>(
      await listHandler(
        new Request(`http://localhost/api/products?q=${encodeURIComponent(target.name.slice(0, 6))}`)
      )
    );
    assert.ok(search.body.data!.items.some((item) => item.id === target.id));

    const sorted = await readEnvelope<ProductListData>(
      await listHandler(new Request('http://localhost/api/products?sort=price-desc&limit=100'))
    );
    const prices = sorted.body.data!.items.map((item) => item.price);
    const expected = evaluateQuery(docs, {
      filter: buildProductFilter({}),
      sort: sortSpecFor('price-desc'),
    }).map((doc) => doc.sourceId);
    assert.deepEqual(
      sorted.body.data!.items.map((item) => item.id),
      expected
    );
    assert.deepEqual([...prices].sort((a, b) => b - a), prices, 'descending prices');

    const favorites = await readEnvelope<ProductListData>(
      await listHandler(
        new Request('http://localhost/api/products?favoritesOnly=true&ids=prod-1124125')
      )
    );
    assert.deepEqual(
      favorites.body.data!.items.map((item) => item.id),
      ['prod-1124125']
    );

    const noFavorites = await readEnvelope<ProductListData>(
      await listHandler(new Request('http://localhost/api/products?favoritesOnly=true'))
    );
    assert.equal(noFavorites.body.data!.items.length, 0);
    assert.equal(noFavorites.body.data!.total, 0);
  });

  it('rejects invalid query parameters with the 400 envelope', async () => {
    for (const query of ['page=0', 'limit=1000', 'sort=cheapest', 'favoritesOnly=maybe']) {
      const { status, body } = await readEnvelope(
        await listHandler(new Request(`http://localhost/api/products?${query}`))
      );
      assert.equal(status, 400, query);
      assert.equal(body.ok, false);
      assert.equal(body.status, 400);
      assert.ok(body.message.length > 0, query);
      assert.equal(body.data, undefined);
    }
  });
});

describe('GET /api/products/:slug', () => {
  it('returns the product DTO for an active slug', async () => {
    const { status, body } = await readEnvelope<EyewearProduct>(
      await detailHandler(
        new Request(`http://localhost/api/products/${firstProduct.slug}`),
        slugCtx(firstProduct.slug)
      )
    );
    assert.equal(status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data!.id, firstProduct.id);
    assert.equal(body.data!.slug, firstProduct.slug);
    assert.equal(body.data!.name, firstProduct.name);
    assert.equal(body.data!.reviewCount, firstProduct.reviewCount);
    assertCleanProductShape(body.data! as unknown as Record<string, unknown>);
  });

  it('returns 404 for unknown and inactive slugs', async () => {
    for (const slug of ['does-not-exist', 'ghost-inactive']) {
      const { status, body } = await readEnvelope(
        await detailHandler(new Request(`http://localhost/api/products/${slug}`), slugCtx(slug))
      );
      assert.equal(status, 404, slug);
      assert.equal(body.ok, false);
      assert.equal(body.message, 'Product not found.');
      assert.equal(body.data, undefined);
    }
  });

  it('returns 400 for malformed slugs', async () => {
    for (const slug of ['Bad%20Slug', '..%2Fadmin', '']) {
      const { status, body } = await readEnvelope(
        await detailHandler(new Request('http://localhost/api/products/x'), slugCtx(slug))
      );
      assert.equal(status, 400, slug);
      assert.equal(body.ok, false);
    }
  });
});

describe('GET /api/products/:slug/related', () => {
  it('returns scored related products without the source or inactive items', async () => {
    const { status, body } = await readEnvelope<EyewearProduct[]>(
      await relatedHandler(
        new Request(`http://localhost/api/products/${firstProduct.slug}/related`),
        slugCtx(firstProduct.slug)
      )
    );
    assert.equal(status, 200);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data!.length > 0 && body.data!.length <= 4);
    assert.ok(body.data!.every((item) => item.id !== firstProduct.id));
    assert.ok(body.data!.every((item) => item.id !== 'ghost-inactive'));
    for (const item of body.data!) assertCleanProductShape(item as unknown as Record<string, unknown>);

    const limited = await readEnvelope<EyewearProduct[]>(
      await relatedHandler(
        new Request(`http://localhost/api/products/${firstProduct.slug}/related?limit=2`),
        slugCtx(firstProduct.slug)
      )
    );
    assert.equal(limited.body.data!.length, 2);
  });

  it('returns 404 for unknown slugs and 400 for bad params', async () => {
    const missing = await readEnvelope(
      await relatedHandler(
        new Request('http://localhost/api/products/nope/related'),
        slugCtx('nope')
      )
    );
    assert.equal(missing.status, 404);

    const badLimit = await readEnvelope(
      await relatedHandler(
        new Request(`http://localhost/api/products/${firstProduct.slug}/related?limit=0`),
        slugCtx(firstProduct.slug)
      )
    );
    assert.equal(badLimit.status, 400);
  });
});

describe('GET /api/collections/:slug/products', () => {
  it('returns collection-filtered products with the shared envelope', async () => {
    const { status, body } = await readEnvelope<ProductListData>(
      await collectionHandler(
        new Request('http://localhost/api/collections/sunglasses/products'),
        slugCtx('sunglasses')
      )
    );
    assert.equal(status, 200);
    assert.equal(body.ok, true);

    const data = body.data!;
    assert.equal(data.total, 2, 'sunglasses collection matches 2 seeded products');
    assert.equal(data.limit, 100, 'collections default to full pages');
    for (const item of data.items) assertCleanProductShape(item as unknown as Record<string, unknown>);
    assert.ok(
      data.items.every((item) => item.categoryTags.includes('sunglasses')),
      'requiredTags rule applied server-side'
    );
    assert.ok(!data.items.some((item) => item.id === 'ghost-inactive'));
  });

  it('applies sidebar sub-filters, sort, and pagination server-side', async () => {
    const cheap = await readEnvelope<ProductListData>(
      await collectionHandler(
        new Request('http://localhost/api/collections/eyeglasses/products?price=under-20&sort=price-asc'),
        slugCtx('eyeglasses')
      )
    );
    const prices = cheap.body.data!.items.map((item) => item.price);
    assert.equal(prices.length, 3, 'price bucket parity with the client filter');
    assert.ok(prices.every((price) => price <= 20));
    assert.deepEqual([...prices].sort((a, b) => a - b), prices, 'ascending prices');

    const wide = await readEnvelope<ProductListData>(
      await collectionHandler(
        new Request('http://localhost/api/collections/eyeglasses/products?size=Wide'),
        slugCtx('eyeglasses')
      )
    );
    assert.equal(wide.body.data!.items.length, 1);
    assert.equal(wide.body.data!.items[0].specifications.sizeLabel, 'Wide');

    const paged = await readEnvelope<ProductListData>(
      await collectionHandler(
        new Request('http://localhost/api/collections/eyeglasses/products?limit=5'),
        slugCtx('eyeglasses')
      )
    );
    assert.equal(paged.body.data!.items.length, 5);
    assert.equal(paged.body.data!.total, 12);
    assert.equal(paged.body.data!.totalPages, 3);
    assert.equal(paged.body.data!.hasMore, true);
  });

  it('returns 404 for unknown collections and 400 for malformed slugs/params', async () => {
    const unknown = await readEnvelope(
      await collectionHandler(
        new Request('http://localhost/api/collections/not-a-collection/products'),
        slugCtx('not-a-collection')
      )
    );
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.message, 'Collection not found.');

    const malformed = await readEnvelope(
      await collectionHandler(
        new Request('http://localhost/api/collections/x/products'),
        slugCtx('Bad%20Slug')
      )
    );
    assert.equal(malformed.status, 400);

    const badSize = await readEnvelope(
      await collectionHandler(
        new Request('http://localhost/api/collections/sunglasses/products?size=Huge'),
        slugCtx('sunglasses')
      )
    );
    assert.equal(badSize.status, 400);
  });
});

// Stage 2 hardening: catalog query bounds. Without these, a crafted `ids`
// or filter list could drive oversized Mongo $in / $regex operations.
describe('catalog query limits', () => {
  it('rejects an over-long search query', async () => {
    const res = await listHandler(
      new Request(`http://localhost/api/products?q=${'a'.repeat(MAX_SEARCH_QUERY_LENGTH + 1)}`)
    );
    assert.equal(res.status, 400);
  });

  it('rejects an over-long filter value', async () => {
    const res = await listHandler(
      new Request(`http://localhost/api/products?shape=${'a'.repeat(MAX_FILTER_VALUE_LENGTH + 1)}`)
    );
    assert.equal(res.status, 400);
  });

  it('accepts ids up to MAX_IDS_COUNT but rejects more', async () => {
    const many = Array.from({ length: MAX_IDS_COUNT + 1 }, (_, i) => `sku-${i}`).join(',');
    const tooMany = await listHandler(new Request(`http://localhost/api/products?ids=${many}`));
    assert.equal(tooMany.status, 400);

    const boundary = Array.from({ length: MAX_IDS_COUNT }, (_, i) => `sku-${i}`).join(',');
    const ok = await listHandler(new Request(`http://localhost/api/products?ids=${boundary}`));
    assert.equal(ok.status, 200);
  });

  it('rejects an ids payload over the byte cap', async () => {
    const res = await listHandler(
      new Request(`http://localhost/api/products?ids=${'x'.repeat(MAX_IDS_VALUE_LENGTH + 1)}`)
    );
    assert.equal(res.status, 400);
  });

  it('rejects a filter list longer than MAX_FILTER_LIST_COUNT', async () => {
    const shapes = Array.from({ length: MAX_FILTER_LIST_COUNT + 1 }, (_, i) => `shape-${i}`).join(',');
    const res = await listHandler(new Request(`http://localhost/api/products?shape=${shapes}`));
    assert.equal(res.status, 400);
  });

  it('caps a collection size list at the allowed frame sizes', async () => {
    const res = await collectionHandler(
      new Request('http://localhost/api/collections/sunglasses/products?size=Narrow,Medium,Wide,Huge'),
      slugCtx('sunglasses')
    );
    assert.equal(res.status, 400);
  });
});
