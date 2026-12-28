import { formatOrderDate } from '@/lib/api/dto/format';
import { getRealtimePublisher } from '@/lib/realtime/publisher';
import { getSharedSocketIoPublisher } from '@/lib/realtime/socketBridge';
import {
  ADMIN_OPS_CHANNEL,
  getOrderChannelName,
  getUserChannelName,
  INVENTORY_UPDATES_CHANNEL,
  isValidObjectIdHex,
  NoOpRealtimePublisher,
  type RealtimePublisher,
} from '@/lib/realtime/types';
import { toOrderStatusLabel, type CanonicalOrderStatus } from '@/lib/orderStatus';
import {
  INVENTORY_UPDATED_EVENT,
  ORDER_STATUS_UPDATED_EVENT,
  type InventoryUpdatedEvent,
  type InventoryUpdateReason,
  type OrderStatusUpdatedEvent,
  type RealtimeVariantStockEntry,
} from '@/lib/realtimeShared';

export interface PublishOrderStatusInput {
  orderNumber: string;
  userId?: string | null;
  status: CanonicalOrderStatus;
  previousStatus?: CanonicalOrderStatus;
  note?: string;
  updatedAt?: Date | string;
  statusHistory?: Array<{
    status: CanonicalOrderStatus;
    timestamp: Date | string;
    note?: string;
  }>;
}

export interface PublishInventoryInput {
  productId: string;
  slug?: string;
  sku?: string;
  stockTracking: 'pooled' | 'variant';
  swatchId?: string | null;
  swatchName?: string | null;
  availableStock: number;
  totalStock: number;
  variantStocks?: RealtimeVariantStockEntry[];
  reason: InventoryUpdateReason;
  updatedAt?: Date | string;
  eventKey?: string;
}

export type OrderStatusEventPublisher = (
  input: PublishOrderStatusInput
) => Promise<void>;

export type InventoryEventPublisher = (
  input: PublishInventoryInput
) => Promise<void>;

function toIsoString(value: Date | string | undefined): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? new Date().toISOString() : value.toISOString();
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return new Date().toISOString();
}

const ORDER_SOCKET_INACTIVE_MESSAGE =
  'Socket.IO server is inactive; order updates remain persisted in MongoDB.';

/**
 * Resolves the single authoritative transport for order status updates.
 * Uses the live Socket.IO bridge exclusively (never falling back to Pusher)
 * so order events cannot be double-delivered across transports during migration.
 */
export function resolveOrderRealtimePublisher(): RealtimePublisher {
  return (
    getSharedSocketIoPublisher() ??
    new NoOpRealtimePublisher(ORDER_SOCKET_INACTIVE_MESSAGE)
  );
}

/**
 * Publishes `order.status_updated` over Socket.IO to the authorized private
 * order room (for guest tracking and order detail pages), the authenticated
 * customer's private user room (when owned by a registered user), and the
 * admin ops room. Strictly best-effort: never throws or disrupts order transitions.
 */
export async function publishOrderStatusUpdated(
  input: PublishOrderStatusInput,
  publisher: RealtimePublisher = resolveOrderRealtimePublisher()
): Promise<void> {
  if (!publisher.isConfigured) return;

  const normalizedOrderNumber = input.orderNumber
    .replace(/^#/, '')
    .trim()
    .toUpperCase();
  if (!normalizedOrderNumber) return;

  const updatedAtIso = toIsoString(input.updatedAt);
  const statusHistory = input.statusHistory?.map((entry) => {
    const iso = toIsoString(entry.timestamp);
    return {
      status: entry.status,
      statusLabel: toOrderStatusLabel(entry.status),
      timestamp: iso,
      displayTimestamp: formatOrderDate(new Date(iso)),
      ...(entry.note ? { note: entry.note } : {}),
    };
  });

  const payload: OrderStatusUpdatedEvent = {
    eventId: `order-status:${normalizedOrderNumber}:${input.status}:${updatedAtIso}`,
    orderNumber: normalizedOrderNumber,
    status: input.status,
    statusLabel: toOrderStatusLabel(input.status),
    ...(input.previousStatus ? { previousStatus: input.previousStatus } : {}),
    ...(input.note?.trim() ? { note: input.note.trim().slice(0, 400) } : {}),
    updatedAt: updatedAtIso,
    ...(statusHistory && statusHistory.length > 0 ? { statusHistory } : {}),
  };

  const channels: string[] = [
    getOrderChannelName(normalizedOrderNumber),
    ADMIN_OPS_CHANNEL,
  ];

  if (input.userId && isValidObjectIdHex(input.userId)) {
    channels.push(getUserChannelName(input.userId));
  }

  await Promise.allSettled(
    channels.map(async (channel) => {
      try {
        await publisher.publish(channel, ORDER_STATUS_UPDATED_EVENT, payload);
      } catch {
        // Real-time delivery failures must never disrupt order status updates.
      }
    })
  );
}

/**
 * Publishes `inventory.updated` to the public storefront inventory channel
 * (containing zero customer or order PII) and the admin operations channel.
 * Strictly best-effort: never throws or disrupts checkout/stock operations.
 */
export async function publishInventoryUpdated(
  input: PublishInventoryInput,
  publisher: RealtimePublisher = getRealtimePublisher()
): Promise<void> {
  if (!publisher.isConfigured) return;

  const productId = input.productId.trim();
  if (!productId) return;

  const updatedAtIso = toIsoString(input.updatedAt);
  const availableStock = Math.max(0, Math.floor(input.availableStock));
  const totalStock = Math.max(0, Math.floor(input.totalStock));
  const swatchId = input.swatchId?.trim() || null;

  const payload: InventoryUpdatedEvent = {
    eventId:
      input.eventKey ??
      `inv:${productId}:${swatchId ?? 'pooled'}:${totalStock}:${availableStock}:${updatedAtIso}`,
    productId,
    ...(input.slug?.trim() ? { slug: input.slug.trim() } : {}),
    ...(input.sku?.trim() ? { sku: input.sku.trim() } : {}),
    stockTracking: input.stockTracking,
    ...(swatchId !== null ? { swatchId } : {}),
    ...(input.swatchName?.trim() ? { swatchName: input.swatchName.trim() } : {}),
    availableStock,
    totalStock,
    inStock: availableStock > 0,
    ...(input.variantStocks && input.variantStocks.length > 0
      ? {
          variantStocks: input.variantStocks.map((v) => ({
            id: v.id,
            stock: Math.max(0, Math.floor(v.stock)),
          })),
        }
      : {}),
    reason: input.reason,
    updatedAt: updatedAtIso,
  };

  const channels = [INVENTORY_UPDATES_CHANNEL, ADMIN_OPS_CHANNEL];
  await Promise.allSettled(
    channels.map(async (channel) => {
      try {
        await publisher.publish(channel, INVENTORY_UPDATED_EVENT, payload);
      } catch {
        // Real-time delivery failures must never disrupt inventory operations.
      }
    })
  );
}
