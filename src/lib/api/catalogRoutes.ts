import { z } from 'zod';
import { apiHandler, apiOk, ApiError } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';
import { MAX_LIMIT, paginated, resolvePagination } from '@/lib/api/pagination';
import {
  buildCachedCatalogResponse,
  canonicalizeSearchParams,
  publicCatalogCache,
  type CatalogCache,
} from '@/lib/api/catalogCache';
import {
  collectionQuerySchema,
  parseSlugParam,
  productQuerySchema,
} from '@/lib/api/catalogQuery';
import { mongoCatalog, type CatalogSource } from '@/lib/db/catalog';
import { getCollectionBySlug } from '@/lib/data';

/**
 * Phase 2 product/collection route handlers. Kept out of `route.ts` files so
 * tests can bind them to an in-memory `CatalogSource`; each route file only
 * wires the factory to `mongoCatalog`.
 */

const relatedQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(4),
});

export interface CatalogRouteOptions {
  /** Override cache in tests; defaults to `publicCatalogCache` only for `mongoCatalog`. */
  cache?: CatalogCache | null;
}

function resolveRouteCache(
  deps: CatalogSource,
  options?: CatalogRouteOptions
): CatalogCache | null {
  if (options && 'cache' in options) {
    return options.cache ?? null;
  }
  return deps === mongoCatalog ? publicCatalogCache : null;
}

async function respondWithOptionalCache<T>(
  request: Request,
  cache: CatalogCache | null,
  key: string,
  loader: () => Promise<T>
): Promise<Response> {
  if (!cache) {
    return apiOk(await loader());
  }
  const entry = await cache.getOrLoad(key, loader);
  return buildCachedCatalogResponse(request, entry);
}

export function createProductsHandler(
  deps: CatalogSource = mongoCatalog,
  options?: CatalogRouteOptions
): (request: Request) => Promise<Response> {
  const cache = resolveRouteCache(deps, options);
  return apiHandler(async (request: Request) => {
    const query = parseQuery(productQuerySchema, request);
    const { page, limit, skip } = resolvePagination(query);
    const key = `products:${canonicalizeSearchParams(request)}`;
    return respondWithOptionalCache(request, cache, key, async () => {
      const { items, total } = await deps.listProducts({ ...query, page, limit, skip });
      return paginated(items, total, { page, limit });
    });
  });
}

export function createProductDetailHandler(
  deps: CatalogSource = mongoCatalog,
  options?: CatalogRouteOptions
): (request: Request, context: { params: Promise<{ slug: string }> }) => Promise<Response> {
  const cache = resolveRouteCache(deps, options);
  return apiHandler(
    async (request: Request, context: { params: Promise<{ slug: string }> }) => {
      const { slug } = await context.params;
      const normalizedSlug = parseSlugParam(slug);
      const key = `product:${normalizedSlug}`;
      return respondWithOptionalCache(request, cache, key, async () => {
        const product = await deps.getProductBySlug(normalizedSlug);
        if (!product) throw new ApiError('Product not found.', 404);
        return product;
      });
    }
  );
}

export function createRelatedProductsHandler(
  deps: CatalogSource = mongoCatalog,
  options?: CatalogRouteOptions
): (request: Request, context: { params: Promise<{ slug: string }> }) => Promise<Response> {
  const cache = resolveRouteCache(deps, options);
  return apiHandler(
    async (request: Request, context: { params: Promise<{ slug: string }> }) => {
      const { slug } = await context.params;
      const normalizedSlug = parseSlugParam(slug);
      const { limit } = parseQuery(relatedQuerySchema, request);
      const key = `related:${normalizedSlug}:${limit}`;
      return respondWithOptionalCache(request, cache, key, async () => {
        const product = await deps.getProductBySlug(normalizedSlug);
        if (!product) throw new ApiError('Product not found.', 404);
        return deps.getRelatedProducts(product, limit);
      });
    }
  );
}

export function createCollectionProductsHandler(
  deps: CatalogSource = mongoCatalog,
  options?: CatalogRouteOptions
): (request: Request, context: { params: Promise<{ slug: string }> }) => Promise<Response> {
  const cache = resolveRouteCache(deps, options);
  return apiHandler(
    async (request: Request, context: { params: Promise<{ slug: string }> }) => {
      const { slug } = await context.params;
      const normalizedSlug = parseSlugParam(slug);
      // D4: collection definitions stay static; only products come from Mongo.
      const collection = getCollectionBySlug(normalizedSlug);
      if (!collection) throw new ApiError('Collection not found.', 404);

      const query = parseQuery(collectionQuerySchema, request);
      const { page, limit, skip } = resolvePagination(query);
      const { size, ...filters } = query;
      const key = `collection:${normalizedSlug}:${canonicalizeSearchParams(request)}`;
      return respondWithOptionalCache(request, cache, key, async () => {
        const { items, total } = await deps.getCollectionProducts(collection, {
          ...filters,
          sizes: size,
          skip,
          limit,
        });
        return paginated(items, total, { page, limit });
      });
    }
  );
}
