import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { ProductModel, type ProductStatus } from '@/models/Product';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import { ApiError } from '@/lib/api/response';
import {
  ADMIN_LOW_STOCK_THRESHOLD,
  type AdminProductDeletePayload,
  type AdminProductSummaryCounts,
} from '@/lib/adminProductShared';
import {
  ADMIN_MAX_STOCK,
  type AdminProductRestockParsed,
} from '@/lib/api/adminProductSchema';
import {
  adminSortSpecFor,
  buildAdminProductFilter,
  type AdminProductListInput,
  type AdminProductStore,
  type NormalizedAdminProductCreate,
  type NormalizedAdminProductUpdate,
} from '@/lib/api/adminProductService';
import type { EyewearProduct } from '@/types/eyewear';

function buildProductLookupFilter(rawId: string): Record<string, unknown> {
  const trimmed = rawId.trim();
  const orFilters: Array<Record<string, unknown>> = [{ sourceId: trimmed }];
  if (Types.ObjectId.isValid(trimmed)) {
    orFilters.push({ _id: new Types.ObjectId(trimmed) });
  }
  return { $or: orFilters };
}

function isDuplicateKeyError(
  error: unknown
): error is { code: number; keyPattern?: Record<string, unknown>; keyValue?: Record<string, unknown> } {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 11000
  );
}

function mapMongoWriteError(error: unknown): never {
  if (error instanceof ApiError) throw error;
  if (isDuplicateKeyError(error)) {
    const keys = Object.keys(error.keyPattern ?? error.keyValue ?? {});
    if (keys.includes('slug')) {
      throw new ApiError('A product with this URL slug already exists.', 409);
    }
    if (keys.includes('sku')) {
      throw new ApiError('A product with this SKU already exists.', 409);
    }
    if (keys.includes('sourceId')) {
      throw new ApiError('A product with this legacy id already exists.', 409);
    }
    throw new ApiError('A product with these unique details already exists.', 409);
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'ValidationError'
  ) {
    const firstMsg = (error as { message?: string }).message || 'Invalid product data.';
    throw new ApiError(firstMsg.replace(/^Product validation failed:\s*/i, ''), 400);
  }
  throw error;
}

async function computeSummaryCounts(): Promise<AdminProductSummaryCounts> {
  const [total, active, inactive, lowStock] = await Promise.all([
    ProductModel.countDocuments({}),
    ProductModel.countDocuments({ status: 'active' }),
    ProductModel.countDocuments({ status: 'inactive' }),
    ProductModel.countDocuments({ stock: { $lte: ADMIN_LOW_STOCK_THRESHOLD } }),
  ]);
  return { total, active, inactive, lowStock };
}

export const mongoAdminProductStore: AdminProductStore = {
  async listProducts(input: AdminProductListInput) {
    await connectToDatabase();
    const filter = buildAdminProductFilter(input);
    const [docs, total, summary] = await Promise.all([
      ProductModel.find(filter)
        .sort(adminSortSpecFor(input.sort))
        .skip(input.skip)
        .limit(input.limit)
        .lean(),
      ProductModel.countDocuments(filter),
      computeSummaryCounts(),
    ]);
    return {
      items: (docs as ProductRecord[]).map(toProductDto),
      total,
      summary,
    };
  },

  async findById(id: string): Promise<EyewearProduct | null> {
    await connectToDatabase();
    const doc = await ProductModel.findOne(buildProductLookupFilter(id)).lean();
    return doc ? toProductDto(doc as ProductRecord) : null;
  },

  async createProduct(input: NormalizedAdminProductCreate): Promise<EyewearProduct> {
    await connectToDatabase();
    try {
      const created = await ProductModel.create({
        name: input.name,
        slug: input.slug,
        sku: input.sku,
        brandLine: input.brandLine,
        description: input.description,
        price: input.price,
        ...(input.originalPrice !== undefined ? { originalPrice: input.originalPrice } : {}),
        stock: input.stock,
        status: input.status,
        categoryTags: input.categoryTags,
        shape: input.shape,
        lensType: input.lensType,
        ...(input.badge !== undefined ? { badge: input.badge } : {}),
        deliveryNote: input.deliveryNote,
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.coverImageId !== undefined ? { coverImageId: input.coverImageId } : {}),
        galleryImages: input.galleryImages,
        images: input.galleryImages.map((img) => img.url),
        features: input.features,
        specifications: input.specifications,
        swatches: input.swatches,
        // rating & reviewCount stay server-managed via ProductModel defaults.
      });
      return toProductDto(created.toObject() as ProductRecord);
    } catch (error) {
      mapMongoWriteError(error);
    }
  },

  async updateProduct(
    id: string,
    input: NormalizedAdminProductUpdate
  ): Promise<EyewearProduct | null> {
    await connectToDatabase();
    const existing = await ProductModel.findOne(buildProductLookupFilter(id));
    if (!existing) return null;

    // Cross-field price check against the persisted document for partial updates.
    const nextPrice = input.price ?? existing.price;
    const nextOriginalPrice =
      input.originalPrice === null
        ? undefined
        : input.originalPrice !== undefined
        ? input.originalPrice
        : existing.originalPrice;

    if (typeof nextOriginalPrice === 'number' && nextOriginalPrice <= nextPrice) {
      throw new ApiError('Original price must be greater than active price.', 400);
    }

    // Cross-field media check for partial updates.
    const nextGallery =
      input.galleryImages !== undefined
        ? input.galleryImages
        : existing.galleryImages ?? [];

    let nextCoverImageId: string | undefined;
    if (input.coverImageId === null) {
      nextCoverImageId = undefined;
    } else if (input.coverImageId !== undefined) {
      nextCoverImageId = input.coverImageId;
    } else {
      nextCoverImageId = existing.coverImageId;
    }

    if (nextCoverImageId) {
      const matched = nextGallery.find((img) => img.id === nextCoverImageId);
      if (!matched) {
        if (input.coverImageId !== undefined && input.coverImageId !== null) {
          throw new ApiError(
            `coverImageId "${nextCoverImageId}" must reference an image in galleryImages.`,
            400
          );
        }
        // Existing cover was removed along with galleryImages update; clear it cleanly.
        nextCoverImageId = undefined;
      }
    }

    if (input.name !== undefined) existing.name = input.name;
    if (input.slug !== undefined) existing.slug = input.slug;
    if (input.sku !== undefined) existing.sku = input.sku;
    if (input.brandLine !== undefined) existing.brandLine = input.brandLine;
    if (input.description !== undefined) existing.description = input.description;
    if (input.price !== undefined) existing.price = input.price;
    if (input.originalPrice === null) {
      existing.set('originalPrice', undefined);
    } else if (input.originalPrice !== undefined) {
      existing.originalPrice = input.originalPrice;
    }
    if (input.stock !== undefined) existing.stock = input.stock;
    if (input.status !== undefined) existing.status = input.status;
    if (input.categoryTags !== undefined) existing.categoryTags = input.categoryTags;
    if (input.shape !== undefined) existing.shape = input.shape;
    if (input.lensType !== undefined) existing.lensType = input.lensType;
    if (input.badge === null) {
      existing.set('badge', undefined);
    } else if (input.badge !== undefined) {
      existing.badge = input.badge;
    }
    if (input.deliveryNote !== undefined) existing.deliveryNote = input.deliveryNote;
    if (input.features !== undefined) existing.features = input.features;
    if (input.specifications !== undefined) {
      existing.specifications = input.specifications;
    }
    if (input.swatches !== undefined) {
      existing.swatches = input.swatches;
    }

    if (input.galleryImages !== undefined) {
      existing.galleryImages = input.galleryImages;
      existing.images = input.galleryImages.map((img) => img.url);
    }

    if (nextCoverImageId) {
      existing.coverImageId = nextCoverImageId;
      const matched = nextGallery.find((img) => img.id === nextCoverImageId);
      if (matched) {
        existing.imageUrl = matched.url;
      }
    } else if (input.coverImageId === null || existing.coverImageId !== nextCoverImageId) {
      existing.set('coverImageId', undefined);
    }

    if (input.imageUrl === null) {
      existing.set('imageUrl', undefined);
    } else if (input.imageUrl !== undefined && !nextCoverImageId) {
      existing.imageUrl = input.imageUrl;
    } else if (
      input.galleryImages !== undefined &&
      !nextCoverImageId &&
      input.imageUrl === undefined
    ) {
      if (input.galleryImages[0]?.url) {
        existing.imageUrl = input.galleryImages[0].url;
      } else {
        existing.set('imageUrl', undefined);
      }
    }

    // Never touch sourceId, rating, or reviewCount on admin product edits.
    try {
      await existing.save();
      return toProductDto(existing.toObject() as ProductRecord);
    } catch (error) {
      mapMongoWriteError(error);
    }
  },

  async deleteProduct(id: string): Promise<AdminProductDeletePayload | null> {
    await connectToDatabase();
    const deleted = await ProductModel.findOneAndDelete(buildProductLookupFilter(id))
      .select('_id sourceId')
      .lean();
    if (!deleted) return null;
    return {
      deleted: true,
      id: deleted.sourceId ?? String(deleted._id),
    };
  },

  async setStatus(id: string, status: ProductStatus): Promise<EyewearProduct | null> {
    await connectToDatabase();
    const updated = await ProductModel.findOneAndUpdate(
      buildProductLookupFilter(id),
      { $set: { status } },
      { new: true, runValidators: true }
    ).lean();
    return updated ? toProductDto(updated as ProductRecord) : null;
  },

  async adjustStock(
    id: string,
    input: AdminProductRestockParsed
  ): Promise<EyewearProduct | null> {
    await connectToDatabase();
    const lookup = buildProductLookupFilter(id);

    if ('stock' in input) {
      const updated = await ProductModel.findOneAndUpdate(
        lookup,
        { $set: { stock: input.stock } },
        { new: true, runValidators: true }
      ).lean();
      return updated ? toProductDto(updated as ProductRecord) : null;
    }

    const { delta } = input;
    const stockGuard =
      delta < 0
        ? { stock: { $gte: -delta } }
        : { stock: { $lte: ADMIN_MAX_STOCK - delta } };

    const updated = await ProductModel.findOneAndUpdate(
      { $and: [lookup, stockGuard] },
      { $inc: { stock: delta } },
      { new: true, runValidators: true }
    ).lean();

    if (updated) {
      return toProductDto(updated as ProductRecord);
    }

    const exists = await ProductModel.exists(lookup);
    if (!exists) return null;

    throw new ApiError(
      delta < 0
        ? 'Stock adjustment would make inventory negative.'
        : `Stock quantity cannot exceed ${ADMIN_MAX_STOCK}.`,
      400
    );
  },
};
