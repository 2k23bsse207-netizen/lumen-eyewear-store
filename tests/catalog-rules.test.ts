import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCollectionFilter,
  buildProductFilter,
  collectionQuerySchema,
  parseSlugParam,
  productQuerySchema,
  scoreRelatedProducts,
  sortSpecFor,
  type CollectionSubFilterInput,
  type ProductFilterInput,
  type ProductSort,
} from '@/lib/api/catalogQuery';
import {
  applyCollectionSubFilters,
  filterCatalogProducts,
  type CatalogFilterState,
  type CollectionSubFilterState,
} from '@/lib/catalogFilter';
import { ApiError } from '@/lib/api/response';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import {
  COLLECTIONS,
  getCollectionBySlug,
  getInitialCatalogProducts,
  getProductsForCollection,
  getRelatedProducts,
} from '@/lib/data';
import type { CollectionDefinition } from '@/types/eyewear';
import { evaluateQuery, ids, toCatalogDocs, type Doc } from './helpers/mongoQuery';

// Client-side reference list: what StoreContext/CollectionPageClient operate on.
const catalog = getInitialCatalogProducts();
// DB-shaped fixtures, plus one inactive product every customer query must drop.
const baseDocs = toCatalogDocs(catalog);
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

function collectionDef(overrides: Partial<CollectionDefinition> = {}): CollectionDefinition {
  return {
    slug: 'test-collection',
    title: 'Test Collection',
    subtitle: 'Test',
    description: 'Synthetic collection for rule parity.',
    bannerBg: '#ffffff',
    ...overrides,
  };
}

function apiCollectionIds(
  collection: CollectionDefinition,
  sub: CollectionSubFilterInput = {},
  sort: ProductSort = 'relevance'
): string[] {
  return evaluateQuery(docs, {
    filter: buildCollectionFilter(collection, sub),
    sort: sortSpecFor(sort),
  }).map((doc) => doc.sourceId as string);
}

function clientCollectionIds(collection: CollectionDefinition): string[] {
  return getProductsForCollection(collection, catalog).map((product) => product.id);
}

function stateToQuery(state: CatalogFilterState): ProductFilterInput {
  return {
    ...(state.searchQuery.trim() ? { q: state.searchQuery.trim() } : {}),
    ...(state.activeFilter ? { tag: state.activeFilter } : {}),
    ...(state.activeShape ? { shape: state.activeShape } : {}),
    ...(state.maxPrice !== null ? { maxPrice: state.maxPrice } : {}),
    ...(state.favoritesOnly
      ? { favoritesOnly: true, ids: state.favorites.join(',') }
      : {}),
  };
}

function stateToSub(state: CollectionSubFilterState): CollectionSubFilterInput {
  return {
    ...(state.selectedShapes.length > 0 ? { shape: state.selectedShapes.join(',') } : {}),
    ...(state.selectedSizes.length > 0 ? { sizes: state.selectedSizes } : {}),
    price: state.priceFilter,
    ...(state.onSaleOnly ? { onSale: true } : {}),
  };
}

describe('Phase 2: query validation', () => {
  it('applies product query defaults and coerces query-string values', () => {
    assert.deepEqual(productQuerySchema.parse({}), {
      sort: 'relevance',
      page: 1,
      limit: 12,
    });
    assert.deepEqual(
      productQuerySchema.parse({ q: ' ava ', sort: 'price-asc', page: '3', limit: '5' }),
      { q: 'ava', sort: 'price-asc', page: 3, limit: 5 }
    );
    assert.deepEqual(productQuerySchema.parse({ favoritesOnly: 'true' }).favoritesOnly, true);
    assert.deepEqual(productQuerySchema.parse({ favoritesOnly: 'false' }).favoritesOnly, false);
  });

  it('rejects invalid product query values', () => {
    const invalid = [
      { page: '0' },
      { limit: '1000' },
      { sort: 'cheapest' },
      { favoritesOnly: 'maybe' },
      { maxPrice: '-1' },
      { q: '' },
    ];
    for (const value of invalid) {
      assert.equal(
        productQuerySchema.safeParse(value).success,
        false,
        `expected rejection for ${JSON.stringify(value)}`
      );
    }
  });

  it('defaults collection queries to full pages and validates size/price/onSale', () => {
    assert.deepEqual(collectionQuerySchema.parse({}), {
      price: 'all',
      sort: 'relevance',
      page: 1,
      limit: 100,
    });
    assert.deepEqual(collectionQuerySchema.parse({ size: 'Wide,Narrow' }).size, [
      'Wide',
      'Narrow',
    ]);
    assert.equal(collectionQuerySchema.parse({ onSale: 'true' }).onSale, true);

    for (const value of [
      { size: 'Huge' },
      { price: 'cheap' },
      { onSale: 'yes' },
      { limit: '101' },
      { sort: 'cheapest' },
    ]) {
      assert.equal(
        collectionQuerySchema.safeParse(value).success,
        false,
        `expected rejection for ${JSON.stringify(value)}`
      );
    }
  });

  it('parseSlugParam validates slug format and decodes percent-encoding', () => {
    assert.equal(parseSlugParam('round-aviator'), 'round-aviator');
    assert.equal(parseSlugParam('under-30'), 'under-30');
    for (const bad of ['Round Aviator', '../admin', 'foo%20bar', '', 'a b']) {
      assert.throws(
        () => parseSlugParam(bad),
        (err: unknown) => err instanceof ApiError && err.status === 400,
        `expected 400 for ${JSON.stringify(bad)}`
      );
    }
  });
});

describe('Phase 2: product filter rules (server port of client filtering)', () => {
  it('always excludes inactive products, even with no other filters', () => {
    const matched = evaluateQuery(docs, { filter: buildProductFilter({}) });
    assert.equal(matched.length, catalog.length, 'all 14 active products, no inactive');
    assert.ok(!ids(matched).includes('ghost-inactive'));
    assert.ok(matched.every((doc) => doc.status === 'active'));
  });

  it('searches name, brandLine, shape, and tags case-insensitively (substring)', () => {
    const target = catalog[0];

    const byName = evaluateQuery(docs, {
      filter: buildProductFilter({ q: target.name.slice(0, 6).toUpperCase() }),
    });
    assert.ok(ids(byName).includes(target.id), 'uppercased name fragment must match');

    const byShape = evaluateQuery(docs, { filter: buildProductFilter({ q: 'round' }) });
    assert.ok(byShape.length > 0);
    assert.ok(
      byShape.every(
        (doc) =>
          (doc.name as string).toLowerCase().includes('round') ||
          (doc.brandLine as string).toLowerCase().includes('round') ||
          (doc.shape as string).includes('round') ||
          (doc.categoryTags as string[]).some((t) => t.includes('round'))
      ),
      'every hit must contain q in a searched field'
    );

    const byTag = evaluateQuery(docs, { filter: buildProductFilter({ q: 'on-sale' }) });
    assert.ok(byTag.length > 0, 'tag substring must match');
    assert.ok(
      byTag.every((doc) =>
        (doc.categoryTags as string[]).some((t) => t.includes('on-sale'))
      )
    );

    // Regex metacharacters are literal, like String.includes.
    assert.deepEqual(evaluateQuery(docs, { filter: buildProductFilter({ q: '(' }) }), []);
  });

  it('filters by tag-or-shape, shape list, max price, and favorites ids', () => {
    const byTag = evaluateQuery(docs, { filter: buildProductFilter({ tag: 'best-sellers' }) });
    const expectedTag = catalog
      .filter(
        (p) => p.categoryTags.includes('best-sellers') || p.shape === ('best-sellers' as never)
      )
      .map((p) => p.id);
    assert.deepEqual(ids(byTag), expectedTag);

    const byShape = evaluateQuery(docs, {
      filter: buildProductFilter({ shape: 'round,cat-eye' }),
    });
    assert.deepEqual(
      ids(byShape),
      catalog.filter((p) => ['round', 'cat-eye'].includes(p.shape)).map((p) => p.id)
    );

    const byPrice = evaluateQuery(docs, { filter: buildProductFilter({ maxPrice: 25 }) });
    assert.ok(byPrice.every((doc) => (doc.price as number) <= 25));
    assert.deepEqual(
      ids(byPrice),
      catalog.filter((p) => p.price <= 25).map((p) => p.id)
    );

    const favorites = evaluateQuery(
      docs,
      { filter: buildProductFilter({ favoritesOnly: true, ids: 'prod-1124125,trend-662011' }) }
    );
    assert.deepEqual(ids(favorites), ['prod-1124125', 'trend-662011']);

    // No favorites selected -> matches nothing (client behavior).
    assert.deepEqual(
      evaluateQuery(docs, { filter: buildProductFilter({ favoritesOnly: true }) }),
      []
    );
  });

  it('parity: filterCatalogProducts (client) === buildProductFilter (server)', () => {
    const base: CatalogFilterState = {
      favoritesOnly: false,
      favorites: [],
      activeShape: null,
      maxPrice: null,
      activeFilter: null,
      searchQuery: '',
    };
    const states: Array<{ label: string; state: CatalogFilterState }> = [
      { label: 'no filters', state: base },
      { label: 'search round', state: { ...base, searchQuery: 'round' } },
      { label: 'search uppercased', state: { ...base, searchQuery: 'LUMEN' } },
      { label: 'search brand line', state: { ...base, searchQuery: catalog[0].brandLine } },
      { label: 'search regex chars', state: { ...base, searchQuery: '(' } },
      { label: 'tag filter', state: { ...base, activeFilter: 'sunglasses' } },
      { label: 'shape-as-filter', state: { ...base, activeFilter: 'round' } },
      { label: 'active shape', state: { ...base, activeShape: 'cat-eye' } },
      { label: 'max price', state: { ...base, maxPrice: 30 } },
      { label: 'fractional max price', state: { ...base, maxPrice: 24.5 } },
      { label: 'favorites only', state: { ...base, favoritesOnly: true, favorites: ['prod-1124125'] } },
      { label: 'favorites empty', state: { ...base, favoritesOnly: true, favorites: [] } },
      {
        label: 'combined',
        state: {
          favoritesOnly: true,
          favorites: catalog.slice(0, 6).map((p) => p.id),
          activeShape: null,
          maxPrice: 40,
          activeFilter: 'best-sellers',
          searchQuery: 'e',
        },
      },
    ];

    for (const { label, state } of states) {
      const clientIds = filterCatalogProducts(catalog, state).map((p) => p.id);
      const serverIds = evaluateQuery(docs, {
        filter: buildProductFilter(stateToQuery(state)),
      }).map((doc) => doc.sourceId);
      assert.deepEqual(serverIds, clientIds, label);
    }
  });
});

describe('Phase 2: sort parity (4 sorts)', () => {
  const sub = (overrides: Partial<CollectionSubFilterState> = {}): CollectionSubFilterState => ({
    onSaleOnly: false,
    selectedShapes: [],
    selectedSizes: [],
    priceFilter: 'all',
    sortBy: 'relevance',
    ...overrides,
  });

  it('sortSpecFor matches the client sorts over the same catalog order', () => {
    for (const sortBy of ['relevance', 'price-asc', 'price-desc', 'rating'] as const) {
      const clientIds = applyCollectionSubFilters(catalog, sub({ sortBy })).map((p) => p.id);
      const serverIds = evaluateQuery(docs, {
        filter: buildProductFilter({}),
        sort: sortSpecFor(sortBy),
      }).map((doc) => doc.sourceId);
      assert.deepEqual(serverIds, clientIds, sortBy);
    }
  });
});

describe('Phase 2: collection rule parity (server port of getProductsForCollection)', () => {
  it('mirrors every shipped collection definition (all 39, one pass per rule in use)', () => {
    assert.equal(COLLECTIONS.length, 39);
    for (const collection of COLLECTIONS) {
      assert.deepEqual(
        apiCollectionIds(collection),
        clientCollectionIds(collection),
        collection.slug
      );
    }
  });

  it('onlyDiscounted: stored original price or on-sale tag', () => {
    const collection = collectionDef({ onlyDiscounted: true });
    assert.deepEqual(apiCollectionIds(collection), clientCollectionIds(collection));
    assert.ok(apiCollectionIds(collection).length > 0, 'fixture must exercise the rule');
  });

  it('shapeFilter: exact shape match', () => {
    const collection = collectionDef({ shapeFilter: 'cat-eye' });
    assert.deepEqual(apiCollectionIds(collection), clientCollectionIds(collection));
    assert.ok(
      apiCollectionIds(collection).every((id) => {
        const product = catalog.find((p) => p.id === id);
        return product?.shape === 'cat-eye';
      })
    );
  });

  it('maxPrice: price ceiling inclusive', () => {
    const collection = collectionDef({ maxPrice: 20 });
    assert.deepEqual(apiCollectionIds(collection), clientCollectionIds(collection));
    assert.ok(
      apiCollectionIds(collection).every((id) => (catalog.find((p) => p.id === id)?.price ?? 999) <= 20)
    );
  });

  it('lensTypes: lens tint whitelist (no shipped collection uses it; synthetic)', () => {
    const collection = collectionDef({ lensTypes: ['clear', 'bluelight'] });
    assert.deepEqual(apiCollectionIds(collection), clientCollectionIds(collection));
    assert.ok(apiCollectionIds(collection).length > 0);
  });

  it('requiredTags: any-match across tags and shape', () => {
    const collection = collectionDef({ requiredTags: ['sports', 'round'] });
    assert.deepEqual(apiCollectionIds(collection), clientCollectionIds(collection));
    // Includes the shape branch: round-shaped products qualify without the tag.
    assert.ok(
      apiCollectionIds(collection).some((id) => catalog.find((p) => p.id === id)?.shape === 'round')
    );
    assert.ok(
      apiCollectionIds(collection).some((id) =>
        catalog.find((p) => p.id === id)?.categoryTags.includes('sports')
      )
    );
  });

  it('inactive products are excluded from collection results', () => {
    assert.ok(!apiCollectionIds(collectionDef({})).includes('ghost-inactive'));
    assert.ok(!apiCollectionIds(collectionDef({ onlyDiscounted: true })).includes('ghost-inactive'));
  });

  it('parity: sidebar sub-filters + sort against the client implementation', () => {
    const sub = (overrides: Partial<CollectionSubFilterState> = {}): CollectionSubFilterState => ({
      onSaleOnly: false,
      selectedShapes: [],
      selectedSizes: [],
      priceFilter: 'all',
      sortBy: 'relevance',
      ...overrides,
    });
    const states: Array<{ label: string; state: CollectionSubFilterState }> = [
      { label: 'on sale only', state: sub({ onSaleOnly: true }) },
      { label: 'shape', state: sub({ selectedShapes: ['round'] }) },
      { label: 'shape multi', state: sub({ selectedShapes: ['round', 'square'] }) },
      { label: 'size', state: sub({ selectedSizes: ['Wide'] }) },
      { label: 'size multi', state: sub({ selectedSizes: ['Narrow', 'Medium'] }) },
      { label: 'price under-20', state: sub({ priceFilter: 'under-20' }) },
      { label: 'price under-30', state: sub({ priceFilter: 'under-30' }) },
      { label: 'price 30-plus', state: sub({ priceFilter: '30-plus' }) },
      { label: 'sort price-asc', state: sub({ sortBy: 'price-asc' }) },
      { label: 'sort price-desc', state: sub({ sortBy: 'price-desc' }) },
      { label: 'sort rating', state: sub({ sortBy: 'rating' }) },
      {
        label: 'combined',
        state: sub({
          onSaleOnly: true,
          selectedShapes: ['round', 'square'],
          selectedSizes: ['Narrow', 'Wide'],
          priceFilter: 'under-30',
          sortBy: 'price-asc',
        }),
      },
    ];

    const bases = [collectionDef({}), getCollectionBySlug('sunglasses')!];
    for (const base of bases) {
      for (const { label, state } of states) {
        const clientIds = applyCollectionSubFilters(
          getProductsForCollection(base, catalog),
          state
        ).map((p) => p.id);
        const serverIds = evaluateQuery(docs, {
          filter: buildCollectionFilter(base, stateToSub(state)),
          sort: sortSpecFor(state.sortBy),
        }).map((doc) => doc.sourceId);
        assert.deepEqual(serverIds, clientIds, `${base.slug}: ${label}`);
      }
    }
  });
});

describe('Phase 2: related-products scoring parity', () => {
  const candidates = docs.map((doc) => toProductDto(doc as unknown as ProductRecord));

  it('scoreRelatedProducts matches getRelatedProducts for every catalog product', () => {
    for (const product of catalog) {
      const client = getRelatedProducts(product, 4, catalog).map((p) => p.id);
      const server = scoreRelatedProducts(product, candidates, 4).map((p) => p.id);
      assert.deepEqual(server, client, product.slug);
    }
  });

  it('honors the limit and excludes the source product and inactive candidates', () => {
    const product = catalog[0];
    const limited = scoreRelatedProducts(product, candidates, 2);
    assert.equal(limited.length, 2);
    assert.ok(limited.every((p) => p.id !== product.id));
    assert.ok(!limited.some((p) => p.id === 'ghost-inactive'));
    assert.equal(scoreRelatedProducts(product, candidates, 4).length, 4);
  });
});
