import type { Types } from 'mongoose';
import type { IProduct } from '@/models/Product';
import type {
  StoredFrameSwatch,
  StoredProductModel3d,
} from '@/models/subschemas';
import { resolveGlassesConfig } from '@/lib/eyewear3d/types';
import { sanitizeImageUrl } from '@/lib/urlSafety';
import {
  getStoredProductGalleryAssets,
  resolveProductCoverImage,
  resolveSwatchOwnCoverImage,
  sanitizeImageAssets,
} from '@/lib/productMedia';
import type {
  EyewearProduct,
  FrameSwatch,
  ProductCustomizationSettings,
  ProductModel3d,
  ProductModel3dReferenceImage,
  ProductRelatedProductsConfig,
} from '@/types/eyewear';
import { CUSTOMIZATION_GROUPS, type CustomizationGroup } from '@/types/customization';

/** A persisted product document (lean or hydrated) with its identity. */
export type ProductRecord = IProduct & { _id: Types.ObjectId | string };

function toIsoString(value: Date | string | undefined): string | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/**
 * Public DTO for a stored 3D model: strips internal `storageKey`s, sanitizes
 * URLs and re-resolves the procedural config. Returns undefined if malformed.
 */
export function toModel3dDto(
  raw: StoredProductModel3d | ProductModel3d | undefined | null
): ProductModel3d | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rawAsset = raw.asset;
  if (!rawAsset || typeof rawAsset !== 'object') return undefined;
  const assetUrl = sanitizeImageUrl(rawAsset.url);
  const storageKey = (rawAsset as { storageKey?: unknown }).storageKey;
  if (!assetUrl || typeof storageKey !== 'string' || !storageKey.trim()) return undefined;

  let config;
  try {
    config = resolveGlassesConfig(raw.config);
  } catch {
    return undefined;
  }

  const createdAt = toIsoString(raw.createdAt);
  const updatedAt = toIsoString(raw.updatedAt);
  const assetCreatedAt = toIsoString(raw.asset.createdAt);
  if (!createdAt || !updatedAt || !assetCreatedAt) return undefined;

  const referenceImages: ProductModel3dReferenceImage[] = [];
  for (const ref of Array.isArray(raw.referenceImages) ? raw.referenceImages : []) {
    const url = sanitizeImageUrl(ref.url);
    const refCreatedAt = toIsoString(ref.createdAt);
    if (!url || !ref.id || !refCreatedAt) continue;
    referenceImages.push({
      id: ref.id,
      url,
      source: ref.source === 'gallery' ? 'gallery' : 'upload',
      ...(ref.galleryAssetId ? { galleryAssetId: ref.galleryAssetId } : {}),
      ...(ref.angle ? { angle: ref.angle } : {}),
      ...(ref.alt ? { alt: ref.alt } : {}),
      createdAt: refCreatedAt,
    });
  }

  return {
    enabled: raw.enabled !== false,
    shape: config.frameShape,
    config,
    asset: {
      url: assetUrl,
      mimeType: raw.asset.mimeType || 'model/gltf-binary',
      fileSize: raw.asset.fileSize,
      provider:
        raw.asset.provider === 'cloudinary' ||
        raw.asset.provider === 'local-disk' ||
        raw.asset.provider === 'external'
          ? raw.asset.provider
          : 'external',
      createdAt: assetCreatedAt,
    },
    modelVersion: raw.modelVersion,
    generatorVersion: raw.generatorVersion,
    referenceImages,
    createdAt,
    updatedAt,
  };
}

export function toSwatchDto(swatch: FrameSwatch | StoredFrameSwatch): FrameSwatch {
  const images = sanitizeImageAssets(swatch.images);
  const coverImageUrl = resolveSwatchOwnCoverImage({
    ...swatch,
    images,
  });
  const model3d = toModel3dDto(swatch.model3d);

  return {
    id: swatch.id,
    name: swatch.name,
    hex: swatch.hex,
    ...(swatch.secondaryHex ? { secondaryHex: swatch.secondaryHex } : {}),
    ...(swatch.pattern ? { pattern: swatch.pattern } : {}),
    ...(swatch.sku?.trim() ? { sku: swatch.sku.trim() } : {}),
    ...(typeof swatch.priceDelta === 'number' &&
    Number.isFinite(swatch.priceDelta) &&
    swatch.priceDelta !== 0
      ? { priceDelta: swatch.priceDelta }
      : {}),
    ...(typeof swatch.stock === 'number' ? { stock: swatch.stock } : {}),
    ...(typeof swatch.isActive === 'boolean' ? { isActive: swatch.isActive } : {}),
    ...(typeof swatch.isDefault === 'boolean' ? { isDefault: swatch.isDefault } : {}),
    ...(typeof swatch.lowStockThreshold === 'number'
      ? { lowStockThreshold: swatch.lowStockThreshold }
      : {}),
    ...(typeof swatch.weightGrams === 'number'
      ? { weightGrams: swatch.weightGrams }
      : {}),
    ...(swatch.coverImageId ? { coverImageId: swatch.coverImageId } : {}),
    ...(coverImageUrl ? { coverImageUrl } : {}),
    ...(images.length > 0 ? { images } : {}),
    ...(model3d ? { model3d } : {}),
  };
}

/**
 * Stored integer -> the frontend display string: plain below 1000, one-decimal
 * `k` above (`2400` -> `"2.4k"`, `1000` -> `"1k"`), `M` at a million.
 */
export function formatReviewCount(count: number): string {
  if (count < 1_000) return String(count);
  const divisor = count < 1_000_000 ? 1_000 : 1_000_000;
  const suffix = divisor === 1_000 ? 'k' : 'M';
  const rounded = Math.round((count / divisor) * 10) / 10;
  // 999,999 would round to "1000k" — promote it to the millions scale instead.
  if (suffix === 'k' && rounded >= 1_000) return formatReviewCount(1_000_000);
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text}${suffix}`;
}

function sanitizeGroupCodeMap(
  raw: Partial<Record<CustomizationGroup, string[]>> | undefined | null
): Partial<Record<CustomizationGroup, string[]>> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Partial<Record<CustomizationGroup, string[]>> = {};
  let hasAny = false;
  for (const group of CUSTOMIZATION_GROUPS) {
    const list = raw[group];
    if (Array.isArray(list) && list.length > 0) {
      const cleaned = Array.from(
        new Set(
          list
            .filter((code): code is string => typeof code === 'string')
            .map((code) => code.trim().toLowerCase())
            .filter(Boolean)
        )
      );
      if (cleaned.length > 0) {
        out[group] = cleaned;
        hasAny = true;
      }
    }
  }
  return hasAny ? out : undefined;
}

function sanitizeCustomizationSettingsDto(
  raw: ProductCustomizationSettings | undefined | null
): ProductCustomizationSettings | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const disabledOptions = sanitizeGroupCodeMap(raw.disabledOptions);
  const allowedOptions = sanitizeGroupCodeMap(raw.allowedOptions);

  const rawDefaults = raw.defaults;
  let defaults: ProductCustomizationSettings['defaults'] | undefined;
  if (rawDefaults && typeof rawDefaults === 'object') {
    const cleanedDefaults: NonNullable<ProductCustomizationSettings['defaults']> = {
      ...(rawDefaults.quickSelectCode ? { quickSelectCode: rawDefaults.quickSelectCode } : {}),
      ...(rawDefaults.usageCode ? { usageCode: rawDefaults.usageCode } : {}),
      ...(rawDefaults.lensTypeCode ? { lensTypeCode: rawDefaults.lensTypeCode } : {}),
      ...(rawDefaults.lensIndexCode ? { lensIndexCode: rawDefaults.lensIndexCode } : {}),
      ...(rawDefaults.coatingCode ? { coatingCode: rawDefaults.coatingCode } : {}),
      ...(typeof rawDefaults.isPolarized === 'boolean'
        ? { isPolarized: rawDefaults.isPolarized }
        : {}),
    };
    if (Object.keys(cleanedDefaults).length > 0) {
      defaults = cleanedDefaults;
    }
  }

  const rawRec = raw.recommendedUpgrades;
  let recommendedUpgrades: ProductCustomizationSettings['recommendedUpgrades'] | undefined;
  if (rawRec && typeof rawRec === 'object') {
    const cleanArr = (arr?: string[]) => {
      if (!Array.isArray(arr) || arr.length === 0) return undefined;
      const cleaned = Array.from(
        new Set(arr.filter((v): v is string => typeof v === 'string').map((v) => v.trim().toLowerCase()).filter(Boolean))
      );
      return cleaned.length > 0 ? cleaned : undefined;
    };
    const cleanedRec: NonNullable<ProductCustomizationSettings['recommendedUpgrades']> = {
      ...(cleanArr(rawRec.lensTypeCodes) ? { lensTypeCodes: cleanArr(rawRec.lensTypeCodes) } : {}),
      ...(cleanArr(rawRec.lensIndexCodes) ? { lensIndexCodes: cleanArr(rawRec.lensIndexCodes) } : {}),
      ...(cleanArr(rawRec.coatingCodes) ? { coatingCodes: cleanArr(rawRec.coatingCodes) } : {}),
      ...(cleanArr(rawRec.addonCodes) ? { addonCodes: cleanArr(rawRec.addonCodes) } : {}),
      ...(cleanArr(rawRec.quickSelectCodes) ? { quickSelectCodes: cleanArr(rawRec.quickSelectCodes) } : {}),
    };
    if (Object.keys(cleanedRec).length > 0) {
      recommendedUpgrades = cleanedRec;
    }
  }

  if (!disabledOptions && !allowedOptions && !defaults && !recommendedUpgrades) {
    return undefined;
  }

  return {
    ...(disabledOptions ? { disabledOptions } : {}),
    ...(allowedOptions ? { allowedOptions } : {}),
    ...(defaults ? { defaults } : {}),
    ...(recommendedUpgrades ? { recommendedUpgrades } : {}),
  };
}

function sanitizeRelatedProductsConfigDto(
  raw: ProductRelatedProductsConfig | undefined | null
): ProductRelatedProductsConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const cleanIds = (arr?: string[]) =>
    Array.isArray(arr)
      ? Array.from(new Set(arr.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter(Boolean)))
      : [];
  const pinnedProductIds = cleanIds(raw.pinnedProductIds);
  const excludedProductIds = cleanIds(raw.excludedProductIds);
  const fillRemaining = typeof raw.fillRemaining === 'boolean' ? raw.fillRemaining : true;
  if (pinnedProductIds.length === 0 && excludedProductIds.length === 0 && fillRemaining === true) {
    return undefined;
  }
  return {
    ...(pinnedProductIds.length > 0 ? { pinnedProductIds } : {}),
    ...(excludedProductIds.length > 0 ? { excludedProductIds } : {}),
    fillRemaining,
  };
}

/**
 * Product model -> `EyewearProduct`. Exposes D1-compatible ids
 * (`sourceId ?? _id`) and never leaks internal document fields
 * (`images`, `storageKey`, `_id`, `sourceId`, timestamps).
 */
export function toProductDto(product: ProductRecord): EyewearProduct {
  const swatches = product.swatches.map(toSwatchDto);
  const galleryImages = getStoredProductGalleryAssets(product);
  const canonicalImageUrl = resolveProductCoverImage({
    imageUrl: product.imageUrl,
    coverImageId: product.coverImageId,
    galleryImages,
    swatches,
  });

  return {
    id: product.sourceId ?? String(product._id),
    slug: product.slug,
    sku: product.sku,
    name: product.name,
    brandLine: product.brandLine,
    price: product.price,
    ...(product.originalPrice !== undefined
      ? { originalPrice: product.originalPrice }
      : {}),
    rating: product.rating,
    reviewCount: formatReviewCount(product.reviewCount),
    ...(product.badge ? { badge: product.badge } : {}),
    deliveryNote: product.deliveryNote,
    shape: product.shape,
    ...(product.lensType ? { lensType: product.lensType } : {}),
    categoryTags: [...product.categoryTags],
    swatches,
    description: product.description,
    features: [...(product.features ?? [])],
    specifications: Object.fromEntries(
      Object.entries(product.specifications ?? {}).filter(
        ([, val]) => val !== undefined && val !== null && val !== ''
      )
    ) as EyewearProduct['specifications'],
    ...(product.stock !== undefined ? { stock: product.stock } : {}),
    ...(product.status !== undefined ? { status: product.status } : {}),
    ...(canonicalImageUrl ? { imageUrl: canonicalImageUrl } : {}),
    ...(product.coverImageId ? { coverImageId: product.coverImageId } : {}),
    ...(galleryImages.length > 0 ? { galleryImages } : {}),
    ...(sanitizeCustomizationSettingsDto(product.customizationSettings)
      ? { customizationSettings: sanitizeCustomizationSettingsDto(product.customizationSettings) }
      : {}),
    ...(sanitizeRelatedProductsConfigDto(product.relatedProductsConfig)
      ? { relatedProductsConfig: sanitizeRelatedProductsConfigDto(product.relatedProductsConfig) }
      : {}),
    ...(toModel3dDto(product.model3d) ? { model3d: toModel3dDto(product.model3d) } : {}),
  };
}
