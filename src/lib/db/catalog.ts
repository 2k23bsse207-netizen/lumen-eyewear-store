import { connectToDatabase } from '@/lib/db/mongoose';
import { ProductModel } from '@/models/Product';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import {
  buildCollectionFilter,
  buildProductFilter,
  scoreRelatedProducts,
  sortSpecFor,
  type CollectionSubFilterInput,
  type ProductFilterInput,
  type ProductSort,
} from '@/lib/api/catalogQuery';
import type { CollectionDefinition, EyewearProduct } from '@/types/eyewear';

/**
 * Phase 2 shared catalog data layer (D11): the single Mongo-backed product
 * source used by REST routes and by server components (PDP, collection pages)
 * that read the database directly. Customer-facing reads are always
 * `status: 'active'`; DTOs never expose internal document fields.
 */

export interface ProductListInput extends ProductFilterInput {
  sort: ProductSort;
  page: number;
  limit: number;
  skip: number;
}

export interface CollectionListInput extends CollectionSubFilterInput {
  sort?: ProductSort;
  skip: number;
  limit: number;
}

export interface CatalogPageResult {
  items: EyewearProduct[];
  total: number;
}

/** Injectable so route tests run against an in-memory fake instead of Mongo. */
export interface CatalogSource {
  listProducts(input: ProductListInput): Promise<CatalogPageResult>;
  getProductBySlug(slug: string): Promise<EyewearProduct | null>;
  getRelatedProducts(product: EyewearProduct, limit: number): Promise<EyewearProduct[]>;
  getCollectionProducts(
    collection: CollectionDefinition,
    input: CollectionListInput
  ): Promise<CatalogPageResult>;
}

function toDtoList(docs: unknown): EyewearProduct[] {
  return (docs as ProductRecord[]).map(toProductDto);
}

export const mongoCatalog: CatalogSource = {
  async listProducts(input) {
    await connectToDatabase();
    const filter = buildProductFilter(input);
    const [docs, total] = await Promise.all([
      ProductModel.find(filter)
        .sort(sortSpecFor(input.sort))
        .skip(input.skip)
        .limit(input.limit)
        .lean(),
      ProductModel.countDocuments(filter),
    ]);
    return { items: toDtoList(docs), total };
  },

  async getProductBySlug(slug) {
    await connectToDatabase();
    const doc = await ProductModel.findOne({ slug, status: 'active' }).lean();
    return doc ? toProductDto(doc as ProductRecord) : null;
  },

  async getRelatedProducts(product, limit) {
    await connectToDatabase();
    // Catalog-sized candidate fetch keeps scoring byte-identical to the
    // storefront's `getRelatedProducts` (parity tests pin it).
    const docs = await ProductModel.find({ status: 'active' }).sort({ _id: 1 }).lean();
    return scoreRelatedProducts(product, toDtoList(docs), limit);
  },

  async getCollectionProducts(collection, input) {
    await connectToDatabase();
    const filter = buildCollectionFilter(collection, input);
    const [docs, total] = await Promise.all([
      ProductModel.find(filter)
        .sort(sortSpecFor(input.sort ?? 'relevance'))
        .skip(input.skip)
        .limit(input.limit)
        .lean(),
      ProductModel.countDocuments(filter),
    ]);
    return { items: toDtoList(docs), total };
  },
};
