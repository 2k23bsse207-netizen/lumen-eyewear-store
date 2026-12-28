import type {
  EyewearProduct,
  FrameShape,
  FrameSpecifications,
  FrameSwatch,
  LensTintType,
  ProductCustomizationSettings,
  ProductImageAsset,
  ProductRelatedProductsConfig,
} from '@/types/eyewear';
import type { Paginated } from '@/lib/api/pagination';

export type AdminProductStatus = 'draft' | 'active' | 'inactive' | 'archived';
export type AdminProductStatusFilter =
  | 'all'
  | 'active'
  | 'draft'
  | 'inactive'
  | 'archived'
  | 'low-stock';
export type AdminProductSort =
  | 'name-asc'
  | 'price-asc'
  | 'price-desc'
  | 'stock-asc'
  | 'updated-desc'
  | 'created-desc';

export const ADMIN_LOW_STOCK_THRESHOLD = 10;

export interface AdminProductQueryParams {
  q?: string;
  category?: string;
  status?: AdminProductStatusFilter;
  sort?: AdminProductSort;
  page?: number;
  limit?: number;
}

export interface AdminProductSummaryCounts {
  total: number;
  active: number;
  draft?: number;
  inactive: number;
  archived?: number;
  lowStock: number;
}

export interface AdminProductListPayload extends Paginated<EyewearProduct> {
  summary: AdminProductSummaryCounts;
}

export interface AdminProductPayload {
  product: EyewearProduct;
}

export interface AdminProductDeletePayload {
  deleted: boolean;
  id: string;
}

export interface AdminProductSwatchInput {
  id: string;
  name: string;
  hex: string;
  secondaryHex?: string;
  pattern?: FrameSwatch['pattern'];
  sku?: string;
  priceDelta?: number | null;
  stock?: number;
  isActive?: boolean;
  isDefault?: boolean;
  lowStockThreshold?: number;
  weightGrams?: number;
  images?: ProductImageAsset[];
  coverImageId?: string;
  coverImageUrl?: string;
}

export interface AdminProductWriteInput {
  name?: string;
  slug?: string;
  sku?: string;
  brandLine?: string;
  description?: string;
  price?: number;
  originalPrice?: number | null;
  stock?: number;
  status: AdminProductStatus;
  categoryTags?: string[];
  shape?: FrameShape;
  lensType?: LensTintType;
  badge?: string | null;
  deliveryNote?: string;
  imageUrl?: string | null;
  coverImageId?: string | null;
  galleryImages?: ProductImageAsset[];
  features?: string[];
  specifications?: { [K in keyof FrameSpecifications]?: FrameSpecifications[K] | null };
  swatches?: AdminProductSwatchInput[];
  customizationSettings?: ProductCustomizationSettings | null;
  relatedProductsConfig?: ProductRelatedProductsConfig | null;
}

export type AdminProductUpdateInput = Partial<AdminProductWriteInput>;

export type AdminProductRestockInput =
  | { delta: number; stock?: never }
  | { stock: number; delta?: never };
