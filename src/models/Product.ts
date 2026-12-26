import { Schema } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';
import {
  FRAME_SHAPE_ENUM,
  FrameSpecificationsSchema,
  FrameSwatchSchema,
  isValidSafeImageUrl,
  LENS_TINT_ENUM,
  ProductCustomizationSettingsSchema,
  ProductImageAssetSchema,
  ProductRelatedProductsConfigSchema,
  type StoredFrameSwatch,
  type StoredProductImageAsset,
} from '@/models/subschemas';
import type {
  FrameShape,
  FrameSpecifications,
  LensTintType,
  ProductCustomizationSettings,
  ProductRelatedProductsConfig,
} from '@/types/eyewear';

export type ProductStatus = 'active' | 'inactive';

export interface IProduct {
  /**
   * D1: legacy frontend id (`prod-1124125`) preserved so favorites, cart,
   * reviews, and the guest default favorite keep resolving after the DB swap.
   */
  sourceId?: string;
  slug: string;
  sku: string;
  name: string;
  brandLine: string;
  description: string;
  price: number;
  originalPrice?: number;
  stock: number;
  lowStockThreshold?: number;
  status: ProductStatus;
  categoryTags: string[];
  shape: FrameShape;
  lensType: LensTintType;
  badge?: string;
  deliveryNote: string;
  imageUrl?: string;
  coverImageId?: string;
  galleryImages?: StoredProductImageAsset[];
  images: string[];
  features: string[];
  specifications: FrameSpecifications;
  swatches: StoredFrameSwatch[];
  rating: number;
  reviewCount: number;
  customizationSettings?: ProductCustomizationSettings;
  relatedProductsConfig?: ProductRelatedProductsConfig;
  createdAt?: Date;
  updatedAt?: Date;
}

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const productSchema = new Schema<IProduct>(
  {
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [SLUG_REGEX, 'Product slug must be URL-safe lowercase alphanumeric/hyphens.'],
    },
    sourceId: { type: String, trim: true },
    sku: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    brandLine: { type: String, required: true, trim: true, default: 'Lumen Studio' },
    description: {
      type: String,
      trim: true,
      default: '',
      required: function (this: { status?: ProductStatus }) {
        return this.status !== 'inactive';
      },
    },
    price: {
      type: Number,
      default: 0,
      required: function (this: { status?: ProductStatus }) {
        return this.status !== 'inactive';
      },
      validate: {
        validator: function (this: unknown, value: number | undefined) {
          const status = (this as { status?: ProductStatus } | undefined)?.status;
          if (status === 'inactive') {
            return value === undefined || value >= 0;
          }
          return typeof value === 'number' && value >= 0.01;
        },
        message: 'Product price must be greater than zero.',
      },
    },
    originalPrice: {
      type: Number,
      min: [0.01, 'Original price must be greater than zero.'],
    },
    stock: {
      type: Number,
      required: true,
      min: [0, 'Product stock cannot be negative.'],
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Product stock must be a whole integer.',
      },
    },
    lowStockThreshold: {
      type: Number,
      min: [0, 'Low-stock threshold cannot be negative.'],
      max: [10_000, 'Low-stock threshold cannot exceed 10000.'],
      default: 10,
      validate: {
        validator: (value?: number) => value === undefined || Number.isInteger(value),
        message: 'Low-stock threshold must be a whole integer.',
      },
    },
    status: {
      type: String,
      required: true,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    categoryTags: {
      type: [
        {
          type: String,
          trim: true,
          lowercase: true,
        },
      ],
      default: [],
      validate: {
        validator: function (this: unknown, tags: string[]) {
          const status = (this as { status?: ProductStatus } | undefined)?.status;
          if (status === 'inactive') return Array.isArray(tags);
          return Array.isArray(tags) && tags.length > 0;
        },
        message: 'Product must include at least one category tag.',
      },
    },
    shape: {
      type: String,
      enum: FRAME_SHAPE_ENUM,
      required: function (this: { status?: ProductStatus }) {
        return this.status !== 'inactive';
      },
    },
    lensType: {
      type: String,
      required: true,
      enum: LENS_TINT_ENUM,
      default: 'clear',
    },
    badge: { type: String, trim: true },
    deliveryNote: {
      type: String,
      required: true,
      trim: true,
      default: 'Ships in 48 hours',
    },
    imageUrl: {
      type: String,
      trim: true,
      validate: {
        validator: isValidSafeImageUrl,
        message: 'imageUrl must be a valid http(s) URL or root-relative / path.',
      },
    },
    coverImageId: {
      type: String,
      trim: true,
    },
    galleryImages: {
      type: [ProductImageAssetSchema],
      default: [],
    },
    images: {
      type: [{ type: String, trim: true }],
      default: [],
      validate: {
        validator: (urls: string[]) => urls.every((u) => isValidSafeImageUrl(u)),
        message: 'All product image URLs must use http(s) or a root-relative / path.',
      },
    },
    features: {
      type: [{ type: String, trim: true }],
      default: [],
    },
    specifications: {
      type: FrameSpecificationsSchema,
      default: () => ({}),
    },
    swatches: {
      type: [FrameSwatchSchema],
      default: [],
      validate: {
        validator: function (this: unknown, swatches: StoredFrameSwatch[]) {
          const status = (this as { status?: ProductStatus } | undefined)?.status;
          if (status === 'inactive') return Array.isArray(swatches);
          return Array.isArray(swatches) && swatches.length > 0;
        },
        message: 'Product must include at least one frame color swatch.',
      },
    },
    rating: {
      type: Number,
      required: true,
      min: 0,
      max: 5,
      default: 5,
    },
    reviewCount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'reviewCount must be a whole integer.',
      },
    },
    customizationSettings: {
      type: ProductCustomizationSettingsSchema,
      default: undefined,
    },
    relatedProductsConfig: {
      type: ProductRelatedProductsConfigSchema,
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

productSchema.pre('validate', function () {
  if (this.status !== 'inactive') {
    const specs = this.specifications ?? ({} as Partial<FrameSpecifications>);
    if (
      typeof specs.lensWidthMm !== 'number' ||
      typeof specs.bridgeWidthMm !== 'number' ||
      typeof specs.templeLengthMm !== 'number' ||
      !specs.sizeLabel ||
      !specs.material?.trim()
    ) {
      throw new Error(
        'Published products require essential frame specifications (size fit, material, lens width, bridge width, and temple length).'
      );
    }
  }

  if (
    typeof this.originalPrice === 'number' &&
    typeof this.price === 'number' &&
    this.price > 0 &&
    this.originalPrice <= this.price
  ) {
    throw new Error('originalPrice must be greater than active price.');
  }

  const gallery = Array.isArray(this.galleryImages) ? this.galleryImages : [];
  const seenIds = new Set<string>();
  for (const img of gallery) {
    if (seenIds.has(img.id)) {
      throw new Error(`Duplicate gallery image asset id "${img.id}".`);
    }
    seenIds.add(img.id);
  }

  if (this.coverImageId) {
    const matched = gallery.find((img) => img.id === this.coverImageId);
    if (!matched) {
      throw new Error(
        `Product coverImageId "${this.coverImageId}" must reference an image in galleryImages.`
      );
    }
    this.imageUrl = matched.url;
  } else if (!this.imageUrl) {
    if (gallery.length > 0) {
      const sorted = [...gallery].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      if (sorted[0]?.url) {
        this.imageUrl = sorted[0].url;
      }
    } else if (Array.isArray(this.images) && this.images.length > 0) {
      const firstLegacy = this.images.find((u) => typeof u === 'string' && u.trim().length > 0);
      if (firstLegacy) {
        this.imageUrl = firstLegacy.trim();
      }
    }
  }

  const relatedCfg = this.relatedProductsConfig;
  if (relatedCfg) {
    const selfIds = new Set(
      [
        this.sourceId,
        this.slug,
        (this as { _id?: unknown })._id ? String((this as { _id?: unknown })._id) : undefined,
      ]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim())
    );
    const pinned = Array.isArray(relatedCfg.pinnedProductIds)
      ? relatedCfg.pinnedProductIds.map((v) => v.trim()).filter(Boolean)
      : [];
    const excluded = Array.isArray(relatedCfg.excludedProductIds)
      ? relatedCfg.excludedProductIds.map((v) => v.trim()).filter(Boolean)
      : [];
    const excludedSet = new Set(excluded);
    for (const id of pinned) {
      if (selfIds.has(id)) {
        throw new Error('A product cannot pin itself in related products.');
      }
      if (excludedSet.has(id)) {
        throw new Error('A product cannot be both pinned and excluded in related products.');
      }
    }
    for (const id of excluded) {
      if (selfIds.has(id)) {
        throw new Error('A product cannot exclude itself in related products.');
      }
    }
  }
});

productSchema.index({ slug: 1 }, { unique: true });
productSchema.index({ sku: 1 }, { unique: true });
// D1: unique legacy-id lookups; partial (sparse equivalent) so products
// without a sourceId are not indexed.
productSchema.index(
  { sourceId: 1 },
  { unique: true, partialFilterExpression: { sourceId: { $type: 'string' } } }
);
productSchema.index({ status: 1, categoryTags: 1, price: 1 });
productSchema.index({ status: 1, shape: 1, price: 1 });
productSchema.index({ status: 1, stock: 1 });
productSchema.index({
  name: 'text',
  brandLine: 'text',
  sku: 'text',
  categoryTags: 'text',
});

export const ProductModel = getOrCreateModel<IProduct>('Product', productSchema);
export { productSchema };
