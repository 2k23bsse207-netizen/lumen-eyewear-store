import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { ProductModel, type ProductStatus } from '@/models/Product';
import { OrderModel } from '@/models/Order';
import { ReviewModel } from '@/models/Review';
import { StockMovementModel } from '@/models/StockMovement';
import { CartModel } from '@/models/Cart';
import { UserModel } from '@/models/User';
import { CampaignModel } from '@/models/Campaign';
import type { StoredProductImageAsset } from '@/models/subschemas';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import { roundCurrency } from '@/lib/quickViewPricing';
import { ApiError } from '@/lib/api/response';
import { getMediaStorageProvider, type MediaStorageProvider } from '@/lib/media/storage';
import { collectProductStorageKeys } from '@/lib/api/adminMediaService';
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
  mergeFrameSpecifications,
  type AdminProductListInput,
  type AdminProductStore,
  type NormalizedAdminProductCreate,
  type NormalizedAdminProductUpdate,
} from '@/lib/api/adminProductService';
import type { EyewearProduct, FrameSpecifications, ProductImageAsset } from '@/types/eyewear';

/**
 * Re-attaches server-side `storageKey` values from persisted image assets onto
 * incoming client-supplied assets matched by `id` (since DTOs strip `storageKey`).
 * Pure helper exported for unit testing.
 */
export function preserveImageAssetStorageKeys(
  incoming: ReadonlyArray<ProductImageAsset>,
  existing: ReadonlyArray<StoredProductImageAsset> | undefined
): StoredProductImageAsset[] {
  const keyById = new Map<string, string>();
  for (const asset of existing ?? []) {
    if (asset.id && typeof asset.storageKey === 'string' && asset.storageKey.trim()) {
      keyById.set(asset.id, asset.storageKey.trim());
    }
  }
  return incoming.map((asset) => {
    const existingKey = keyById.get(asset.id);
    return existingKey ? { ...asset, storageKey: existingKey } : { ...asset };
  });
}

/**
 * Pure helper returning deduplicated storage keys that existed before an edit
 * and are no longer referenced anywhere on the saved product document.
 */
export function findRemovedStorageKeys(
  previousKeys: ReadonlyArray<string>,
  nextKeys: ReadonlyArray<string>
): string[] {
  const nextSet = new Set(nextKeys.map((k) => k.trim()).filter(Boolean));
  const removed = new Set<string>();
  for (const key of previousKeys) {
    const trimmed = key.trim();
    if (trimmed && !nextSet.has(trimmed)) {
      removed.add(trimmed);
    }
  }
  return Array.from(removed);
}

export interface ProductReferenceCounts {
  orders: number;
  reviews: number;
  stockMovements: number;
  carts: number;
  wishlists: number;
}

export function hasProductReferences(counts: ProductReferenceCounts): boolean {
  return (
    counts.orders > 0 ||
    counts.reviews > 0 ||
    counts.stockMovements > 0 ||
    counts.carts > 0 ||
    counts.wishlists > 0
  );
}

export function formatProductReferenceError(counts: ProductReferenceCounts): string {
  const reasons: string[] = [];
  if (counts.orders > 0) reasons.push(`${counts.orders} order${counts.orders === 1 ? '' : 's'}`);
  if (counts.reviews > 0) reasons.push(`${counts.reviews} review${counts.reviews === 1 ? '' : 's'}`);
  if (counts.stockMovements > 0) {
    reasons.push(
      `${counts.stockMovements} stock movement${counts.stockMovements === 1 ? '' : 's'}`
    );
  }
  if (counts.carts > 0) reasons.push(`${counts.carts} cart${counts.carts === 1 ? '' : 's'}`);
  if (counts.wishlists > 0) {
    reasons.push(
      `${counts.wishlists} customer wishlist${counts.wishlists === 1 ? '' : 's'}`
    );
  }
  return `Cannot permanently delete this product because it is referenced by ${reasons.join(
    ', '
  )}. Archive it instead to preserve historical records.`;
}

async function checkProductReferences(productObjectId: Types.ObjectId): Promise<ProductReferenceCounts> {
  const [orders, reviews, stockMovements, carts, wishlists] = await Promise.all([
    OrderModel.countDocuments({ 'items.productId': productObjectId }),
    ReviewModel.countDocuments({ productId: productObjectId }),
    StockMovementModel.countDocuments({ productId: productObjectId }),
    CartModel.countDocuments({ 'items.productId': productObjectId }),
    UserModel.countDocuments({ wishlistProductIds: productObjectId }),
  ]);
  return { orders, reviews, stockMovements, carts, wishlists };
}

async function findKeysReferencedElsewhere(
  candidateKeys: ReadonlyArray<string>,
  excludedProductId?: Types.ObjectId
): Promise<Set<string>> {
  const referenced = new Set<string>();
  if (candidateKeys.length === 0) return referenced;

  const productFilter: Record<string, unknown> = {
    $or: [
      { 'galleryImages.storageKey': { $in: candidateKeys } },
      { 'swatches.images.storageKey': { $in: candidateKeys } },
      { 'model3d.asset.storageKey': { $in: candidateKeys } },
      { 'model3d.referenceImages.storageKey': { $in: candidateKeys } },
      { 'swatches.model3d.asset.storageKey': { $in: candidateKeys } },
      { 'swatches.model3d.referenceImages.storageKey': { $in: candidateKeys } },
    ],
  };
  if (excludedProductId) {
    productFilter._id = { $ne: excludedProductId };
  }

  const [otherProducts, campaigns] = await Promise.all([
    ProductModel.find(productFilter)
      .select(
        'galleryImages.storageKey swatches.images.storageKey model3d.asset.storageKey model3d.referenceImages.storageKey swatches.model3d.asset.storageKey swatches.model3d.referenceImages.storageKey'
      )
      .lean(),
    CampaignModel.find({
      $or: [
        { 'media.desktop.storageKey': { $in: candidateKeys } },
        { 'media.tablet.storageKey': { $in: candidateKeys } },
        { 'media.mobile.storageKey': { $in: candidateKeys } },
      ],
    })
      .select('media.desktop.storageKey media.tablet.storageKey media.mobile.storageKey')
      .lean(),
  ]);

  const candidateSet = new Set(candidateKeys);
  for (const prod of otherProducts) {
    for (const key of collectProductStorageKeys(prod)) {
      if (candidateSet.has(key)) referenced.add(key);
    }
  }
  for (const camp of campaigns) {
    const media = camp.media as
      | {
          desktop?: { storageKey?: string };
          tablet?: { storageKey?: string };
          mobile?: { storageKey?: string };
        }
      | undefined;
    for (const k of [
      media?.desktop?.storageKey,
      media?.tablet?.storageKey,
      media?.mobile?.storageKey,
    ]) {
      if (typeof k === 'string' && candidateSet.has(k.trim())) {
        referenced.add(k.trim());
      }
    }
  }
  return referenced;
}

/**
 * Deletes only storage keys no longer referenced anywhere in MongoDB.
 * Failures are logged safely (without secrets or credentials) and never throw.
 */
export async function cleanupOrphanedStorageKeys(
  candidateKeys: ReadonlyArray<string>,
  options: {
    excludedProductId?: Types.ObjectId;
    storageProvider?: Pick<MediaStorageProvider, 'delete'>;
    findReferenced?: (keys: ReadonlyArray<string>) => Promise<Set<string>>;
    logWarning?: (message: string) => void;
  } = {}
): Promise<{ deleted: string[]; skipped: string[]; failed: string[] }> {
  const uniqueKeys = Array.from(new Set(candidateKeys.map((k) => k.trim()).filter(Boolean)));
  if (uniqueKeys.length === 0) return { deleted: [], skipped: [], failed: [] };

  const deleted: string[] = [];
  const skipped: string[] = [];
  const failed: string[] = [];
  const logWarning = options.logWarning ?? ((msg: string) => console.warn(msg));

  let stillReferenced = new Set<string>();
  try {
    stillReferenced = options.findReferenced
      ? await options.findReferenced(uniqueKeys)
      : await findKeysReferencedElsewhere(uniqueKeys, options.excludedProductId);
  } catch (err) {
    // If reference verification fails, skip deletion rather than risk breaking live references.
    const detail = err instanceof Error ? err.message.slice(0, 120) : 'unknown error';
    logWarning(`[media-cleanup] Skipped storage cleanup because reference check failed: ${detail}`);
    return { deleted, skipped: uniqueKeys, failed };
  }

  const provider = options.storageProvider ?? getMediaStorageProvider();
  for (const key of uniqueKeys) {
    if (stillReferenced.has(key)) {
      skipped.push(key);
      continue;
    }
    try {
      await provider.delete(key);
      deleted.push(key);
    } catch (err) {
      failed.push(key);
      const rawMessage = err instanceof Error ? err.message : 'unknown error';
      // Never log secrets or long raw provider dumps.
      const safeDetail = rawMessage
        .replace(/api_secret=[^&\s]+/gi, 'api_secret=[redacted]')
        .replace(/authorization:\s*[^\s]+/gi, 'authorization:[redacted]')
        .replace(/Bearer\s+[^\s]+/gi, 'Bearer [redacted]')
        .slice(0, 160);
      logWarning(`[media-cleanup] Failed to delete orphaned asset "${key}": ${safeDetail}`);
    }
  }

  return { deleted, skipped, failed };
}

export function buildProductLookupFilter(rawId: string): Record<string, unknown> {
  const trimmed = rawId.trim();
  const orFilters: Array<Record<string, unknown>> = [{ sourceId: trimmed }];
  if (Types.ObjectId.isValid(trimmed)) {
    orFilters.push({ _id: new Types.ObjectId(trimmed) });
  }
  return { $or: orFilters };
}

/**
 * Variant-tracked products carry a stock quantity on every swatch and keep the
 * product-level `stock` as their sum. Returns the sum when every swatch is
 * tracked, `null` for pooled products (no swatch carries stock — enforced by
 * the all-or-nothing rule in `swatchesArraySchema`).
 */
export function variantStockTotal(
  swatches: ReadonlyArray<{ stock?: number }> | undefined | null
): number | null {
  if (!swatches || swatches.length === 0) return null;
  let total = 0;
  for (const sw of swatches) {
    if (typeof sw.stock !== 'number' || !Number.isInteger(sw.stock) || sw.stock < 0) {
      return null;
    }
    total += sw.stock;
  }
  return total;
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

export function mapMongoWriteError(error: unknown): never {
  if (error instanceof ApiError) throw error;
  if (isDuplicateKeyError(error)) {
    const keys = Object.keys(error.keyPattern ?? error.keyValue ?? {});
    if (keys.includes('slug')) {
      throw new ApiError('A product with this URL slug already exists.', 409);
    }
    if (keys.includes('swatches.sku')) {
      throw new ApiError('A frame colour variant with this SKU already exists.', 409);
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
  const [total, active, draft, inactive, archived, lowStock] = await Promise.all([
    ProductModel.countDocuments({}),
    ProductModel.countDocuments({ status: 'active' }),
    ProductModel.countDocuments({ status: 'draft' }),
    ProductModel.countDocuments({ status: 'inactive' }),
    ProductModel.countDocuments({ status: 'archived' }),
    ProductModel.countDocuments({ stock: { $lte: ADMIN_LOW_STOCK_THRESHOLD } }),
  ]);
  return { total, active, draft, inactive, archived, lowStock };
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
    // Variant-tracked inputs own the product-level total; pooled inputs keep theirs.
    const variantTotal = variantStockTotal(input.swatches);
    try {
      const created = await ProductModel.create({
        name: input.name,
        slug: input.slug,
        sku: input.sku,
        brandLine: input.brandLine,
        description: input.description,
        price: input.price,
        ...(input.originalPrice !== undefined ? { originalPrice: input.originalPrice } : {}),
        stock: variantTotal ?? input.stock,
        status: input.status,
        categoryTags: input.categoryTags,
        ...(input.shape !== undefined ? { shape: input.shape } : {}),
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
        ...(input.customizationSettings !== undefined
          ? { customizationSettings: input.customizationSettings }
          : {}),
        ...(input.relatedProductsConfig !== undefined
          ? { relatedProductsConfig: input.relatedProductsConfig }
          : {}),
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

    // Capture old storage keys before mutating so removed assets can be cleaned up after save.
    const previousStorageKeys = collectProductStorageKeys(existing);

    // Cross-field price check against the persisted document for partial updates.
    const nextPrice = input.price ?? existing.price;
    const nextOriginalPrice =
      input.originalPrice === null
        ? undefined
        : input.originalPrice !== undefined
        ? input.originalPrice
        : existing.originalPrice;

    if (
      typeof nextOriginalPrice === 'number' &&
      typeof nextPrice === 'number' &&
      nextPrice > 0 &&
      nextOriginalPrice <= nextPrice
    ) {
      throw new ApiError('Original price must be greater than active price.', 400);
    }

    const nextSwatchesForCheck = input.swatches ?? existing.swatches;
    if (typeof nextPrice === 'number' && nextPrice > 0) {
      for (const sw of nextSwatchesForCheck) {
        if (roundCurrency(nextPrice + (sw.priceDelta ?? 0)) < 0.01) {
          throw new ApiError(
            `Swatch "${sw.name}" price adjustment would reduce frame price below $0.01.`,
            400
          );
        }
      }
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
      const currentSpecsRaw = existing.specifications as
        | (Partial<FrameSpecifications> & { toObject?: () => Partial<FrameSpecifications> })
        | undefined;
      const currentSpecs =
        typeof currentSpecsRaw?.toObject === 'function'
          ? currentSpecsRaw.toObject()
          : currentSpecsRaw;
      existing.set(
        'specifications',
        mergeFrameSpecifications(currentSpecs, input.specifications)
      );
    }
    if (input.swatches !== undefined) {
      const existingSwatchById = new Map(
        (existing.swatches ?? []).map((sw) => [sw.id, sw])
      );
      existing.swatches = input.swatches.map((sw) => {
        const prevSwatch = existingSwatchById.get(sw.id);
        return {
          ...sw,
          ...(sw.images !== undefined
            ? {
                images: preserveImageAssetStorageKeys(
                  sw.images,
                  prevSwatch?.images
                ),
              }
            : {}),
          // 3D model overrides are managed by dedicated endpoints and preserved
          // across ordinary product edits that submit the swatch list.
          ...(prevSwatch?.model3d ? { model3d: prevSwatch.model3d } : {}),
        };
      });
    }
    if (input.customizationSettings === null) {
      existing.set('customizationSettings', undefined);
    } else if (input.customizationSettings !== undefined) {
      existing.set('customizationSettings', input.customizationSettings);
    }
    if (input.relatedProductsConfig === null) {
      existing.set('relatedProductsConfig', undefined);
    } else if (input.relatedProductsConfig !== undefined) {
      existing.set('relatedProductsConfig', input.relatedProductsConfig);
    }

    // Variant-tracked products recompute the product-level total from their
    // swatches so the pooled field can never drift from the per-colour sums.
    const nextVariantTotal = variantStockTotal(existing.swatches);
    if (nextVariantTotal !== null) existing.stock = nextVariantTotal;

    if (input.galleryImages !== undefined) {
      existing.galleryImages = preserveImageAssetStorageKeys(
        input.galleryImages,
        existing.galleryImages
      );
      existing.images = existing.galleryImages.map((img) => img.url);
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
    } catch (error) {
      mapMongoWriteError(error);
    }

    const nextStorageKeys = collectProductStorageKeys(existing);
    const removedStorageKeys = findRemovedStorageKeys(previousStorageKeys, nextStorageKeys);
    if (removedStorageKeys.length > 0) {
      await cleanupOrphanedStorageKeys(removedStorageKeys, {
        excludedProductId: existing._id as Types.ObjectId,
      });
    }

    return toProductDto(existing.toObject() as ProductRecord);
  },

  async deleteProduct(id: string): Promise<AdminProductDeletePayload | null> {
    await connectToDatabase();
    const keyProjection =
      'galleryImages.storageKey swatches.images.storageKey model3d.asset.storageKey model3d.referenceImages.storageKey swatches.model3d.asset.storageKey swatches.model3d.referenceImages.storageKey';
    const target = await ProductModel.findOne(buildProductLookupFilter(id))
      .select(`_id sourceId ${keyProjection}`)
      .lean();
    if (!target) return null;

    const refs = await checkProductReferences(target._id as Types.ObjectId);
    if (hasProductReferences(refs)) {
      throw new ApiError(formatProductReferenceError(refs), 409);
    }

    const deleted = await ProductModel.findByIdAndDelete(target._id)
      .select(`_id sourceId ${keyProjection}`)
      .lean();
    if (!deleted) return null;

    const storageKeys = collectProductStorageKeys(deleted);
    if (storageKeys.length > 0) {
      await cleanupOrphanedStorageKeys(storageKeys, {
        excludedProductId: deleted._id as Types.ObjectId,
      });
    }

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

    // Pooled-only endpoint: variant-tracked totals are owned by their swatches,
    // so a product-level adjust would desync the sum invariant.
    const current = await ProductModel.findOne(lookup).select('swatches.stock').lean();
    if (!current) return null;
    if (variantStockTotal(current.swatches) !== null) {
      throw new ApiError(
        'This product tracks stock per frame colour. Adjust each colour on the Inventory page.',
        400
      );
    }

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
