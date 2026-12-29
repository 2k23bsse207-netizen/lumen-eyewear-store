import { connectToDatabase } from '@/lib/db/mongoose';
import { ProductModel } from '@/models/Product';
import type {
  StoredFrameSwatch,
  StoredModel3dReferenceImage,
  StoredProductModel3d,
} from '@/models/subschemas';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import { ApiError } from '@/lib/api/response';
import { buildProductLookupFilter, mapMongoWriteError } from '@/lib/db/adminProductStore';
import { MAX_MODEL3D_REFERENCE_IMAGES } from '@/lib/model3d/glb';
import type {
  AdminModel3dStore,
  Model3dReferenceResult,
  Model3dSaveResult,
  Model3dTargetLookup,
} from '@/lib/api/adminModel3dService';
import type { ProductImageAsset } from '@/types/eyewear';

type RawModelInput =
  | StoredProductModel3d
  | { toObject?: () => StoredProductModel3d }
  | { asset?: unknown }
  | null
  | undefined;

/** Converts a Mongoose subdocument or plain object into a plain stored model. */
export function toPlainModel3d(raw: RawModelInput): StoredProductModel3d | null {
  if (!raw || typeof raw !== 'object') return null;
  const plain =
    typeof (raw as { toObject?: unknown }).toObject === 'function'
      ? (raw as { toObject: () => StoredProductModel3d }).toObject()
      : (raw as StoredProductModel3d);
  if (!plain || typeof plain !== 'object' || !plain.asset) return null;
  const model = plain as StoredProductModel3d;
  return {
    ...model,
    config: { ...model.config },
    asset: { ...model.asset },
    referenceImages: Array.isArray(model.referenceImages)
      ? model.referenceImages.map((ref) => ({ ...ref }))
      : [],
  };
}

/** Hydrated swatch subdocuments expose `.set`; the stored type does not. */
function setSwatchModel3d(
  swatch: StoredFrameSwatch,
  model: StoredProductModel3d | undefined
): void {
  (swatch as unknown as { set: (path: string, value: unknown) => void }).set(
    'model3d',
    model
  );
}

function uniqueGalleryAssets(...lists: Array<ProductImageAsset[] | undefined>): ProductImageAsset[] {
  const seen = new Set<string>();
  const out: ProductImageAsset[] = [];
  for (const list of lists) {
    for (const asset of list ?? []) {
      if (!asset?.id || seen.has(asset.id)) continue;
      seen.add(asset.id);
      out.push({ ...asset });
    }
  }
  return out;
}

export const mongoAdminModel3dStore: AdminModel3dStore = {
  async getModel3dTarget(productId: string, swatchId?: string): Promise<Model3dTargetLookup | null> {
    await connectToDatabase();
    const doc = await ProductModel.findOne(buildProductLookupFilter(productId)).lean();
    if (!doc) return null;

    const record = doc as ProductRecord;
    const product = toProductDto(record);

    if (swatchId) {
      const swatch = (record.swatches ?? []).find((s) => s.id === swatchId);
      if (!swatch) return null;
      const swatchDto = product.swatches.find((s) => s.id === swatchId);
      return {
        productId: String(record._id),
        product,
        swatchId,
        model: toPlainModel3d(swatch.model3d),
        galleryAssets: uniqueGalleryAssets(swatchDto?.images, product.galleryImages),
      };
    }

    return {
      productId: String(record._id),
      product,
      model: toPlainModel3d(record.model3d),
      galleryAssets: uniqueGalleryAssets(product.galleryImages),
    };
  },

  async saveModel3d(productId: string, input): Promise<Model3dSaveResult | null> {
    await connectToDatabase();
    const existing = await ProductModel.findOne(buildProductLookupFilter(productId));
    if (!existing) return null;

    let existingModel: StoredProductModel3d | null = null;
    if (input.swatchId) {
      const swatch = existing.swatches.find((s) => s.id === input.swatchId);
      if (!swatch) {
        throw new ApiError('Product or frame color swatch not found.', 404);
      }
      existingModel = toPlainModel3d(swatch.model3d);
    } else {
      existingModel = toPlainModel3d(existing.model3d);
    }

    const now = new Date();
    const nextModel: StoredProductModel3d = {
      enabled: input.enabled,
      shape: input.shape,
      config: { ...input.config },
      asset: { ...input.asset },
      modelVersion: input.modelVersion,
      generatorVersion: input.generatorVersion,
      referenceImages: existingModel?.referenceImages ?? [],
      createdAt: existingModel?.createdAt ?? now,
      updatedAt: now,
    };

    if (input.swatchId) {
      const swatch = existing.swatches.find((s) => s.id === input.swatchId)!;
      setSwatchModel3d(swatch, nextModel);
      existing.markModified('swatches');
    } else {
      existing.set('model3d', nextModel);
      existing.markModified('model3d');
    }

    try {
      await existing.save();
    } catch (error) {
      mapMongoWriteError(error);
    }

    return {
      product: toProductDto(existing.toObject() as ProductRecord),
      replacedModelStorageKeys: existingModel?.asset?.storageKey ? [existingModel.asset.storageKey] : [],
    };
  },

  async setModel3dEnabled(productId: string, swatchId: string | undefined, enabled: boolean) {
    await connectToDatabase();
    const existing = await ProductModel.findOne(buildProductLookupFilter(productId));
    if (!existing) return null;

    const apply = (raw: RawModelInput, set: (next: StoredProductModel3d) => void): void => {
      const current = toPlainModel3d(raw);
      if (!current) {
        throw new ApiError('No 3D model has been saved for this scope.', 404);
      }
      set({ ...current, enabled, updatedAt: new Date() });
    };

    if (swatchId) {
      const swatch = existing.swatches.find((s) => s.id === swatchId);
      if (!swatch) {
        throw new ApiError('Product or frame color swatch not found.', 404);
      }
      apply(swatch.model3d, (next) => setSwatchModel3d(swatch, next));
      existing.markModified('swatches');
    } else {
      apply(existing.model3d, (next) => existing.set('model3d', next));
      existing.markModified('model3d');
    }

    try {
      await existing.save();
    } catch (error) {
      mapMongoWriteError(error);
    }
    return toProductDto(existing.toObject() as ProductRecord);
  },

  async deleteModel3d(productId: string, swatchId?: string) {
    await connectToDatabase();
    const existing = await ProductModel.findOne(buildProductLookupFilter(productId));
    if (!existing) return null;

    const current = swatchId
      ? toPlainModel3d(existing.swatches.find((s) => s.id === swatchId)?.model3d)
      : toPlainModel3d(existing.model3d);
    if (swatchId && !existing.swatches.find((s) => s.id === swatchId)) {
      throw new ApiError('Product or frame color swatch not found.', 404);
    }
    if (!current) {
      throw new ApiError('No 3D model has been saved for this scope.', 404);
    }

    const modelStorageKeys = current.asset?.storageKey ? [current.asset.storageKey] : [];
    const imageStorageKeys = (current.referenceImages ?? [])
      .map((ref) => ref.storageKey)
      .filter((key): key is string => typeof key === 'string' && key.trim().length > 0);

    if (swatchId) {
      const swatch = existing.swatches.find((s) => s.id === swatchId)!;
      setSwatchModel3d(swatch, undefined);
      existing.markModified('swatches');
    } else {
      existing.set('model3d', undefined);
      existing.markModified('model3d');
    }

    try {
      await existing.save();
    } catch (error) {
      mapMongoWriteError(error);
    }

    return {
      product: toProductDto(existing.toObject() as ProductRecord),
      modelStorageKeys,
      imageStorageKeys,
    };
  },

  async addReferenceImage(
    productId: string,
    swatchId: string | undefined,
    reference: StoredModel3dReferenceImage
  ) {
    await connectToDatabase();
    const existing = await ProductModel.findOne(buildProductLookupFilter(productId));
    if (!existing) return null;

    const read = (): StoredProductModel3d | null =>
      swatchId ? toPlainModel3d(existing.swatches.find((s) => s.id === swatchId)?.model3d) : toPlainModel3d(existing.model3d);
    const current = read();
    if (swatchId && !existing.swatches.find((s) => s.id === swatchId)) {
      throw new ApiError('Product or frame color swatch not found.', 404);
    }
    if (!current) {
      throw new ApiError('Save a 3D model before adding reference photos.', 400);
    }
    if (current.referenceImages.length >= MAX_MODEL3D_REFERENCE_IMAGES) {
      throw new ApiError(
        `A 3D model can have at most ${MAX_MODEL3D_REFERENCE_IMAGES} reference photos.`,
        400
      );
    }
    if (
      reference.source === 'gallery' &&
      reference.galleryAssetId &&
      current.referenceImages.some((ref) => ref.galleryAssetId === reference.galleryAssetId)
    ) {
      throw new ApiError('That gallery photo is already attached as a reference.', 409);
    }

    const nextModel: StoredProductModel3d = {
      ...current,
      referenceImages: [...current.referenceImages, reference],
      updatedAt: new Date(),
    };

    if (swatchId) {
      const swatch = existing.swatches.find((s) => s.id === swatchId)!;
      setSwatchModel3d(swatch, nextModel);
      existing.markModified('swatches');
    } else {
      existing.set('model3d', nextModel);
      existing.markModified('model3d');
    }

    try {
      await existing.save();
    } catch (error) {
      mapMongoWriteError(error);
    }
    return toProductDto(existing.toObject() as ProductRecord);
  },

  async removeReferenceImage(
    productId: string,
    swatchId: string | undefined,
    refId: string
  ): Promise<Model3dReferenceResult | null> {
    await connectToDatabase();
    const existing = await ProductModel.findOne(buildProductLookupFilter(productId));
    if (!existing) return null;

    if (swatchId && !existing.swatches.find((s) => s.id === swatchId)) {
      throw new ApiError('Product or frame color swatch not found.', 404);
    }
    const current = swatchId
      ? toPlainModel3d(existing.swatches.find((s) => s.id === swatchId)?.model3d)
      : toPlainModel3d(existing.model3d);
    if (!current) {
      throw new ApiError('Save a 3D model before removing reference photos.', 400);
    }
    const target = current.referenceImages.find((ref) => ref.id === refId);
    if (!target) return null;

    const nextModel: StoredProductModel3d = {
      ...current,
      referenceImages: current.referenceImages.filter((ref) => ref.id !== refId),
      updatedAt: new Date(),
    };

    if (swatchId) {
      const swatch = existing.swatches.find((s) => s.id === swatchId)!;
      setSwatchModel3d(swatch, nextModel);
      existing.markModified('swatches');
    } else {
      existing.set('model3d', nextModel);
      existing.markModified('model3d');
    }

    try {
      await existing.save();
    } catch (error) {
      mapMongoWriteError(error);
    }

    return {
      product: toProductDto(existing.toObject() as ProductRecord),
      removedStorageKey: target.storageKey,
    };
  },
};
