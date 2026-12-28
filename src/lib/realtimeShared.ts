import {
  fromOrderStatusLabel,
  getAllowedNextOrderStatuses,
  toOrderStatusLabel,
  type CanonicalOrderStatus,
  CANONICAL_ORDER_STATUSES,
} from '@/lib/orderStatus';
import {
  deriveEffectiveInventoryStockState,
  type AdminInventoryListPayload,
} from '@/lib/adminInventoryShared';
import type {
  AdminOrderDetail,
  AdminOrderListPayload,
  AdminOrderStatusCounts,
} from '@/lib/adminOpsShared';
import type { Paginated } from '@/lib/api/pagination';
import type { CompletedOrder, EyewearProduct, OrderStatusLabel } from '@/types/eyewear';

/**
 * Browser-safe real-time channel names, event names, DTOs, runtime validators,
 * and pure TanStack Query cache helpers for Phase 3.
 *
 * Intentionally free of mongoose/node imports so client hooks and server
 * routes share identical contracts without leaking server code into bundles.
 */

export const REALTIME_INVENTORY_CHANNEL = 'inventory-updates' as const;
export const REALTIME_ADMIN_OPS_CHANNEL = 'private-admin-ops' as const;
export const REALTIME_USER_CHANNEL_PREFIX = 'private-user-' as const;
export const REALTIME_ORDER_CHANNEL_PREFIX = 'private-order-' as const;

export const ORDER_STATUS_UPDATED_EVENT = 'order.status_updated' as const;
export const INVENTORY_UPDATED_EVENT = 'inventory.updated' as const;

const OBJECT_ID_HEX_RE = /^[0-9a-fA-F]{24}$/;

export function getRealtimeUserChannel(userId: string): string | null {
  const trimmed = userId.trim();
  if (!OBJECT_ID_HEX_RE.test(trimmed)) return null;
  return `${REALTIME_USER_CHANNEL_PREFIX}${trimmed}`;
}

export function getRealtimeOrderChannel(orderNumber: string): string | null {
  const normalized = orderNumber.replace(/^#/, '').trim().toUpperCase();
  if (!normalized || !/^[A-Z0-9-]{3,40}$/.test(normalized)) return null;
  return `${REALTIME_ORDER_CHANNEL_PREFIX}${normalized}`;
}

export type InventoryUpdateReason =
  | 'order_deduction'
  | 'admin_adjustment'
  | 'order_cancellation'
  | 'product_update';

export const INVENTORY_UPDATE_REASONS: readonly InventoryUpdateReason[] = [
  'order_deduction',
  'admin_adjustment',
  'order_cancellation',
  'product_update',
];

export interface RealtimeOrderStatusHistoryEntry {
  status: CanonicalOrderStatus;
  statusLabel: OrderStatusLabel;
  timestamp: string;
  displayTimestamp: string;
  note?: string;
}

export interface OrderStatusUpdatedEvent {
  eventId: string;
  orderNumber: string;
  status: CanonicalOrderStatus;
  statusLabel: OrderStatusLabel;
  previousStatus?: CanonicalOrderStatus;
  note?: string;
  updatedAt: string;
  statusHistory?: RealtimeOrderStatusHistoryEntry[];
}

export interface RealtimeVariantStockEntry {
  id: string;
  stock: number;
}

export interface InventoryUpdatedEvent {
  eventId: string;
  productId: string;
  slug?: string;
  sku?: string;
  stockTracking: 'pooled' | 'variant';
  swatchId?: string | null;
  swatchName?: string | null;
  availableStock: number;
  totalStock: number;
  inStock: boolean;
  variantStocks?: RealtimeVariantStockEntry[];
  reason: InventoryUpdateReason;
  updatedAt: string;
}

function isCanonicalOrderStatus(value: unknown): value is CanonicalOrderStatus {
  return (
    typeof value === 'string' &&
    (CANONICAL_ORDER_STATUSES as readonly string[]).includes(value)
  );
}

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  return Number.isFinite(Date.parse(value));
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/**
 * Returns true if `incomingIso` is at least as recent as `previousIso`.
 * Strictly older timestamps are rejected so out-of-order deliveries never
 * revert newer order status or inventory values.
 */
export function isRealtimeTimestampCurrent(
  previousIso: string | undefined,
  incomingIso: string
): boolean {
  const incomingMs = Date.parse(incomingIso);
  if (!Number.isFinite(incomingMs)) return false;
  if (!previousIso) return true;
  const previousMs = Date.parse(previousIso);
  if (!Number.isFinite(previousMs)) return true;
  return incomingMs >= previousMs;
}

export function parseOrderStatusUpdatedEvent(
  raw: unknown
): OrderStatusUpdatedEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;

  if (
    typeof data.eventId !== 'string' ||
    !data.eventId.trim() ||
    typeof data.orderNumber !== 'string' ||
    !data.orderNumber.trim() ||
    !isCanonicalOrderStatus(data.status) ||
    !isValidIsoTimestamp(data.updatedAt)
  ) {
    return null;
  }

  const orderNumber = data.orderNumber.replace(/^#/, '').trim().toUpperCase();
  const status = data.status;
  const statusLabel =
    typeof data.statusLabel === 'string' &&
    fromOrderStatusLabel(data.statusLabel) === status
      ? (data.statusLabel as OrderStatusLabel)
      : toOrderStatusLabel(status);

  const history: RealtimeOrderStatusHistoryEntry[] = [];
  if (Array.isArray(data.statusHistory)) {
    for (const entry of data.statusHistory) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      if (!isCanonicalOrderStatus(e.status) || !isValidIsoTimestamp(e.timestamp)) {
        continue;
      }
      history.push({
        status: e.status,
        statusLabel:
          typeof e.statusLabel === 'string' &&
          fromOrderStatusLabel(e.statusLabel) === e.status
            ? (e.statusLabel as OrderStatusLabel)
            : toOrderStatusLabel(e.status),
        timestamp: e.timestamp,
        displayTimestamp:
          typeof e.displayTimestamp === 'string' && e.displayTimestamp.trim()
            ? e.displayTimestamp.trim()
            : e.timestamp,
        ...(typeof e.note === 'string' && e.note.trim() ? { note: e.note.trim() } : {}),
      });
    }
  }

  return {
    eventId: data.eventId.trim(),
    orderNumber,
    status,
    statusLabel,
    ...(isCanonicalOrderStatus(data.previousStatus)
      ? { previousStatus: data.previousStatus }
      : {}),
    ...(typeof data.note === 'string' && data.note.trim()
      ? { note: data.note.trim().slice(0, 400) }
      : {}),
    updatedAt: data.updatedAt,
    ...(history.length > 0 ? { statusHistory: history } : {}),
  };
}

export function parseInventoryUpdatedEvent(
  raw: unknown
): InventoryUpdatedEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;

  if (
    typeof data.eventId !== 'string' ||
    !data.eventId.trim() ||
    typeof data.productId !== 'string' ||
    !data.productId.trim() ||
    (data.stockTracking !== 'pooled' && data.stockTracking !== 'variant') ||
    !isNonNegativeInt(data.availableStock) ||
    !isNonNegativeInt(data.totalStock) ||
    typeof data.inStock !== 'boolean' ||
    typeof data.reason !== 'string' ||
    !(INVENTORY_UPDATE_REASONS as readonly string[]).includes(data.reason) ||
    !isValidIsoTimestamp(data.updatedAt)
  ) {
    return null;
  }

  let variantStocks: RealtimeVariantStockEntry[] | undefined;
  if (Array.isArray(data.variantStocks)) {
    const cleaned: RealtimeVariantStockEntry[] = [];
    for (const item of data.variantStocks) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      if (typeof entry.id === 'string' && entry.id.trim() && isNonNegativeInt(entry.stock)) {
        cleaned.push({ id: entry.id.trim(), stock: entry.stock });
      }
    }
    if (cleaned.length > 0) {
      variantStocks = cleaned;
    }
  }

  const swatchId =
    typeof data.swatchId === 'string' && data.swatchId.trim()
      ? data.swatchId.trim()
      : null;

  return {
    eventId: data.eventId.trim(),
    productId: data.productId.trim(),
    ...(typeof data.slug === 'string' && data.slug.trim() ? { slug: data.slug.trim() } : {}),
    ...(typeof data.sku === 'string' && data.sku.trim() ? { sku: data.sku.trim() } : {}),
    stockTracking: data.stockTracking,
    ...(swatchId !== null ? { swatchId } : {}),
    ...(typeof data.swatchName === 'string' && data.swatchName.trim()
      ? { swatchName: data.swatchName.trim() }
      : {}),
    availableStock: data.availableStock,
    totalStock: data.totalStock,
    inStock: data.availableStock > 0 && data.inStock,
    ...(variantStocks ? { variantStocks } : {}),
    reason: data.reason as InventoryUpdateReason,
    updatedAt: data.updatedAt,
  };
}

/**
 * Pure helper applying a validated `inventory.updated` event to a storefront
 * `EyewearProduct` without mutating or touching unrelated product fields.
 */
export function applyInventoryUpdateToProduct(
  product: EyewearProduct,
  event: InventoryUpdatedEvent
): EyewearProduct {
  const matchesId = product.id === event.productId;
  const matchesSlug = Boolean(event.slug && product.slug === event.slug);
  if (!matchesId && !matchesSlug) return product;

  let nextSwatches = product.swatches;
  if (event.variantStocks && event.variantStocks.length > 0) {
    const byId = new Map(event.variantStocks.map((v) => [v.id, v.stock]));
    nextSwatches = product.swatches.map((sw) => {
      const updated = byId.get(sw.id);
      return typeof updated === 'number' ? { ...sw, stock: updated } : sw;
    });
  } else if (event.stockTracking === 'variant' && event.swatchId) {
    nextSwatches = product.swatches.map((sw) =>
      sw.id === event.swatchId ? { ...sw, stock: event.availableStock } : sw
    );
  }

  return {
    ...product,
    stock: event.totalStock,
    swatches: nextSwatches,
  };
}

export function applyInventoryUpdateToCatalog(
  existing: Paginated<EyewearProduct> | undefined,
  event: InventoryUpdatedEvent
): Paginated<EyewearProduct> | undefined {
  if (!existing) return existing;
  let changed = false;
  const nextItems = existing.items.map((product) => {
    const next = applyInventoryUpdateToProduct(product, event);
    if (next !== product) changed = true;
    return next;
  });
  if (!changed) return existing;
  return {
    ...existing,
    items: nextItems,
  };
}

export function applyInventoryUpdateToAdminInventory(
  existing: AdminInventoryListPayload | undefined,
  event: InventoryUpdatedEvent
): AdminInventoryListPayload | undefined {
  if (!existing) return existing;

  let changed = false;
  let unitDelta = 0;
  let inDelta = 0;
  let lowDelta = 0;
  let outDelta = 0;

  const nextItems = existing.items.map((item) => {
    const matchesId = item.id === event.productId;
    const matchesSlug = Boolean(event.slug && item.slug === event.slug);
    if (!matchesId && !matchesSlug) return item;

    changed = true;
    const prevStock = item.stock;
    const prevState = item.stockState;

    let nextVariantStocks = item.variantStocks;
    if (event.variantStocks && event.variantStocks.length > 0 && item.variantStocks) {
      const byId = new Map(event.variantStocks.map((v) => [v.id, v.stock]));
      nextVariantStocks = item.variantStocks.map((v) => {
        const updated = byId.get(v.id);
        return typeof updated === 'number' ? { ...v, stock: updated } : v;
      });
    } else if (event.stockTracking === 'variant' && event.swatchId && item.variantStocks) {
      nextVariantStocks = item.variantStocks.map((v) =>
        v.id === event.swatchId ? { ...v, stock: event.availableStock } : v
      );
    }

    const nextState = deriveEffectiveInventoryStockState(
      event.totalStock,
      item.lowStockThreshold,
      nextVariantStocks
    );

    unitDelta += event.totalStock - prevStock;
    if (prevState !== nextState) {
      if (prevState === 'in-stock') inDelta -= 1;
      else if (prevState === 'low-stock') lowDelta -= 1;
      else outDelta -= 1;

      if (nextState === 'in-stock') inDelta += 1;
      else if (nextState === 'low-stock') lowDelta += 1;
      else outDelta += 1;
    }

    return {
      ...item,
      stock: event.totalStock,
      stockState: nextState,
      ...(nextVariantStocks ? { variantStocks: nextVariantStocks } : {}),
    };
  });

  if (!changed) return existing;

  return {
    ...existing,
    items: nextItems,
    summary: {
      totalProducts: existing.summary.totalProducts,
      totalUnits: Math.max(0, existing.summary.totalUnits + unitDelta),
      inStock: Math.max(0, existing.summary.inStock + inDelta),
      lowStock: Math.max(0, existing.summary.lowStock + lowDelta),
      outOfStock: Math.max(0, existing.summary.outOfStock + outDelta),
    },
  };
}

/**
 * Pure helper applying `order.status_updated` to a customer/guest `CompletedOrder`.
 */
export function applyOrderStatusUpdateToCompletedOrder(
  order: CompletedOrder,
  event: OrderStatusUpdatedEvent
): CompletedOrder {
  if (order.orderNumber.toUpperCase() !== event.orderNumber) return order;

  const nextHistory = event.statusHistory
    ? event.statusHistory.map((entry) => ({
        status: entry.statusLabel,
        timestamp: entry.displayTimestamp,
        ...(entry.note ? { note: entry.note } : {}),
      }))
    : (() => {
        const existingHistory = order.statusHistory ?? [];
        const alreadyHasEntry = existingHistory.some(
          (entry) =>
            entry.status === event.statusLabel &&
            (entry.note ?? '') === (event.note ?? '')
        );
        if (alreadyHasEntry) return existingHistory;
        return [
          ...existingHistory,
          {
            status: event.statusLabel,
            timestamp: event.updatedAt,
            ...(event.note ? { note: event.note } : {}),
          },
        ];
      })();

  return {
    ...order,
    status: event.statusLabel,
    ...(nextHistory.length > 0 ? { statusHistory: nextHistory } : {}),
  };
}

function adjustAdminStatusCounts(
  counts: AdminOrderStatusCounts,
  previousStatus: CanonicalOrderStatus,
  nextStatus: CanonicalOrderStatus
): AdminOrderStatusCounts {
  if (previousStatus === nextStatus) return counts;
  const next = { ...counts };
  const dec = (status: CanonicalOrderStatus) => {
    if (status === 'Confirmed') next.confirmed = Math.max(0, next.confirmed - 1);
    else if (status === 'Processing Optical Lab') next.processing = Math.max(0, next.processing - 1);
    else if (status === 'Shipped') next.shipped = Math.max(0, next.shipped - 1);
    else if (status === 'Delivered') next.delivered = Math.max(0, next.delivered - 1);
    else if (status === 'Cancelled') next.cancelled = Math.max(0, next.cancelled - 1);
  };
  const inc = (status: CanonicalOrderStatus) => {
    if (status === 'Confirmed') next.confirmed += 1;
    else if (status === 'Processing Optical Lab') next.processing += 1;
    else if (status === 'Shipped') next.shipped += 1;
    else if (status === 'Delivered') next.delivered += 1;
    else if (status === 'Cancelled') next.cancelled += 1;
  };
  dec(previousStatus);
  inc(nextStatus);
  return next;
}

export function applyOrderStatusUpdateToAdminDetail(
  existing: { order: AdminOrderDetail } | undefined,
  event: OrderStatusUpdatedEvent
): { order: AdminOrderDetail } | undefined {
  if (!existing || existing.order.orderNumber.toUpperCase() !== event.orderNumber) {
    return existing;
  }

  const nextHistory = event.statusHistory
    ? event.statusHistory.map((entry) => ({
        status: entry.status,
        timestamp: entry.timestamp,
        ...(entry.note ? { note: entry.note } : {}),
      }))
    : (() => {
        const currentHistory = existing.order.statusHistory ?? [];
        const hasSame = currentHistory.some(
          (h) => h.status === event.status && h.timestamp === event.updatedAt
        );
        if (hasSame) return currentHistory;
        return [
          ...currentHistory,
          {
            status: event.status,
            timestamp: event.updatedAt,
            ...(event.note ? { note: event.note } : {}),
          },
        ];
      })();

  return {
    order: {
      ...existing.order,
      status: event.status,
      statusHistory: nextHistory,
      allowedNextStatuses: [...getAllowedNextOrderStatuses(event.status)],
    },
  };
}

export function applyOrderStatusUpdateToAdminList(
  existing: AdminOrderListPayload | undefined,
  event: OrderStatusUpdatedEvent
): AdminOrderListPayload | undefined {
  if (!existing) return existing;
  let previousStatus: CanonicalOrderStatus | null = null;
  const nextItems = existing.items.map((item) => {
    if (item.orderNumber.toUpperCase() !== event.orderNumber) return item;
    previousStatus = item.status;
    return {
      ...item,
      status: event.status,
      allowedNextStatuses: [...getAllowedNextOrderStatuses(event.status)],
    };
  });
  if (previousStatus === null) return existing;

  return {
    ...existing,
    items: nextItems,
    statusCounts: adjustAdminStatusCounts(
      existing.statusCounts,
      previousStatus,
      event.status
    ),
  };
}

export function overlayLiveProductStock(
  base: EyewearProduct,
  live: EyewearProduct | undefined
): EyewearProduct {
  if (!live || live.id !== base.id) return base;
  const liveBySwatchId = new Map(live.swatches.map((s) => [s.id, s.stock]));
  const nextSwatches = base.swatches.map((sw) => {
    const liveStock = liveBySwatchId.get(sw.id);
    if (typeof liveStock === 'number') {
      return sw.stock === liveStock ? sw : { ...sw, stock: liveStock };
    }
    if (sw.stock !== undefined && !liveBySwatchId.has(sw.id)) {
      return sw;
    }
    return sw;
  });
  const nextStock = typeof live.stock === 'number' ? live.stock : base.stock;
  const swatchChanged = nextSwatches.some((sw, idx) => sw !== base.swatches[idx]);
  if (nextStock === base.stock && !swatchChanged) return base;
  return {
    ...base,
    stock: nextStock,
    swatches: nextSwatches,
  };
}
