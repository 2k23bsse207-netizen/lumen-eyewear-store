import { z } from 'zod';
import { ApiError } from '@/lib/api/response';
import { firstIssueMessage } from '@/lib/api/validation';
import { MAX_LIMIT, paginationSchema } from '@/lib/api/pagination';
import { sanitizeImageUrl } from '@/lib/urlSafety';
import { PRODUCT_STATUS_ENUM, SLUG_REGEX } from '@/models/Product';
import {
  EYEWEAR_IMAGE_ANGLE_ENUM,
  FRAME_SHAPE_ENUM,
  FRAME_SIZE_LABEL_ENUM,
  HEX_COLOR_REGEX,
  LENS_TINT_ENUM,
  PRODUCT_IMAGE_PROVIDER_ENUM,
  SWATCH_PATTERN_ENUM,
} from '@/models/subschemas';
import {
  ADMIN_LOW_STOCK_THRESHOLD,
  type AdminProductSort,
  type AdminProductStatusFilter,
} from '@/lib/adminProductShared';
import {
  CUSTOMIZATION_GROUPS,
  OPTION_CODE_REGEX,
  type CustomizationGroup,
} from '@/types/customization';

export const ADMIN_PRODUCT_DEFAULT_LIMIT = 20;
export const ADMIN_MAX_SEARCH_LENGTH = 100;
export const ADMIN_MAX_PRICE = 100_000;
export const ADMIN_MAX_STOCK = 1_000_000;
export const ADMIN_MAX_RESTOCK_DELTA = 100_000;
export const ADMIN_MAX_GALLERY_IMAGES = 24;
export const ADMIN_MAX_SWATCHES = 24;
export const ADMIN_MAX_TAGS = 30;
export const ADMIN_MAX_FEATURES = 20;

export const ADMIN_PRODUCT_STATUS_FILTERS: readonly AdminProductStatusFilter[] = [
  'all',
  'active',
  'draft',
  'inactive',
  'archived',
  'low-stock',
];

export const ADMIN_PRODUCT_SORTS: readonly AdminProductSort[] = [
  'name-asc',
  'price-asc',
  'price-desc',
  'stock-asc',
  'updated-desc',
  'created-desc',
];

export { ADMIN_LOW_STOCK_THRESHOLD };

const TAG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PRODUCT_ID_REGEX = /^[a-zA-Z0-9_-]{1,120}$/;

export const PLACEHOLDER_PRODUCT_NAME_REGEX = /^untitled\s+draft$/i;
export const PLACEHOLDER_PRODUCT_SLUG_REGEX = /^draft-[a-z0-9-]+$/i;
export const PLACEHOLDER_PRODUCT_SKU_REGEX = /^DRAFT-/i;

export function isPlaceholderProductName(value: string | undefined | null): boolean {
  return typeof value === 'string' && PLACEHOLDER_PRODUCT_NAME_REGEX.test(value.trim());
}

export function isPlaceholderProductSlug(value: string | undefined | null): boolean {
  return typeof value === 'string' && PLACEHOLDER_PRODUCT_SLUG_REGEX.test(value.trim());
}

export function isPlaceholderProductSku(value: string | undefined | null): boolean {
  return typeof value === 'string' && PLACEHOLDER_PRODUCT_SKU_REGEX.test(value.trim());
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Validates and normalizes `http(s)` or root-relative `/` image URLs. */
export const safeImageUrlSchema = z
  .string()
  .trim()
  .min(1, { message: 'Image URL cannot be empty.' })
  .max(2048, { message: 'Image URL is too long.' })
  .transform((value, ctx) => {
    const sanitized = sanitizeImageUrl(value);
    if (!sanitized) {
      ctx.addIssue({
        code: 'custom',
        message: 'Image URL must be a valid http(s) URL or root-relative / path.',
      });
      return z.NEVER;
    }
    return sanitized;
  });

/** Strict eyewear product image asset (never accepts internal `storageKey`). */
export const productImageAssetInputSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1, { message: 'Image asset id is required.' })
      .max(120, { message: 'Image asset id is too long.' }),
    url: safeImageUrlSchema,
    alt: z
      .string()
      .trim()
      .max(240, { message: 'Image alt text must be 240 characters or fewer.' })
      .optional(),
    angle: z
      .enum(
        EYEWEAR_IMAGE_ANGLE_ENUM as [
          (typeof EYEWEAR_IMAGE_ANGLE_ENUM)[number],
          ...(typeof EYEWEAR_IMAGE_ANGLE_ENUM)[number][],
        ]
      )
      .optional(),
    sortOrder: z
      .number()
      .int({ message: 'Image sortOrder must be a whole integer.' })
      .min(0, { message: 'Image sortOrder cannot be negative.' })
      .max(10_000, { message: 'Image sortOrder is too large.' })
      .default(0),
    width: z
      .number()
      .int({ message: 'Image width must be a whole integer.' })
      .min(1, { message: 'Image width must be greater than zero.' })
      .max(20_000, { message: 'Image width is too large.' })
      .optional(),
    height: z
      .number()
      .int({ message: 'Image height must be a whole integer.' })
      .min(1, { message: 'Image height must be greater than zero.' })
      .max(20_000, { message: 'Image height is too large.' })
      .optional(),
    provider: z
      .enum(
        PRODUCT_IMAGE_PROVIDER_ENUM as unknown as [
          (typeof PRODUCT_IMAGE_PROVIDER_ENUM)[number],
          ...(typeof PRODUCT_IMAGE_PROVIDER_ENUM)[number][],
        ]
      )
      .optional(),
    mimeType: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, { message: 'Image mimeType cannot be empty.' })
      .max(100, { message: 'Image mimeType is too long.' })
      .optional(),
    fileSize: z
      .number()
      .int({ message: 'Image fileSize must be a whole integer.' })
      .min(1, { message: 'Image fileSize must be greater than zero.' })
      .max(50 * 1024 * 1024, { message: 'Image fileSize is too large.' })
      .optional(),
  })
  .strict();

function validateImageCollection(
  images: Array<{ id: string }> | undefined,
  coverImageId: string | null | undefined,
  ctx: z.RefinementCtx,
  label: string
): void {
  const list = images ?? [];
  const seen = new Set<string>();
  for (let i = 0; i < list.length; i += 1) {
    const id = list[i]!.id;
    if (seen.has(id)) {
      ctx.addIssue({
        code: 'custom',
        message: `Duplicate image asset id "${id}" in ${label}.`,
        path: [i, 'id'],
      });
    }
    seen.add(id);
  }
  if (typeof coverImageId === 'string' && coverImageId.length > 0 && !seen.has(coverImageId)) {
    ctx.addIssue({
      code: 'custom',
      message: `coverImageId "${coverImageId}" must reference an image in ${label}.`,
    });
  }
}

export const frameSwatchInputSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1, { message: 'Swatch id is required.' })
      .max(100, { message: 'Swatch id is too long.' }),
    name: z
      .string()
      .trim()
      .min(1, { message: 'Swatch name is required.' })
      .max(100, { message: 'Swatch name is too long.' }),
    hex: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, { message: 'Swatch hex must be a valid 6-digit hex color.' }),
    secondaryHex: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, { message: 'Secondary hex must be a valid 6-digit hex color.' })
      .optional(),
    pattern: z
      .enum(
        SWATCH_PATTERN_ENUM as [
          (typeof SWATCH_PATTERN_ENUM)[number],
          ...(typeof SWATCH_PATTERN_ENUM)[number][],
        ]
      )
      .default('solid'),
    sku: z
      .string()
      .trim()
      .max(80, { message: 'Swatch SKU must be 80 characters or fewer.' })
      .transform((value) => (value.length > 0 ? value : undefined))
      .optional(),
    priceDelta: z
      .number()
      .finite({ message: 'Swatch price adjustment must be a finite number.' })
      .min(-1000, { message: 'Swatch price adjustment cannot be less than -$1000.' })
      .max(10_000, { message: 'Swatch price adjustment cannot exceed $10000.' })
      .transform(roundCurrency)
      .nullable()
      .optional(),
    stock: z
      .number()
      .int({ message: 'Swatch stock must be a whole number.' })
      .min(0, { message: 'Swatch stock cannot be negative.' })
      .max(1_000_000, { message: 'Swatch stock cannot exceed 1000000.' })
      .optional(),
    isActive: z.boolean().optional(),
    isDefault: z.boolean().optional(),
    lowStockThreshold: z
      .number()
      .int({ message: 'Variant low-stock threshold must be a whole number.' })
      .min(0, { message: 'Variant low-stock threshold cannot be negative.' })
      .max(10_000, { message: 'Variant low-stock threshold cannot exceed 10000.' })
      .optional(),
    weightGrams: z
      .number()
      .finite({ message: 'Variant weight must be a finite number.' })
      .min(1, { message: 'Variant weight must be at least 1 gram.' })
      .max(150, { message: 'Variant weight cannot exceed 150 grams.' })
      .optional(),
    images: z
      .array(productImageAssetInputSchema)
      .max(ADMIN_MAX_GALLERY_IMAGES, {
        message: `At most ${ADMIN_MAX_GALLERY_IMAGES} images are allowed per swatch.`,
      })
      .optional(),
    coverImageId: z
      .string()
      .trim()
      .min(1, { message: 'Swatch coverImageId cannot be empty.' })
      .max(120, { message: 'Swatch coverImageId is too long.' })
      .optional(),
    coverImageUrl: safeImageUrlSchema.optional(),
  })
  .strict()
  .superRefine((swatch, ctx) => {
    validateImageCollection(
      swatch.images,
      swatch.coverImageId,
      ctx,
      `swatch "${swatch.id}"`
    );
  });

export const frameSpecificationsInputSchema = z
  .object({
    frameWidthMm: z
      .number()
      .finite()
      .min(80, { message: 'Frame width must be between 80 and 200 mm.' })
      .max(200, { message: 'Frame width must be between 80 and 200 mm.' })
      .nullable()
      .optional(),
    lensWidthMm: z
      .number()
      .finite()
      .min(30, { message: 'Lens width must be between 30 and 90 mm.' })
      .max(90, { message: 'Lens width must be between 30 and 90 mm.' })
      .nullable()
      .optional(),
    bridgeWidthMm: z
      .number()
      .finite()
      .min(10, { message: 'Bridge width must be between 10 and 35 mm.' })
      .max(35, { message: 'Bridge width must be between 10 and 35 mm.' })
      .nullable()
      .optional(),
    templeLengthMm: z
      .number()
      .finite()
      .min(100, { message: 'Temple length must be between 100 and 180 mm.' })
      .max(180, { message: 'Temple length must be between 100 and 180 mm.' })
      .nullable()
      .optional(),
    lensHeightMm: z
      .number()
      .finite()
      .min(20, { message: 'Lens height must be between 20 and 80 mm.' })
      .max(80, { message: 'Lens height must be between 20 and 80 mm.' })
      .nullable()
      .optional(),
    weightGrams: z
      .number()
      .finite()
      .min(1, { message: 'Frame weight must be between 1 and 150 grams.' })
      .max(150, { message: 'Frame weight must be between 1 and 150 grams.' })
      .nullable()
      .optional(),
    sizeLabel: z
      .enum(
        FRAME_SIZE_LABEL_ENUM as [
          (typeof FRAME_SIZE_LABEL_ENUM)[number],
          ...(typeof FRAME_SIZE_LABEL_ENUM)[number][],
        ]
      )
      .nullable()
      .optional(),
    material: z
      .string()
      .trim()
      .max(120, { message: 'Frame material is too long.' })
      .nullable()
      .optional(),
    rimType: z
      .string()
      .trim()
      .max(120, { message: 'Rim type is too long.' })
      .nullable()
      .optional(),
    nosePads: z
      .string()
      .trim()
      .max(120, { message: 'Nose pads description is too long.' })
      .nullable()
      .optional(),
    springHinges: z.boolean().nullable().optional(),
    pdRange: z
      .string()
      .trim()
      .max(60, { message: 'PD range is too long.' })
      .nullable()
      .optional(),
  })
  .strict();

const categoryTagSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, { message: 'Category tag cannot be empty.' })
  .max(60, { message: 'Category tag is too long.' })
  .regex(TAG_REGEX, {
    message: 'Category tags must be lowercase alphanumeric words separated by hyphens.',
  });

const priceSchema = z
  .number()
  .finite()
  .min(0.01, { message: 'Product price must be greater than zero.' })
  .max(ADMIN_MAX_PRICE, { message: `Product price cannot exceed $${ADMIN_MAX_PRICE}.` })
  .transform(roundCurrency);

const nullableOriginalPriceSchema = priceSchema.nullable().optional();

const stockSchema = z
  .number()
  .int({ message: 'Product stock must be a whole integer.' })
  .min(0, { message: 'Product stock cannot be negative.' })
  .max(ADMIN_MAX_STOCK, { message: `Product stock cannot exceed ${ADMIN_MAX_STOCK}.` });

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, { message: 'Product slug is required.' })
  .max(160, { message: 'Product slug is too long.' })
  .regex(SLUG_REGEX, {
    message: 'Product slug must be URL-safe lowercase alphanumeric/hyphens.',
  });

const swatchesArraySchema = z
  .array(frameSwatchInputSchema)
  .max(ADMIN_MAX_SWATCHES, {
    message: `At most ${ADMIN_MAX_SWATCHES} frame color swatches are allowed.`,
  })
  .superRefine((swatches, ctx) => {
    const seen = new Set<string>();
    const seenSkus = new Set<string>();
    let withStock = 0;
    let defaultCount = 0;
    for (let i = 0; i < swatches.length; i += 1) {
      const id = swatches[i]!.id;
      if (seen.has(id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate swatch id "${id}".`,
          path: [i, 'id'],
        });
      }
      seen.add(id);

      const normalizedSku = swatches[i]!.sku?.trim().toLowerCase();
      if (normalizedSku) {
        if (seenSkus.has(normalizedSku)) {
          ctx.addIssue({
            code: 'custom',
            message: `Duplicate swatch SKU "${swatches[i]!.sku}".`,
            path: [i, 'sku'],
          });
        }
        seenSkus.add(normalizedSku);
      }

      if (swatches[i]!.isDefault === true) {
        defaultCount += 1;
        if (defaultCount > 1) {
          ctx.addIssue({
            code: 'custom',
            message: 'At most one frame color swatch can be marked as default.',
            path: [i, 'isDefault'],
          });
        }
      }

      if (typeof swatches[i]!.stock === 'number') withStock += 1;
    }

    // Migration safety net: per-colour stock tracking is all-or-nothing so a
    // product can never mix variant stock with the legacy pooled stock model.
    if (withStock > 0 && withStock !== swatches.length) {
      ctx.addIssue({
        code: 'custom',
        message:
          'Set a stock quantity for every frame colour, or omit stock on all of them to keep pooled stock.',
        path: ['stock'],
      });
    }
  });

const categoryTagsArraySchema = z
  .array(categoryTagSchema)
  .max(ADMIN_MAX_TAGS, { message: `At most ${ADMIN_MAX_TAGS} category tags are allowed.` })
  .transform((tags) => Array.from(new Set(tags)));

const featuresArraySchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, { message: 'Feature entries cannot be empty.' })
      .max(300, { message: 'Feature entry is too long.' })
  )
  .max(ADMIN_MAX_FEATURES, { message: `At most ${ADMIN_MAX_FEATURES} features are allowed.` });

const galleryImagesArraySchema = z
  .array(productImageAssetInputSchema)
  .max(ADMIN_MAX_GALLERY_IMAGES, {
    message: `At most ${ADMIN_MAX_GALLERY_IMAGES} gallery images are allowed.`,
  });

const baseEditableFields = {
  name: z
    .string()
    .trim()
    .min(1, { message: 'Product name is required.' })
    .max(160, { message: 'Product name must be 160 characters or fewer.' }),
  slug: slugSchema,
  sku: z
    .string()
    .trim()
    .min(1, { message: 'Product SKU is required.' })
    .max(80, { message: 'Product SKU must be 80 characters or fewer.' }),
  brandLine: z
    .string()
    .trim()
    .min(1, { message: 'Brand line is required.' })
    .max(120, { message: 'Brand line is too long.' }),
  description: z
    .string()
    .trim()
    .min(1, { message: 'Product description is required.' })
    .max(4000, { message: 'Product description must be 4000 characters or fewer.' }),
  price: priceSchema,
  originalPrice: nullableOriginalPriceSchema,
  stock: stockSchema,
  status: z.enum(
    PRODUCT_STATUS_ENUM as unknown as [
      (typeof PRODUCT_STATUS_ENUM)[number],
      ...(typeof PRODUCT_STATUS_ENUM)[number][],
    ]
  ),
  categoryTags: categoryTagsArraySchema,
  shape: z.enum(
    FRAME_SHAPE_ENUM as [
      (typeof FRAME_SHAPE_ENUM)[number],
      ...(typeof FRAME_SHAPE_ENUM)[number][],
    ]
  ),
  lensType: z.enum(
    LENS_TINT_ENUM as [
      (typeof LENS_TINT_ENUM)[number],
      ...(typeof LENS_TINT_ENUM)[number][],
    ]
  ),
  badge: z
    .string()
    .trim()
    .max(60, { message: 'Badge label must be 60 characters or fewer.' })
    .nullable()
    .optional(),
  deliveryNote: z
    .string()
    .trim()
    .min(1, { message: 'Delivery note is required.' })
    .max(200, { message: 'Delivery note must be 200 characters or fewer.' }),
  imageUrl: safeImageUrlSchema.nullable().optional(),
  coverImageId: z
    .string()
    .trim()
    .min(1, { message: 'coverImageId cannot be empty.' })
    .max(120, { message: 'coverImageId is too long.' })
    .nullable()
    .optional(),
  galleryImages: galleryImagesArraySchema.optional(),
  features: featuresArraySchema,
  specifications: frameSpecificationsInputSchema,
  swatches: swatchesArraySchema,
};

const customizationOptionCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(OPTION_CODE_REGEX, { message: 'Invalid customization option code.' });

const customizationCodeListSchema = z
  .array(customizationOptionCodeSchema)
  .max(60, { message: 'Too many option codes in group override.' })
  .transform((codes) => Array.from(new Set(codes)));

const customizationGroupCodesInputSchema = z
  .object({
    usage: customizationCodeListSchema.optional(),
    'lens-type': customizationCodeListSchema.optional(),
    'lens-index': customizationCodeListSchema.optional(),
    coating: customizationCodeListSchema.optional(),
    polarization: customizationCodeListSchema.optional(),
    addon: customizationCodeListSchema.optional(),
    engraving: customizationCodeListSchema.optional(),
    'quick-select': customizationCodeListSchema.optional(),
  })
  .strict();

export const productCustomizationSettingsInputSchema = z
  .object({
    disabledOptions: customizationGroupCodesInputSchema.optional(),
    allowedOptions: customizationGroupCodesInputSchema.optional(),
    defaults: z
      .object({
        quickSelectCode: customizationOptionCodeSchema.optional(),
        usageCode: customizationOptionCodeSchema.optional(),
        lensTypeCode: customizationOptionCodeSchema.optional(),
        lensIndexCode: customizationOptionCodeSchema.optional(),
        coatingCode: customizationOptionCodeSchema.optional(),
        isPolarized: z.boolean().optional(),
      })
      .strict()
      .optional(),
    recommendedUpgrades: z
      .object({
        lensTypeCodes: customizationCodeListSchema.optional(),
        lensIndexCodes: customizationCodeListSchema.optional(),
        coatingCodes: customizationCodeListSchema.optional(),
        addonCodes: customizationCodeListSchema.optional(),
        quickSelectCodes: customizationCodeListSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((settings, ctx) => {
    const checkDefaultAllowed = (
      group: CustomizationGroup,
      defaultCode: string | undefined,
      fieldPath: string
    ) => {
      if (!defaultCode) return;
      const disabled = settings.disabledOptions?.[group] ?? [];
      if (disabled.includes(defaultCode)) {
        ctx.addIssue({
          code: 'custom',
          message: `Default option "${defaultCode}" cannot also be disabled for this product.`,
          path: ['defaults', fieldPath],
        });
      }
      const allowed = settings.allowedOptions?.[group];
      if (Array.isArray(allowed) && allowed.length > 0 && !allowed.includes(defaultCode)) {
        ctx.addIssue({
          code: 'custom',
          message: `Default option "${defaultCode}" must be included in the enabled ${group} options.`,
          path: ['defaults', fieldPath],
        });
      }
    };

    if (settings.defaults) {
      checkDefaultAllowed('quick-select', settings.defaults.quickSelectCode, 'quickSelectCode');
      checkDefaultAllowed('usage', settings.defaults.usageCode, 'usageCode');
      checkDefaultAllowed('lens-type', settings.defaults.lensTypeCode, 'lensTypeCode');
      checkDefaultAllowed('lens-index', settings.defaults.lensIndexCode, 'lensIndexCode');
      checkDefaultAllowed('coating', settings.defaults.coatingCode, 'coatingCode');
    }

    for (const group of CUSTOMIZATION_GROUPS) {
      const allowed = settings.allowedOptions?.[group] ?? [];
      const disabled = settings.disabledOptions?.[group] ?? [];
      if (allowed.length > 0 && disabled.length > 0) {
        const disabledSet = new Set(disabled);
        const overlap = allowed.find((c) => disabledSet.has(c));
        if (overlap) {
          ctx.addIssue({
            code: 'custom',
            message: `Option "${overlap}" cannot be both allowed and disabled in ${group}.`,
            path: ['disabledOptions', group],
          });
        }
      }
    }
  });

const relatedProductIdSchema = z
  .string()
  .trim()
  .min(1, { message: 'Related product ID cannot be empty.' })
  .max(120, { message: 'Related product ID is too long.' })
  .regex(PRODUCT_ID_REGEX, { message: 'Invalid related product ID format.' });

export const productRelatedProductsConfigInputSchema = z
  .object({
    pinnedProductIds: z
      .array(relatedProductIdSchema)
      .max(24, { message: 'At most 24 related products can be pinned.' })
      .transform((ids) => Array.from(new Set(ids)))
      .optional(),
    excludedProductIds: z
      .array(relatedProductIdSchema)
      .max(50, { message: 'At most 50 related products can be excluded.' })
      .transform((ids) => Array.from(new Set(ids)))
      .optional(),
    fillRemaining: z.boolean().default(true),
  })
  .strict()
  .superRefine((cfg, ctx) => {
    const pinned = cfg.pinnedProductIds ?? [];
    const excludedSet = new Set(cfg.excludedProductIds ?? []);
    for (const id of pinned) {
      if (excludedSet.has(id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Product "${id}" cannot be both pinned and excluded.`,
          path: ['excludedProductIds'],
        });
      }
    }
  });

/**
 * Strict creation schema: rejects unknown/privileged fields (`role`, `rating`,
 * `reviewCount`, `sourceId`, `_id`, legacy `images`, apparel fields).
 * Published products (`status: 'active'`, the default) enforce all required
 * fields and essential eyewear specs; drafts (`status: 'inactive'`) allow
 * incomplete data while keeping advanced specs genuinely optional on both.
 */
export const adminProductCreateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .max(160, { message: 'Product name must be 160 characters or fewer.' })
      .transform((value) => (value.length > 0 ? value : undefined))
      .optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .max(160, { message: 'Product slug must be 160 characters or fewer.' })
      .refine((value) => value.length === 0 || SLUG_REGEX.test(value), {
        message: 'Product slug must be URL-safe lowercase alphanumeric/hyphens.',
      })
      .transform((value) => (value.length > 0 ? value : undefined))
      .optional(),
    sku: z
      .string()
      .trim()
      .max(80, { message: 'Product SKU must be 80 characters or fewer.' })
      .transform((value) => (value.length > 0 ? value : undefined))
      .optional(),
    brandLine: baseEditableFields.brandLine.default('Lumen Studio'),
    description: z
      .string()
      .trim()
      .max(4000, { message: 'Product description must be 4000 characters or fewer.' })
      .optional(),
    price: z
      .number()
      .finite()
      .min(0, { message: 'Product price cannot be negative.' })
      .max(ADMIN_MAX_PRICE, { message: `Product price cannot exceed $${ADMIN_MAX_PRICE}.` })
      .transform(roundCurrency)
      .optional(),
    originalPrice: baseEditableFields.originalPrice,
    stock: baseEditableFields.stock.default(0),
    status: baseEditableFields.status.default('active'),
    categoryTags: categoryTagsArraySchema.default([]),
    shape: baseEditableFields.shape.optional(),
    lensType: baseEditableFields.lensType.default('clear'),
    badge: baseEditableFields.badge,
    deliveryNote: baseEditableFields.deliveryNote.default('Ships in 48 hours'),
    imageUrl: baseEditableFields.imageUrl,
    coverImageId: baseEditableFields.coverImageId,
    galleryImages: baseEditableFields.galleryImages.default([]),
    features: baseEditableFields.features.default([]),
    specifications: frameSpecificationsInputSchema.default({}),
    swatches: swatchesArraySchema.default([]),
    customizationSettings: productCustomizationSettingsInputSchema.nullable().optional(),
    relatedProductsConfig: productRelatedProductsConfigInputSchema.nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const isPublished = data.status === 'active';

    if (isPublished) {
      if (!data.name) {
        ctx.addIssue({ code: 'custom', message: 'Product name is required.', path: ['name'] });
      } else if (isPlaceholderProductName(data.name)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Replace the placeholder product name before publishing.',
          path: ['name'],
        });
      }
      if (!data.slug) {
        ctx.addIssue({ code: 'custom', message: 'Product slug is required.', path: ['slug'] });
      } else if (isPlaceholderProductSlug(data.slug)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Replace the placeholder draft slug before publishing.',
          path: ['slug'],
        });
      }
      if (!data.sku) {
        ctx.addIssue({ code: 'custom', message: 'Product SKU is required.', path: ['sku'] });
      } else if (isPlaceholderProductSku(data.sku)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Replace the placeholder DRAFT SKU before publishing.',
          path: ['sku'],
        });
      }
      if (!data.description) {
        ctx.addIssue({ code: 'custom', message: 'Product description is required.', path: ['description'] });
      }
      if (typeof data.price !== 'number' || data.price < 0.01) {
        ctx.addIssue({ code: 'custom', message: 'Product price must be greater than zero.', path: ['price'] });
      }
      if (!data.shape) {
        ctx.addIssue({ code: 'custom', message: 'Frame shape is required.', path: ['shape'] });
      }
      if (!data.categoryTags || data.categoryTags.length < 1) {
        ctx.addIssue({ code: 'custom', message: 'Product must include at least one category tag.', path: ['categoryTags'] });
      }
      if (!data.swatches || data.swatches.length < 1) {
        ctx.addIssue({ code: 'custom', message: 'Product must include at least one frame color swatch.', path: ['swatches'] });
      }
      const specs = data.specifications ?? {};
      if (!specs.sizeLabel) {
        ctx.addIssue({ code: 'custom', message: 'Size fit is required to publish.', path: ['specifications', 'sizeLabel'] });
      }
      if (!specs.material || !specs.material.trim()) {
        ctx.addIssue({ code: 'custom', message: 'Frame material is required to publish.', path: ['specifications', 'material'] });
      }
      if (typeof specs.lensWidthMm !== 'number') {
        ctx.addIssue({ code: 'custom', message: 'Lens width is required to publish.', path: ['specifications', 'lensWidthMm'] });
      }
      if (typeof specs.bridgeWidthMm !== 'number') {
        ctx.addIssue({ code: 'custom', message: 'Bridge width is required to publish.', path: ['specifications', 'bridgeWidthMm'] });
      }
      if (typeof specs.templeLengthMm !== 'number') {
        ctx.addIssue({ code: 'custom', message: 'Temple length is required to publish.', path: ['specifications', 'templeLengthMm'] });
      }
    }

    if (
      typeof data.originalPrice === 'number' &&
      typeof data.price === 'number' &&
      data.price > 0 &&
      data.originalPrice <= data.price
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Original price must be greater than active price.',
        path: ['originalPrice'],
      });
    }
    validateImageCollection(
      data.galleryImages,
      data.coverImageId,
      ctx,
      'galleryImages'
    );
    if (typeof data.price === 'number' && data.price > 0) {
      for (let i = 0; i < data.swatches.length; i += 1) {
        const sw = data.swatches[i]!;
        const delta = typeof sw.priceDelta === 'number' ? sw.priceDelta : 0;
        if (roundCurrency(data.price + delta) < 0.01) {
          ctx.addIssue({
            code: 'custom',
            message: `Swatch "${sw.name}" price adjustment would reduce frame price below $0.01.`,
            path: ['swatches', i, 'priceDelta'],
          });
        }
      }
    }
  });

export type AdminProductCreateParsed = z.infer<typeof adminProductCreateSchema>;

/**
 * Strict update schema: partial editable eyewear fields. Disallows modifying
 * `sourceId`, `_id`, `rating`, `reviewCount`, or role/authorization fields.
 */
export const adminProductUpdateSchema = z
  .object({
    name: baseEditableFields.name.optional(),
    slug: baseEditableFields.slug.optional(),
    sku: baseEditableFields.sku.optional(),
    brandLine: baseEditableFields.brandLine.optional(),
    description: z
      .string()
      .trim()
      .max(4000, { message: 'Product description must be 4000 characters or fewer.' })
      .optional(),
    price: z
      .number()
      .finite()
      .min(0, { message: 'Product price cannot be negative.' })
      .max(ADMIN_MAX_PRICE, { message: `Product price cannot exceed $${ADMIN_MAX_PRICE}.` })
      .transform(roundCurrency)
      .optional(),
    originalPrice: baseEditableFields.originalPrice,
    stock: baseEditableFields.stock.optional(),
    status: baseEditableFields.status.optional(),
    categoryTags: categoryTagsArraySchema.optional(),
    shape: baseEditableFields.shape.optional(),
    lensType: baseEditableFields.lensType.optional(),
    badge: baseEditableFields.badge,
    deliveryNote: baseEditableFields.deliveryNote.optional(),
    imageUrl: baseEditableFields.imageUrl,
    coverImageId: baseEditableFields.coverImageId,
    galleryImages: baseEditableFields.galleryImages,
    features: baseEditableFields.features.optional(),
    specifications: frameSpecificationsInputSchema.optional(),
    swatches: swatchesArraySchema.optional(),
    customizationSettings: productCustomizationSettingsInputSchema.nullable().optional(),
    relatedProductsConfig: productRelatedProductsConfigInputSchema.nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Provide at least one field to update.',
      });
      return;
    }
    if (data.status === 'active') {
      if (data.name !== undefined && isPlaceholderProductName(data.name)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Replace the placeholder product name before publishing.',
          path: ['name'],
        });
      }
      if (data.slug !== undefined && isPlaceholderProductSlug(data.slug)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Replace the placeholder draft slug before publishing.',
          path: ['slug'],
        });
      }
      if (data.sku !== undefined && isPlaceholderProductSku(data.sku)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Replace the placeholder DRAFT SKU before publishing.',
          path: ['sku'],
        });
      }
      if (data.price !== undefined && data.price < 0.01) {
        ctx.addIssue({
          code: 'custom',
          message: 'Product price must be greater than zero.',
          path: ['price'],
        });
      }
      if (data.description !== undefined && !data.description.trim()) {
        ctx.addIssue({
          code: 'custom',
          message: 'Product description is required.',
          path: ['description'],
        });
      }
      if (data.categoryTags !== undefined && data.categoryTags.length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'Product must include at least one category tag.',
          path: ['categoryTags'],
        });
      }
      if (data.swatches !== undefined && data.swatches.length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'Product must include at least one frame color swatch.',
          path: ['swatches'],
        });
      }
    }
    if (
      typeof data.price === 'number' &&
      typeof data.originalPrice === 'number' &&
      data.price > 0 &&
      data.originalPrice <= data.price
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Original price must be greater than active price.',
        path: ['originalPrice'],
      });
    }
    if (data.galleryImages !== undefined) {
      validateImageCollection(
        data.galleryImages,
        data.coverImageId,
        ctx,
        'galleryImages'
      );
    }
    if (typeof data.price === 'number' && data.price > 0 && data.swatches !== undefined) {
      for (let i = 0; i < data.swatches.length; i += 1) {
        const sw = data.swatches[i]!;
        const delta = typeof sw.priceDelta === 'number' ? sw.priceDelta : 0;
        if (roundCurrency(data.price + delta) < 0.01) {
          ctx.addIssue({
            code: 'custom',
            message: `Swatch "${sw.name}" price adjustment would reduce frame price below $0.01.`,
            path: ['swatches', i, 'priceDelta'],
          });
        }
      }
    }
  });

export type AdminProductUpdateParsed = z.infer<typeof adminProductUpdateSchema>;

export const adminProductStatusSchema = z
  .object({
    status: z.enum(
      PRODUCT_STATUS_ENUM as unknown as [
        (typeof PRODUCT_STATUS_ENUM)[number],
        ...(typeof PRODUCT_STATUS_ENUM)[number][],
      ]
    ),
  })
  .strict();

export type AdminProductStatusParsed = z.infer<typeof adminProductStatusSchema>;

export const adminProductRestockSchema = z.union([
  z
    .object({
      delta: z
        .number()
        .int({ message: 'Stock adjustment delta must be a whole integer.' })
        .min(-ADMIN_MAX_RESTOCK_DELTA, {
          message: `Stock adjustment cannot decrease by more than ${ADMIN_MAX_RESTOCK_DELTA}.`,
        })
        .max(ADMIN_MAX_RESTOCK_DELTA, {
          message: `Stock adjustment cannot increase by more than ${ADMIN_MAX_RESTOCK_DELTA}.`,
        })
        .refine((val) => val !== 0, {
          message: 'Stock adjustment delta cannot be zero.',
        }),
    })
    .strict(),
  z
    .object({
      stock: stockSchema,
    })
    .strict(),
]);

export type AdminProductRestockParsed = z.infer<typeof adminProductRestockSchema>;

export const adminProductQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1)
    .max(ADMIN_MAX_SEARCH_LENGTH, { message: 'Search query is too long.' })
    .optional(),
  category: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(60, { message: 'Category filter is too long.' })
    .optional(),
  status: z
    .enum(
      ADMIN_PRODUCT_STATUS_FILTERS as [
        AdminProductStatusFilter,
        ...AdminProductStatusFilter[],
      ]
    )
    .default('all'),
  sort: z
    .enum(ADMIN_PRODUCT_SORTS as [AdminProductSort, ...AdminProductSort[]])
    .default('name-asc'),
  ...paginationSchema.extend({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_LIMIT)
      .default(ADMIN_PRODUCT_DEFAULT_LIMIT),
  }).shape,
});

export type AdminProductQueryParsed = z.infer<typeof adminProductQuerySchema>;

/** Safely decodes and validates a product path param (supports legacy `sourceId` and Mongo ObjectId). */
export function parseProductIdParam(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new ApiError('Invalid product id.', 400);
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw).trim();
  } catch {
    throw new ApiError('Invalid product id encoding.', 400);
  }
  if (!PRODUCT_ID_REGEX.test(decoded)) {
    throw new ApiError('Invalid product id format.', 400);
  }
  return decoded;
}

export function parseAdminBody<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(firstIssueMessage(result.error), 400);
  }
  return result.data;
}
