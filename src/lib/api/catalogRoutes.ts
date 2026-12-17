import { z } from 'zod';
import { apiHandler, apiOk, ApiError } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';
import { MAX_LIMIT, paginated, resolvePagination } from '@/lib/api/pagination';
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

export function createProductsHandler(
  deps: CatalogSource = mongoCatalog
): (request: Request) => Promise<Response> {
  return apiHandler(async (request: Request) => {
    const query = parseQuery(productQuerySchema, request);
    const { page, limit, skip } = resolvePagination(query);
    const { items, total } = await deps.listProducts({ ...query, page, limit, skip });
    return apiOk(paginated(items, total, { page, limit }));
  });
}

export function createProductDetailHandler(
  deps: CatalogSource = mongoCatalog
): (request: Request, context: { params: Promise<{ slug: string }> }) => Promise<Response> {
  return apiHandler(
    async (_request: Request, context: { params: Promise<{ slug: string }> }) => {
      const { slug } = await context.params;
      const product = await deps.getProductBySlug(parseSlugParam(slug));
      if (!product) throw new ApiError('Product not found.', 404);
      return apiOk(product);
    }
  );
}

export function createRelatedProductsHandler(
  deps: CatalogSource = mongoCatalog
): (request: Request, context: { params: Promise<{ slug: string }> }) => Promise<Response> {
  return apiHandler(
    async (request: Request, context: { params: Promise<{ slug: string }> }) => {
      const { slug } = await context.params;
      const { limit } = parseQuery(relatedQuerySchema, request);
      const product = await deps.getProductBySlug(parseSlugParam(slug));
      if (!product) throw new ApiError('Product not found.', 404);
      const items = await deps.getRelatedProducts(product, limit);
      return apiOk(items);
    }
  );
}

export function createCollectionProductsHandler(
  deps: CatalogSource = mongoCatalog
): (request: Request, context: { params: Promise<{ slug: string }> }) => Promise<Response> {
  return apiHandler(
    async (request: Request, context: { params: Promise<{ slug: string }> }) => {
      const { slug } = await context.params;
      // D4: collection definitions stay static; only products come from Mongo.
      const collection = getCollectionBySlug(parseSlugParam(slug));
      if (!collection) throw new ApiError('Collection not found.', 404);

      const query = parseQuery(collectionQuerySchema, request);
      const { page, limit, skip } = resolvePagination(query);
      const { size, ...filters } = query;
      const { items, total } = await deps.getCollectionProducts(collection, {
        ...filters,
        sizes: size,
        skip,
        limit,
      });
      return apiOk(paginated(items, total, { page, limit }));
    }
  );
}
