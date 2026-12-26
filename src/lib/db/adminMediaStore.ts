import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { ProductModel } from '@/models/Product';
import type { StoredProductImageAsset } from '@/models/subschemas';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import { ApiError } from '@/lib/api/response';
import {
  applyMediaReorderAndMetadata,
  toPlainImageAsset,
  type AdminMediaStore,
  type MediaReorderParsed,
  type MediaTargetLookup,
} from '@/lib/api/adminMediaService';
import type { EyewearProduct } from '@/types/eyewear';

function buildProductLookupFilter(rawId: string): Record<string, unknown> {
  const trimmed = rawId.trim();
  const orFilters: Array<Record<string, unknown>> = [{ sourceId: trimmed }];
  if (Types.ObjectId.isValid(trimmed)) {
    orFilters.push({ _id: new Types.ObjectId(trimmed) });
  }
  return { $or: orFilters };
}

export const mongoAdminMediaStore: AdminMediaStore = {
  async getMediaTarget(
    productId: string,
    swatchId?: string
  ): Promise<MediaTargetLookup | null> {
    await connectToDatabase();
    const doc = await ProductModel.findOne(buildProductLookupFilter(productId)).lean();
    if (!doc) return null;

    const record = doc as ProductRecord;
    const dto = toProductDto(record);

    if (swatchId) {
      const swatch = (record.swatches ?? []).find((s) => s.id === swatchId);
      if (!swatch) return null;
      return {
        productId: String(record._id),
        product: dto,
        swatchId,
        currentAssets: (swatch.images ?? []).map((img) => toPlainImageAsset(img)),
      };
    }

    return {
      productId: String(record._id),
      product: dto,
      currentAssets: (record.galleryImages ?? []).map((img) => toPlainImageAsset(img)),
    };
  },

  async appendMediaAssets(
    productId: string,
    swatchId: string | undefined,
    assets: StoredProductImageAsset[],
    setFirstAsCover: boolean
  ): Promise<EyewearProduct | null> {
    await connectToDatabase();
    const existing = await ProductModel.findOne(buildProductLookupFilter(productId));
    if (!existing) return null;

    if (swatchId) {
      const swatchIdx = existing.swatches.findIndex((s) => s.id === swatchId);
      if (swatchIdx === -1) {
        throw new ApiError('Frame color swatch not found.', 404);
      }
      const swatch = existing.swatches[swatchIdx]!;
      const nextImages: StoredProductImageAsset[] = [
        ...(swatch.images ?? []).map((img) => toPlainImageAsset(img)),
        ...assets.map((img) => toPlainImageAsset(img)),
      ].map((img, idx) => ({ ...img, sortOrder: idx }));
      swatch.images = nextImages;

      if (setFirstAsCover && assets[0]) {
        swatch.coverImageId = assets[0].id;
        swatch.coverImageUrl = assets[0].url;
      } else if (!swatch.coverImageId && nextImages[0]) {
        swatch.coverImageId = nextImages[0].id;
        swatch.coverImageUrl = nextImages[0].url;
      }
      existing.markModified('swatches');
    } else {
      const nextGallery: StoredProductImageAsset[] = [
        ...(existing.galleryImages ?? []).map((img) => toPlainImageAsset(img)),
        ...assets.map((img) => toPlainImageAsset(img)),
      ].map((img, idx) => ({ ...img, sortOrder: idx }));
      existing.galleryImages = nextGallery;
      existing.images = nextGallery.map((img) => img.url);

      if (setFirstAsCover && assets[0]) {
        existing.coverImageId = assets[0].id;
        existing.imageUrl = assets[0].url;
      } else if (!existing.coverImageId && nextGallery[0]) {
        existing.coverImageId = nextGallery[0].id;
        existing.imageUrl = nextGallery[0].url;
      }
    }

    await existing.save();
    return toProductDto(existing.toObject() as ProductRecord);
  },

  async reorderAndUpdateMedia(
    productId: string,
    input: MediaReorderParsed
  ): Promise<EyewearProduct | null> {
    await connectToDatabase();
    const existing = await ProductModel.findOne(buildProductLookupFilter(productId));
    if (!existing) return null;

    if (input.swatchId) {
      const swatchIdx = existing.swatches.findIndex((s) => s.id === input.swatchId);
      if (swatchIdx === -1) {
        throw new ApiError('Frame color swatch not found.', 404);
      }
      const swatch = existing.swatches[swatchIdx]!;
      const nextImages = applyMediaReorderAndMetadata(swatch.images ?? [], input);
      swatch.images = nextImages;

      if (input.coverImageId === null) {
        swatch.coverImageId = undefined;
        swatch.coverImageUrl = nextImages[0]?.url;
      } else if (input.coverImageId !== undefined) {
        const matched = nextImages.find((img) => img.id === input.coverImageId);
        if (!matched) {
          throw new ApiError(
            `Cover image "${input.coverImageId}" was not found in swatch "${input.swatchId}".`,
            400
          );
        }
        swatch.coverImageId = matched.id;
        swatch.coverImageUrl = matched.url;
      }
      existing.markModified('swatches');
    } else {
      const nextGallery = applyMediaReorderAndMetadata(
        existing.galleryImages ?? [],
        input
      );
      existing.galleryImages = nextGallery;
      existing.images = nextGallery.map((img) => img.url);

      if (input.coverImageId === null) {
        existing.set('coverImageId', undefined);
        if (nextGallery[0]?.url) {
          existing.imageUrl = nextGallery[0].url;
        } else {
          existing.set('imageUrl', undefined);
        }
      } else if (input.coverImageId !== undefined) {
        const matched = nextGallery.find((img) => img.id === input.coverImageId);
        if (!matched) {
          throw new ApiError(
            `Cover image "${input.coverImageId}" was not found in product gallery.`,
            400
          );
        }
        existing.coverImageId = matched.id;
        existing.imageUrl = matched.url;
      }
    }

    await existing.save();
    return toProductDto(existing.toObject() as ProductRecord);
  },

  async removeMediaAsset(
    productId: string,
    assetId: string,
    swatchId?: string
  ): Promise<{ product: EyewearProduct; removedStorageKey?: string } | null> {
    await connectToDatabase();
    const existing = await ProductModel.findOne(buildProductLookupFilter(productId));
    if (!existing) return null;

    let removedStorageKey: string | undefined;

    if (swatchId) {
      const swatchIdx = existing.swatches.findIndex((s) => s.id === swatchId);
      if (swatchIdx === -1) return null;
      const swatch = existing.swatches[swatchIdx]!;
      const current = swatch.images ?? [];
      const target = current.find((img) => img.id === assetId);
      if (!target) return null;

      removedStorageKey = target.storageKey;
      const nextImages = current
        .filter((img) => img.id !== assetId)
        .map((img, idx) => ({ ...toPlainImageAsset(img), sortOrder: idx }));
      swatch.images = nextImages;

      if (swatch.coverImageId === assetId) {
        swatch.coverImageId = nextImages[0]?.id;
        swatch.coverImageUrl = nextImages[0]?.url;
      }
      existing.markModified('swatches');
    } else {
      const current = existing.galleryImages ?? [];
      const target = current.find((img) => img.id === assetId);
      if (!target) return null;

      removedStorageKey = target.storageKey;
      const nextGallery = current
        .filter((img) => img.id !== assetId)
        .map((img, idx) => ({ ...toPlainImageAsset(img), sortOrder: idx }));
      existing.galleryImages = nextGallery;
      existing.images = nextGallery.map((img) => img.url);

      if (existing.coverImageId === assetId) {
        if (nextGallery[0]) {
          existing.coverImageId = nextGallery[0].id;
          existing.imageUrl = nextGallery[0].url;
        } else {
          existing.set('coverImageId', undefined);
          existing.set('imageUrl', undefined);
        }
      }
    }

    await existing.save();
    return {
      product: toProductDto(existing.toObject() as ProductRecord),
      ...(removedStorageKey ? { removedStorageKey } : {}),
    };
  },
};
