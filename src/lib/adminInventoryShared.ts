import type { Paginated } from '@/lib/api/pagination';
import type { FrameShape, FrameSwatch, LensTintType } from '@/types/eyewear';
import type { StockMovementType } from '@/models/StockMovement';

export const DEFAULT_LOW_STOCK_THRESHOLD = 10;

export type InventoryStockFilter = 'all' | 'in-stock' | 'low-stock' | 'out-of-stock';
export type InventoryAdjustMode = 'add' | 'remove' | 'set';
export type InventorySort = 'stock-asc' | 'stock-desc' | 'name-asc' | 'sku-asc';

export interface AdminInventoryVariantStock {
  id: string;
  name: string;
  hex: string;
  secondaryHex?: string;
  stock: number;
}

export interface AdminInventoryItem {
  id: string;
  name: string;
  slug: string;
  sku: string;
  brandLine: string;
  shape: FrameShape;
  lensType?: LensTintType;
  status: 'draft' | 'active' | 'inactive' | 'archived';
  stock: number;
  lowStockThreshold: number;
  stockState: 'in-stock' | 'low-stock' | 'out-of-stock';
  swatchCount: number;
  /** `variant` when every colour carries its own stock quantity. */
  stockTracking: 'pooled' | 'variant';
  variantStocks?: AdminInventoryVariantStock[];
  primarySwatch?: FrameSwatch;
  imageUrl?: string;
}

export interface AdminInventorySummary {
  totalProducts: number;
  totalUnits: number;
  inStock: number;
  lowStock: number;
  outOfStock: number;
}

export interface AdminInventoryListPayload extends Paginated<AdminInventoryItem> {
  summary: AdminInventorySummary;
}

export interface AdminInventoryAdjustInput {
  mode: InventoryAdjustMode;
  quantity: number;
  swatchId?: string;
  reason: string;
  note?: string;
}

export interface AdminInventoryThresholdInput {
  lowStockThreshold: number;
}

export interface StockMovementDto {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  swatchId?: string;
  swatchName?: string;
  type: StockMovementType;
  delta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  note?: string;
  orderNumber?: string;
  actorName?: string;
  actorEmail?: string;
  createdAt: string;
}

export interface AdminInventoryQueryParams {
  q?: string;
  status?: InventoryStockFilter;
  sort?: InventorySort;
  page?: number;
  limit?: number;
}

export interface AdminStockMovementsQueryParams {
  productId?: string;
  page?: number;
  limit?: number;
}

export function deriveInventoryStockState(
  stock: number,
  threshold: number = DEFAULT_LOW_STOCK_THRESHOLD
): 'in-stock' | 'low-stock' | 'out-of-stock' {
  if (stock <= 0) return 'out-of-stock';
  if (stock <= threshold) return 'low-stock';
  return 'in-stock';
}

export function deriveEffectiveInventoryStockState(
  stock: number,
  threshold: number = DEFAULT_LOW_STOCK_THRESHOLD,
  variantStocks?: ReadonlyArray<{ stock: number }>
): 'in-stock' | 'low-stock' | 'out-of-stock' {
  if (stock <= 0) return 'out-of-stock';
  if (variantStocks && variantStocks.length > 0) {
    if (variantStocks.some((v) => v.stock <= 0)) return 'out-of-stock';
    if (stock <= threshold || variantStocks.some((v) => v.stock <= threshold)) {
      return 'low-stock';
    }
    return 'in-stock';
  }
  return deriveInventoryStockState(stock, threshold);
}
