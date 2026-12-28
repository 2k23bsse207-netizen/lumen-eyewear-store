import { randomUUID } from 'node:crypto';
import type { QueryFilter } from 'mongoose';
import type { IProduct, ProductStatus } from '@/models/Product';
import type {
  EyewearProduct,
  FrameShape,
  FrameSpecifications,
  FrameSwatch,
  ProductCustomizationSettings,
  ProductImageAsset,
  ProductRelatedProductsConfig,
} from '@/types/eyewear';
import { CUSTOMIZATION_GROUPS, type CustomizationGroup } from '@/types/customization';
import {
  ADMIN_LOW_STOCK_THRESHOLD,
  type AdminProductDeletePayload,
  type AdminProductListPayload,
  type AdminProductPayload,
  type AdminProductSort,
  type AdminProductStatusFilter,
  type AdminProductSummaryCounts,
} from '@/lib/adminProductShared';
import { HEX_COLOR_REGEX } from '@/models/subschemas';
import {
  adminProductCreateSchema,
  adminProductQuerySchema,
  adminProductRestockSchema,
  adminProductStatusSchema,
  adminProductUpdateSchema,
  isPlaceholderProductName,
  isPlaceholderProductSku,
  isPlaceholderProductSlug,
  parseAdminBody,
  parseProductIdParam,
  type AdminProductCreateParsed,
  type AdminProductRestockParsed,
  type AdminProductUpdateParsed,
} from '@/lib/api/adminProductSchema';
import { roundCurrency } from '@/lib/quickViewPricing';
import {
  defaultAuthDeps,
  parseJsonBody,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import { paginated, resolvePagination } from '@/lib/api/pagination';
import {
  ADMIN_PRODUCT_MUTATION_RULE,
  ADMIN_READ_RULE,
  adminRateLimiter,
  type RateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';
import {
  summarizeProductForAudit,
  type AuditActor,
  type AuditLogStore,
} from '@/lib/api/auditLog';
import { mongoAuditLogStore, mongoFindAuditActor } from '@/lib/db/auditLogStore';
import { invalidatePublicCatalogCache } from '@/lib/api/catalogCache';
import {
  publishInventoryUpdated,
  type InventoryEventPublisher,
} from '@/lib/api/realtimeEvents';
import { sanitizeImageAssets } from '@/lib/productMedia';

export interface AdminProductFilterInput {
  q?: string;
  category?: string;
  status: AdminProductStatusFilter;
}

export interface AdminProductListInput extends AdminProductFilterInput {
  sort: AdminProductSort;
  page: number;
  limit: number;
  skip: number;
}

export interface NormalizedAdminProductSwatch {
  id: string;
  name: string;
  hex: string;
  secondaryHex?: string;
  pattern: NonNullable<FrameSwatch['pattern']>;
  sku?: string;
  priceDelta?: number;
  stock?: number;
  isActive?: boolean;
  isDefault?: boolean;
  lowStockThreshold?: number;
  weightGrams?: number;
  images?: ProductImageAsset[];
  coverImageId?: string;
  coverImageUrl?: string;
}

export interface NormalizedAdminProductCreate
  extends Omit<
    AdminProductCreateParsed,
    | 'name'
    | 'slug'
    | 'sku'
    | 'description'
    | 'price'
    | 'originalPrice'
    | 'shape'
    | 'badge'
    | 'imageUrl'
    | 'coverImageId'
    | 'galleryImages'
    | 'specifications'
    | 'swatches'
    | 'customizationSettings'
    | 'relatedProductsConfig'
  > {
  name: string;
  slug: string;
  sku: string;
  description: string;
  price: number;
  originalPrice?: number;
  shape?: FrameShape;
  badge?: string;
  imageUrl?: string;
  coverImageId?: string;
  galleryImages: ProductImageAsset[];
  specifications: Partial<FrameSpecifications>;
  swatches: NormalizedAdminProductSwatch[];
  customizationSettings?: ProductCustomizationSettings;
  relatedProductsConfig?: ProductRelatedProductsConfig;
}

export type FrameSpecificationsPatch = {
  [K in keyof FrameSpecifications]?: FrameSpecifications[K] | null;
};

export interface NormalizedAdminProductUpdate
  extends Omit<
    AdminProductUpdateParsed,
    'swatches' | 'galleryImages' | 'specifications' | 'customizationSettings' | 'relatedProductsConfig'
  > {
  galleryImages?: ProductImageAsset[];
  specifications?: FrameSpecificationsPatch;
  swatches?: NormalizedAdminProductSwatch[];
  customizationSettings?: ProductCustomizationSettings | null;
  relatedProductsConfig?: ProductRelatedProductsConfig | null;
}

export interface AdminProductStore {
  listProducts(input: AdminProductListInput): Promise<{
    items: EyewearProduct[];
    total: number;
    summary: AdminProductSummaryCounts;
  }>;
  findById(id: string): Promise<EyewearProduct | null>;
  createProduct(input: NormalizedAdminProductCreate): Promise<EyewearProduct>;
  updateProduct(
    id: string,
    input: NormalizedAdminProductUpdate
  ): Promise<EyewearProduct | null>;
  deleteProduct(id: string): Promise<AdminProductDeletePayload | null>;
  setStatus(id: string, status: ProductStatus): Promise<EyewearProduct | null>;
  adjustStock(
    id: string,
    input: AdminProductRestockParsed
  ): Promise<EyewearProduct | null>;
}

export interface AdminProductDeps extends AuthDeps {
  productStore: AdminProductStore;
  rateLimiter: RateLimiter;
  auditLogStore?: AuditLogStore;
  findActor?: (userId: string) => Promise<AuditActor | null>;
  invalidateCatalogCache?: () => void;
  publishInventory?: InventoryEventPublisher;
}

type IdRouteContext = { params: Promise<{ id: string }> };

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cond(value: Record<string, unknown>): QueryFilter<IProduct> {
  return value as QueryFilter<IProduct>;
}

/**
 * Mongo filter for admin product listings (includes BOTH active and inactive
 * frames unless filtered by status).
 */
export function buildAdminProductFilter(
  input: AdminProductFilterInput
): QueryFilter<IProduct> {
  const conditions: QueryFilter<IProduct>[] = [];

  if (input.status === 'active') {
    conditions.push({ status: 'active' });
  } else if (input.status === 'draft') {
    conditions.push({ status: 'draft' });
  } else if (input.status === 'inactive') {
    conditions.push({ status: 'inactive' });
  } else if (input.status === 'archived') {
    conditions.push({ status: 'archived' });
  } else if (input.status === 'low-stock') {
    conditions.push({ stock: { $lte: ADMIN_LOW_STOCK_THRESHOLD } });
  }

  if (input.category && input.category !== 'all') {
    conditions.push(
      cond({ $or: [{ categoryTags: input.category }, { shape: input.category }] })
    );
  }

  if (input.q) {
    const pattern = new RegExp(escapeRegex(input.q), 'i');
    conditions.push({
      $or: [
        { name: pattern },
        { sku: pattern },
        { brandLine: pattern },
        { shape: pattern },
        { categoryTags: pattern },
      ],
    });
  }

  if (conditions.length === 0) return {};
  if (conditions.length === 1) return conditions[0]!;
  return { $and: conditions };
}

export function adminSortSpecFor(sort: AdminProductSort): Record<string, 1 | -1> {
  switch (sort) {
    case 'price-asc':
      return { price: 1, _id: 1 };
    case 'price-desc':
      return { price: -1, _id: 1 };
    case 'stock-asc':
      return { stock: 1, name: 1, _id: 1 };
    case 'updated-desc':
      return { updatedAt: -1, _id: -1 };
    case 'created-desc':
      return { createdAt: -1, _id: -1 };
    case 'name-asc':
    default:
      return { name: 1, _id: 1 };
  }
}

export function normalizeSwatchForWrite(
  swatch: AdminProductCreateParsed['swatches'][number]
): NormalizedAdminProductSwatch {
  const images = sanitizeImageAssets(swatch.images);
  let coverImageUrl = swatch.coverImageUrl;

  if (swatch.coverImageId) {
    const matched = images.find((img) => img.id === swatch.coverImageId);
    if (matched) {
      coverImageUrl = matched.url;
    }
  } else if (!coverImageUrl && images.length > 0) {
    coverImageUrl = images[0]?.url;
  }

  const sku = swatch.sku?.trim();
  const priceDelta =
    typeof swatch.priceDelta === 'number' &&
    Number.isFinite(swatch.priceDelta) &&
    swatch.priceDelta !== 0
      ? swatch.priceDelta
      : undefined;

  return {
    id: swatch.id,
    name: swatch.name,
    hex: swatch.hex,
    ...(swatch.secondaryHex ? { secondaryHex: swatch.secondaryHex } : {}),
    pattern: swatch.pattern ?? 'solid',
    ...(sku ? { sku } : {}),
    ...(priceDelta !== undefined ? { priceDelta } : {}),
    ...(typeof swatch.stock === 'number' ? { stock: swatch.stock } : {}),
    ...(typeof swatch.isActive === 'boolean' ? { isActive: swatch.isActive } : {}),
    ...(typeof swatch.isDefault === 'boolean' ? { isDefault: swatch.isDefault } : {}),
    ...(typeof swatch.lowStockThreshold === 'number'
      ? { lowStockThreshold: swatch.lowStockThreshold }
      : {}),
    ...(typeof swatch.weightGrams === 'number'
      ? { weightGrams: swatch.weightGrams }
      : {}),
    ...(images.length > 0 ? { images } : {}),
    ...(swatch.coverImageId ? { coverImageId: swatch.coverImageId } : {}),
    ...(coverImageUrl ? { coverImageUrl } : {}),
  };
}

function normalizeSpecifications(
  specs: AdminProductCreateParsed['specifications'] | undefined
): Partial<FrameSpecifications> {
  if (!specs) return {};
  const cleaned: Partial<FrameSpecifications> = {};
  if (typeof specs.frameWidthMm === 'number') cleaned.frameWidthMm = specs.frameWidthMm;
  if (typeof specs.lensWidthMm === 'number') cleaned.lensWidthMm = specs.lensWidthMm;
  if (typeof specs.bridgeWidthMm === 'number') cleaned.bridgeWidthMm = specs.bridgeWidthMm;
  if (typeof specs.templeLengthMm === 'number') cleaned.templeLengthMm = specs.templeLengthMm;
  if (typeof specs.lensHeightMm === 'number') cleaned.lensHeightMm = specs.lensHeightMm;
  if (typeof specs.weightGrams === 'number') cleaned.weightGrams = specs.weightGrams;
  if (specs.sizeLabel) cleaned.sizeLabel = specs.sizeLabel;
  if (typeof specs.material === 'string' && specs.material.trim()) {
    cleaned.material = specs.material.trim();
  }
  if (typeof specs.rimType === 'string' && specs.rimType.trim()) {
    cleaned.rimType = specs.rimType.trim();
  }
  if (typeof specs.nosePads === 'string' && specs.nosePads.trim()) {
    cleaned.nosePads = specs.nosePads.trim();
  }
  if (typeof specs.springHinges === 'boolean') cleaned.springHinges = specs.springHinges;
  if (typeof specs.pdRange === 'string' && specs.pdRange.trim()) {
    cleaned.pdRange = specs.pdRange.trim();
  }
  return cleaned;
}

function normalizeSpecificationsPatch(
  specs: AdminProductUpdateParsed['specifications'] | undefined
): FrameSpecificationsPatch {
  if (!specs) return {};
  const cleaned: FrameSpecificationsPatch = {};
  const numericKeys: ReadonlyArray<
    | 'frameWidthMm'
    | 'lensWidthMm'
    | 'bridgeWidthMm'
    | 'templeLengthMm'
    | 'lensHeightMm'
    | 'weightGrams'
  > = [
    'frameWidthMm',
    'lensWidthMm',
    'bridgeWidthMm',
    'templeLengthMm',
    'lensHeightMm',
    'weightGrams',
  ];
  for (const key of numericKeys) {
    if (specs[key] === null) {
      cleaned[key] = null;
    } else if (typeof specs[key] === 'number') {
      cleaned[key] = specs[key];
    }
  }
  if (specs.sizeLabel === null) {
    cleaned.sizeLabel = null;
  } else if (specs.sizeLabel) {
    cleaned.sizeLabel = specs.sizeLabel;
  }
  const stringKeys: ReadonlyArray<'material' | 'rimType' | 'nosePads' | 'pdRange'> = [
    'material',
    'rimType',
    'nosePads',
    'pdRange',
  ];
  for (const key of stringKeys) {
    if (specs[key] === null) {
      cleaned[key] = null;
    } else if (typeof specs[key] === 'string') {
      const trimmed = specs[key].trim();
      cleaned[key] = trimmed.length > 0 ? trimmed : null;
    }
  }
  if (specs.springHinges === null) {
    cleaned.springHinges = null;
  } else if (typeof specs.springHinges === 'boolean') {
    cleaned.springHinges = specs.springHinges;
  }
  return cleaned;
}

export function mergeFrameSpecifications(
  existing: Partial<FrameSpecifications> | undefined | null,
  patch: FrameSpecificationsPatch | undefined
): Partial<FrameSpecifications> {
  const base: Record<string, unknown> = { ...(existing ?? {}) };
  if (!patch) return base as Partial<FrameSpecifications>;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (value === null || (typeof value === 'string' && value.trim().length === 0)) {
      delete base[key];
    } else {
      base[key] = value;
    }
  }
  return base as Partial<FrameSpecifications>;
}

export function assertProductReadyToPublish(product: EyewearProduct): void {
  if (!product.name?.trim()) {
    throw new ApiError('Product name is required before publishing.', 400);
  }
  if (isPlaceholderProductName(product.name)) {
    throw new ApiError('Replace the placeholder product name before publishing.', 400);
  }
  if (!product.slug?.trim()) {
    throw new ApiError('Product slug is required before publishing.', 400);
  }
  if (isPlaceholderProductSlug(product.slug)) {
    throw new ApiError('Replace the placeholder draft slug before publishing.', 400);
  }
  if (!product.sku?.trim()) {
    throw new ApiError('Product SKU is required before publishing.', 400);
  }
  if (isPlaceholderProductSku(product.sku)) {
    throw new ApiError('Replace the placeholder DRAFT SKU before publishing.', 400);
  }
  if (!product.description?.trim()) {
    throw new ApiError('Product description is required before publishing.', 400);
  }
  if (typeof product.price !== 'number' || !Number.isFinite(product.price) || product.price < 0.01) {
    throw new ApiError('Set a price greater than $0 before publishing.', 400);
  }
  if (
    typeof product.originalPrice === 'number' &&
    product.originalPrice <= product.price
  ) {
    throw new ApiError('Original price must be greater than active price.', 400);
  }
  if (!product.shape) {
    throw new ApiError('Select a frame shape before publishing.', 400);
  }
  if (!product.categoryTags || product.categoryTags.length === 0) {
    throw new ApiError('Select at least one category before publishing.', 400);
  }
  if (!product.swatches || product.swatches.length === 0) {
    throw new ApiError('Add at least one frame colour variant before publishing.', 400);
  }

  const seenIds = new Set<string>();
  const seenSkus = new Set<string>();
  let swatchesWithStock = 0;

  for (const sw of product.swatches) {
    if (!sw.id?.trim()) {
      throw new ApiError('Every frame colour variant must have an id before publishing.', 400);
    }
    if (seenIds.has(sw.id)) {
      throw new ApiError(`Duplicate variant id "${sw.id}" found.`, 400);
    }
    seenIds.add(sw.id);

    if (!sw.name?.trim()) {
      throw new ApiError('Every frame colour variant must have a name before publishing.', 400);
    }
    if (!sw.hex || !HEX_COLOR_REGEX.test(sw.hex.trim())) {
      throw new ApiError(
        `Variant "${sw.name.trim()}" must have a valid 6-digit hex color before publishing.`,
        400
      );
    }
    if (sw.secondaryHex && !HEX_COLOR_REGEX.test(sw.secondaryHex.trim())) {
      throw new ApiError(
        `Variant "${sw.name.trim()}" has an invalid secondary hex color.`,
        400
      );
    }

    const normalizedSku = sw.sku?.trim().toLowerCase();
    if (normalizedSku) {
      if (seenSkus.has(normalizedSku)) {
        throw new ApiError(`Duplicate variant SKU "${sw.sku!.trim()}" found.`, 400);
      }
      seenSkus.add(normalizedSku);
    }

    const delta = typeof sw.priceDelta === 'number' && Number.isFinite(sw.priceDelta) ? sw.priceDelta : 0;
    if (roundCurrency(product.price + delta) < 0.01) {
      throw new ApiError(
        `Variant "${sw.name.trim()}" price adjustment would reduce frame price below $0.01.`,
        400
      );
    }

    if (sw.stock !== undefined && sw.stock !== null) {
      if (typeof sw.stock !== 'number' || !Number.isInteger(sw.stock) || sw.stock < 0) {
        throw new ApiError(
          `Variant "${sw.name.trim()}" stock must be a non-negative whole number.`,
          400
        );
      }
      swatchesWithStock += 1;
    }
  }

  if (product.swatches.filter((sw) => sw.isDefault === true).length > 1) {
    throw new ApiError('At most one frame colour variant can be marked as default.', 400);
  }

  if (swatchesWithStock > 0 && swatchesWithStock !== product.swatches.length) {
    throw new ApiError(
      'Set a stock quantity for every frame colour variant, or leave stock empty on all variants to use pooled stock.',
      400
    );
  }

  const specs = product.specifications ?? ({} as Partial<FrameSpecifications>);
  if (
    !specs.sizeLabel ||
    !specs.material?.trim() ||
    typeof specs.lensWidthMm !== 'number' ||
    typeof specs.bridgeWidthMm !== 'number' ||
    typeof specs.templeLengthMm !== 'number'
  ) {
    throw new ApiError(
      'Complete essential eyewear specifications (size fit, material, lens width, bridge width, and temple length) before publishing.',
      400
    );
  }
}

function normalizeGroupCodes(
  raw: Partial<Record<CustomizationGroup, string[]>> | undefined
): Partial<Record<CustomizationGroup, string[]>> | undefined {
  if (!raw) return undefined;
  const out: Partial<Record<CustomizationGroup, string[]>> = {};
  let hasAny = false;
  for (const group of CUSTOMIZATION_GROUPS) {
    const arr = raw[group];
    if (Array.isArray(arr) && arr.length > 0) {
      out[group] = Array.from(new Set(arr.map((c) => c.trim().toLowerCase()).filter(Boolean)));
      if (out[group]!.length > 0) hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function normalizeCustomizationSettings(
  raw: AdminProductCreateParsed['customizationSettings']
): ProductCustomizationSettings | undefined {
  if (!raw) return undefined;
  const disabledOptions = normalizeGroupCodes(raw.disabledOptions);
  const allowedOptions = normalizeGroupCodes(raw.allowedOptions);
  const defaults =
    raw.defaults && Object.keys(raw.defaults).length > 0
      ? {
          ...(raw.defaults.quickSelectCode ? { quickSelectCode: raw.defaults.quickSelectCode } : {}),
          ...(raw.defaults.usageCode ? { usageCode: raw.defaults.usageCode } : {}),
          ...(raw.defaults.lensTypeCode ? { lensTypeCode: raw.defaults.lensTypeCode } : {}),
          ...(raw.defaults.lensIndexCode ? { lensIndexCode: raw.defaults.lensIndexCode } : {}),
          ...(raw.defaults.coatingCode ? { coatingCode: raw.defaults.coatingCode } : {}),
          ...(typeof raw.defaults.isPolarized === 'boolean'
            ? { isPolarized: raw.defaults.isPolarized }
            : {}),
        }
      : undefined;
  const cleanRecArr = (arr?: string[]) =>
    Array.isArray(arr) && arr.length > 0
      ? Array.from(new Set(arr.map((c) => c.trim().toLowerCase()).filter(Boolean)))
      : undefined;
  const recRaw = raw.recommendedUpgrades;
  const recommendedUpgrades = recRaw
    ? {
        ...(cleanRecArr(recRaw.lensTypeCodes) ? { lensTypeCodes: cleanRecArr(recRaw.lensTypeCodes) } : {}),
        ...(cleanRecArr(recRaw.lensIndexCodes) ? { lensIndexCodes: cleanRecArr(recRaw.lensIndexCodes) } : {}),
        ...(cleanRecArr(recRaw.coatingCodes) ? { coatingCodes: cleanRecArr(recRaw.coatingCodes) } : {}),
        ...(cleanRecArr(recRaw.addonCodes) ? { addonCodes: cleanRecArr(recRaw.addonCodes) } : {}),
        ...(cleanRecArr(recRaw.quickSelectCodes) ? { quickSelectCodes: cleanRecArr(recRaw.quickSelectCodes) } : {}),
      }
    : undefined;
  const hasDefaults = defaults && Object.keys(defaults).length > 0;
  const hasRec = recommendedUpgrades && Object.keys(recommendedUpgrades).length > 0;
  if (!disabledOptions && !allowedOptions && !hasDefaults && !hasRec) return undefined;
  return {
    ...(disabledOptions ? { disabledOptions } : {}),
    ...(allowedOptions ? { allowedOptions } : {}),
    ...(hasDefaults ? { defaults } : {}),
    ...(hasRec ? { recommendedUpgrades } : {}),
  };
}

function normalizeRelatedProductsConfig(
  raw: AdminProductCreateParsed['relatedProductsConfig']
): ProductRelatedProductsConfig | undefined {
  if (!raw) return undefined;
  const pinnedProductIds = Array.from(
    new Set((raw.pinnedProductIds ?? []).map((id) => id.trim()).filter(Boolean))
  );
  const excludedProductIds = Array.from(
    new Set((raw.excludedProductIds ?? []).map((id) => id.trim()).filter(Boolean))
  );
  const fillRemaining = raw.fillRemaining !== false;
  if (pinnedProductIds.length === 0 && excludedProductIds.length === 0 && fillRemaining) {
    return undefined;
  }
  return {
    ...(pinnedProductIds.length > 0 ? { pinnedProductIds } : {}),
    ...(excludedProductIds.length > 0 ? { excludedProductIds } : {}),
    fillRemaining,
  };
}

export function normalizeCreateInput(
  parsed: AdminProductCreateParsed
): NormalizedAdminProductCreate {
  const galleryImages = sanitizeImageAssets(parsed.galleryImages);
  let imageUrl = parsed.imageUrl ?? undefined;
  const coverImageId = parsed.coverImageId ?? undefined;

  if (coverImageId) {
    const matched = galleryImages.find((img) => img.id === coverImageId);
    if (matched) {
      imageUrl = matched.url;
    }
  } else if (!imageUrl && galleryImages.length > 0) {
    imageUrl = galleryImages[0]?.url;
  }

  const badge = parsed.badge ? parsed.badge : undefined;
  const originalPrice =
    typeof parsed.originalPrice === 'number' ? parsed.originalPrice : undefined;
  const draftToken = randomUUID().slice(0, 8).toLowerCase();
  const isDraft = parsed.status === 'draft' || parsed.status === 'inactive';

  return {
    name: parsed.name?.trim() || (isDraft ? 'Untitled Draft' : ''),
    slug: parsed.slug?.trim() || (isDraft ? `draft-${draftToken}` : ''),
    sku: parsed.sku?.trim() || (isDraft ? `DRAFT-${draftToken.toUpperCase()}` : ''),
    brandLine: parsed.brandLine,
    description: parsed.description?.trim() ?? '',
    price: typeof parsed.price === 'number' ? parsed.price : 0,
    ...(originalPrice !== undefined ? { originalPrice } : {}),
    stock: parsed.stock,
    status: parsed.status,
    categoryTags: parsed.categoryTags,
    ...(parsed.shape ? { shape: parsed.shape } : {}),
    lensType: parsed.lensType,
    ...(badge !== undefined ? { badge } : {}),
    deliveryNote: parsed.deliveryNote,
    ...(imageUrl !== undefined ? { imageUrl } : {}),
    ...(coverImageId !== undefined ? { coverImageId } : {}),
    galleryImages,
    features: parsed.features,
    specifications: normalizeSpecifications(parsed.specifications),
    swatches: parsed.swatches.map(normalizeSwatchForWrite),
    ...(normalizeCustomizationSettings(parsed.customizationSettings)
      ? { customizationSettings: normalizeCustomizationSettings(parsed.customizationSettings) }
      : {}),
    ...(normalizeRelatedProductsConfig(parsed.relatedProductsConfig)
      ? { relatedProductsConfig: normalizeRelatedProductsConfig(parsed.relatedProductsConfig) }
      : {}),
  };
}

export function normalizeUpdateInput(
  parsed: AdminProductUpdateParsed
): NormalizedAdminProductUpdate {
  const normalized: NormalizedAdminProductUpdate = { ...parsed } as NormalizedAdminProductUpdate;

  if (parsed.galleryImages !== undefined) {
    normalized.galleryImages = sanitizeImageAssets(parsed.galleryImages);
  }
  if (parsed.specifications !== undefined) {
    normalized.specifications = normalizeSpecificationsPatch(parsed.specifications);
  }
  if (parsed.swatches !== undefined) {
    normalized.swatches = parsed.swatches.map(normalizeSwatchForWrite);
  }
  if (parsed.customizationSettings === null) {
    normalized.customizationSettings = null;
  } else if (parsed.customizationSettings !== undefined) {
    normalized.customizationSettings =
      normalizeCustomizationSettings(parsed.customizationSettings) ?? null;
  }
  if (parsed.relatedProductsConfig === null) {
    normalized.relatedProductsConfig = null;
  } else if (parsed.relatedProductsConfig !== undefined) {
    normalized.relatedProductsConfig =
      normalizeRelatedProductsConfig(parsed.relatedProductsConfig) ?? null;
  }
  if (parsed.badge === '') {
    normalized.badge = null;
  }

  return normalized;
}

async function resolveRouteId(routeContext?: IdRouteContext): Promise<string> {
  const resolved = await routeContext?.params;
  return parseProductIdParam(resolved?.id);
}

function consumeAdminMutationLimit(deps: AdminProductDeps, userId: string): void {
  deps.rateLimiter.consumeAttempt(
    `admin-product:${userId}`,
    ADMIN_PRODUCT_MUTATION_RULE
  );
}

async function recordProductAudit(
  deps: AdminProductDeps,
  userId: string,
  entry: {
    action: 'product.create' | 'product.update' | 'product.delete' | 'product.status' | 'product.restock';
    targetId: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    metadata?: Record<string, unknown> | null;
  }
): Promise<void> {
  if (!deps.auditLogStore) return;
  const actor = (await deps.findActor?.(userId)) ?? {
    id: userId,
    email: 'unknown@admin.local',
    name: 'Administrator',
  };
  await deps.auditLogStore.record({
    actor,
    action: entry.action,
    targetType: 'product',
    targetId: entry.targetId,
    before: entry.before ?? null,
    after: entry.after ?? null,
    metadata: entry.metadata ?? null,
  });
}

/** `GET /api/admin/products` — list/filter/sort/paginate all products (active & inactive). */
export function makeAdminListProductsHandler(deps: AdminProductDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    const query = parseQuery(adminProductQuerySchema, request);
    const pagination = resolvePagination({ page: query.page, limit: query.limit });
    const result = await deps.productStore.listProducts({
      q: query.q,
      category: query.category,
      status: query.status,
      sort: query.sort,
      ...pagination,
    });
    const payload: AdminProductListPayload = {
      ...paginated(result.items, result.total, pagination),
      summary: result.summary,
    };
    return apiOk(payload);
  }, deps);
}

/** `GET /api/admin/products/[id]` — fetch a single product (active or inactive) for editing. */
export function makeAdminGetProductHandler(
  deps: AdminProductDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, _request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(`admin-read:${ctx.session!.userId}`, ADMIN_READ_RULE);
    const id = await resolveRouteId(routeContext);
    const product = await deps.productStore.findById(id);
    if (!product) {
      throw new ApiError('Product not found.', 404);
    }
    return apiOk<AdminProductPayload>({ product });
  }, deps);
}

/** `POST /api/admin/products` — create a new persistent eyewear product. */
export function makeAdminCreateProductHandler(deps: AdminProductDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    consumeAdminMutationLimit(deps, ctx.session!.userId);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminProductCreateSchema, body);
    const product = await deps.productStore.createProduct(normalizeCreateInput(parsed));
    deps.invalidateCatalogCache?.();
    await recordProductAudit(deps, ctx.session!.userId, {
      action: 'product.create',
      targetId: product.id,
      before: null,
      after: summarizeProductForAudit(product),
    });
    return apiOk<AdminProductPayload>({ product }, 201);
  }, deps);
}

/** `PATCH /api/admin/products/[id]` — update editable eyewear fields (preserves sourceId, rating, reviewCount). */
export function makeAdminUpdateProductHandler(
  deps: AdminProductDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    consumeAdminMutationLimit(deps, ctx.session!.userId);
    const id = await resolveRouteId(routeContext);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminProductUpdateSchema, body);
    const normalized = normalizeUpdateInput(parsed);
    const existing = await deps.productStore.findById(id);
    if (!existing) {
      throw new ApiError('Product not found.', 404);
    }

    if (normalized.relatedProductsConfig) {
      const selfIds = new Set(
        [existing.id, existing.slug, normalized.slug, id]
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .map((v) => v.trim())
      );
      for (const pinId of normalized.relatedProductsConfig.pinnedProductIds ?? []) {
        if (selfIds.has(pinId)) {
          throw new ApiError('A product cannot pin itself as a related product.', 400);
        }
      }
      for (const exId of normalized.relatedProductsConfig.excludedProductIds ?? []) {
        if (selfIds.has(exId)) {
          throw new ApiError('A product cannot exclude itself from related products.', 400);
        }
      }
    }

    const nextStatus = normalized.status ?? existing.status ?? 'active';
    if (nextStatus === 'active') {
      const mergedCandidate: EyewearProduct = {
        ...existing,
        ...(normalized.name !== undefined ? { name: normalized.name } : {}),
        ...(normalized.slug !== undefined ? { slug: normalized.slug } : {}),
        ...(normalized.sku !== undefined ? { sku: normalized.sku } : {}),
        ...(normalized.brandLine !== undefined ? { brandLine: normalized.brandLine } : {}),
        ...(normalized.description !== undefined ? { description: normalized.description } : {}),
        ...(normalized.price !== undefined ? { price: normalized.price } : {}),
        ...(normalized.originalPrice === null
          ? { originalPrice: undefined }
          : normalized.originalPrice !== undefined
          ? { originalPrice: normalized.originalPrice }
          : {}),
        ...(normalized.stock !== undefined ? { stock: normalized.stock } : {}),
        status: nextStatus,
        ...(normalized.categoryTags !== undefined ? { categoryTags: normalized.categoryTags } : {}),
        ...(normalized.shape !== undefined ? { shape: normalized.shape } : {}),
        ...(normalized.lensType !== undefined ? { lensType: normalized.lensType } : {}),
        ...(normalized.badge === null
          ? { badge: undefined }
          : normalized.badge !== undefined
          ? { badge: normalized.badge }
          : {}),
        ...(normalized.deliveryNote !== undefined ? { deliveryNote: normalized.deliveryNote } : {}),
        ...(normalized.features !== undefined ? { features: normalized.features } : {}),
        specifications: mergeFrameSpecifications(
          existing.specifications,
          normalized.specifications
        ) as FrameSpecifications,
        ...(normalized.swatches !== undefined ? { swatches: normalized.swatches } : {}),
      };
      assertProductReadyToPublish(mergedCandidate);
    }

    const before = deps.auditLogStore ? existing : null;
    const updated = await deps.productStore.updateProduct(id, normalized);
    if (!updated) {
      throw new ApiError('Product not found.', 404);
    }
    deps.invalidateCatalogCache?.();
    await recordProductAudit(deps, ctx.session!.userId, {
      action: 'product.update',
      targetId: updated.id,
      before: before ? summarizeProductForAudit(before) : null,
      after: summarizeProductForAudit(updated),
      metadata: { updatedFields: Object.keys(parsed) },
    });
    if (
      deps.publishInventory &&
      (parsed.stock !== undefined || parsed.swatches !== undefined)
    ) {
      const variantStocks = updated.swatches
        .filter((sw) => typeof sw.stock === 'number')
        .map((sw) => ({ id: sw.id, stock: sw.stock as number }));
      const isVariantTracked =
        updated.swatches.length > 0 && variantStocks.length === updated.swatches.length;
      const totalStock = updated.stock ?? 0;
      const availableStock = isVariantTracked
        ? variantStocks.reduce((sum, v) => sum + v.stock, 0)
        : totalStock;
      try {
        await deps.publishInventory({
          productId: updated.id,
          slug: updated.slug,
          sku: updated.sku,
          stockTracking: isVariantTracked ? 'variant' : 'pooled',
          availableStock,
          totalStock,
          ...(isVariantTracked ? { variantStocks } : {}),
          reason: 'product_update',
        });
      } catch {
        // Real-time failures must never disrupt product edits.
      }
    }
    return apiOk<AdminProductPayload>({ product: updated });
  }, deps);
}

/** `DELETE /api/admin/products/[id]` — delete a product from the catalog. */
export function makeAdminDeleteProductHandler(
  deps: AdminProductDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, _request, routeContext) => {
    await requireAdmin(ctx, deps);
    consumeAdminMutationLimit(deps, ctx.session!.userId);
    const id = await resolveRouteId(routeContext);
    const before = deps.auditLogStore ? await deps.productStore.findById(id) : null;
    const deleted = await deps.productStore.deleteProduct(id);
    if (!deleted) {
      throw new ApiError('Product not found.', 404);
    }
    deps.invalidateCatalogCache?.();
    await recordProductAudit(deps, ctx.session!.userId, {
      action: 'product.delete',
      targetId: deleted.id,
      before: before ? summarizeProductForAudit(before) : { id: deleted.id },
      after: null,
    });
    return apiOk<AdminProductDeletePayload>(deleted);
  }, deps);
}

/** `PATCH /api/admin/products/[id]/status` — activate or deactivate a product. */
export function makeAdminSetProductStatusHandler(
  deps: AdminProductDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    consumeAdminMutationLimit(deps, ctx.session!.userId);
    const id = await resolveRouteId(routeContext);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminProductStatusSchema, body);
    const existing =
      parsed.status === 'active' || deps.auditLogStore
        ? await deps.productStore.findById(id)
        : null;
    if (parsed.status === 'active') {
      if (!existing) {
        throw new ApiError('Product not found.', 404);
      }
      assertProductReadyToPublish(existing);
    }
    const before = deps.auditLogStore ? existing : null;
    const updated = await deps.productStore.setStatus(id, parsed.status);
    if (!updated) {
      throw new ApiError('Product not found.', 404);
    }
    deps.invalidateCatalogCache?.();
    await recordProductAudit(deps, ctx.session!.userId, {
      action: 'product.status',
      targetId: updated.id,
      before: before ? { id: before.id, sku: before.sku, status: before.status ?? 'active' } : null,
      after: { id: updated.id, sku: updated.sku, status: updated.status ?? 'active' },
    });
    return apiOk<AdminProductPayload>({ product: updated });
  }, deps);
}

/** `POST /api/admin/products/[id]/restock` — adjust stock by delta or set exact quantity. */
export function makeAdminRestockProductHandler(
  deps: AdminProductDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    consumeAdminMutationLimit(deps, ctx.session!.userId);
    const id = await resolveRouteId(routeContext);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminProductRestockSchema, body);
    const before = deps.auditLogStore ? await deps.productStore.findById(id) : null;
    const updated = await deps.productStore.adjustStock(id, parsed);
    if (!updated) {
      throw new ApiError('Product not found.', 404);
    }
    deps.invalidateCatalogCache?.();
    await recordProductAudit(deps, ctx.session!.userId, {
      action: 'product.restock',
      targetId: updated.id,
      before: before ? { id: before.id, sku: before.sku, stock: before.stock ?? 0 } : null,
      after: { id: updated.id, sku: updated.sku, stock: updated.stock ?? 0 },
      metadata:
        'delta' in parsed
          ? { mode: 'delta', delta: parsed.delta }
          : { mode: 'set', stock: parsed.stock },
    });
    if (deps.publishInventory) {
      try {
        await deps.publishInventory({
          productId: updated.id,
          slug: updated.slug,
          sku: updated.sku,
          stockTracking: 'pooled',
          availableStock: updated.stock ?? 0,
          totalStock: updated.stock ?? 0,
          reason: 'admin_adjustment',
        });
      } catch {
        // Real-time failures must never disrupt product restocks.
      }
    }
    return apiOk<AdminProductPayload>({ product: updated });
  }, deps);
}

export function createDefaultAdminProductDeps(
  productStore: AdminProductStore,
  auditLogStore: AuditLogStore = mongoAuditLogStore,
  findActor: (userId: string) => Promise<AuditActor | null> = mongoFindAuditActor
): AdminProductDeps {
  return {
    ...defaultAuthDeps,
    productStore,
    rateLimiter: adminRateLimiter,
    auditLogStore,
    findActor,
    invalidateCatalogCache: invalidatePublicCatalogCache,
    publishInventory: publishInventoryUpdated,
  };
}
