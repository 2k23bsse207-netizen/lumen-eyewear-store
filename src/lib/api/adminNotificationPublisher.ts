import {
  ADMIN_NOTIFICATION_EVENT,
  sanitizeAdminNotificationHref,
  type AdminNotificationDto,
} from '@/lib/adminNotificationsShared';
import {
  mongoAdminNotificationStore,
  type AdminNotificationStore,
  type CreateAdminNotificationInput,
} from '@/lib/db/adminNotificationStore';
import { publishRealtimeEvent } from '@/lib/realtime/publisher';
import { getSharedSocketIoPublisher } from '@/lib/realtime/socketBridge';
import {
  ADMIN_OPS_CHANNEL,
  NoOpRealtimePublisher,
  scrubRealtimeError,
  type RealtimePublisher,
} from '@/lib/realtime/types';

export interface AdminNotificationEmitterDeps {
  store?: AdminNotificationStore;
  publisher?: RealtimePublisher;
}

export type AdminNotificationEmitter = (
  input: CreateAdminNotificationInput
) => Promise<AdminNotificationDto | null>;

function cleanText(value: string, maxLen: number): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

const ADMIN_SOCKET_INACTIVE_MESSAGE =
  'Socket.IO server is inactive; admin notifications remain persisted in MongoDB.';

/**
 * Resolves the single authoritative transport for admin notifications.
 * Uses the live Socket.IO bridge exclusively (never falling back to Pusher)
 * so notifications cannot be double-delivered across transports during migration.
 */
export function resolveAdminNotificationPublisher(): RealtimePublisher {
  return (
    getSharedSocketIoPublisher() ??
    new NoOpRealtimePublisher(ADMIN_SOCKET_INACTIVE_MESSAGE)
  );
}

/**
 * Persists an admin notification in MongoDB (deduplicated by `dedupeKey`) and
 * broadcasts it over Socket.IO's private admin room when newly created.
 * Guaranteed never to throw so business writes always succeed.
 */
export async function emitAdminNotification(
  input: CreateAdminNotificationInput,
  deps: AdminNotificationEmitterDeps = {}
): Promise<AdminNotificationDto | null> {
  const store = deps.store ?? mongoAdminNotificationStore;
  const publisher = deps.publisher ?? resolveAdminNotificationPublisher();

  try {
    const safeHref = sanitizeAdminNotificationHref(input.href, input.targetTab);
    const persisted = await store.createNotification({
      ...input,
      title: cleanText(input.title, 140),
      description: cleanText(input.description, 280),
      href: safeHref,
    });

    if (!persisted.created || !persisted.notification) {
      return persisted.notification;
    }

    await publishRealtimeEvent(
      ADMIN_OPS_CHANNEL,
      ADMIN_NOTIFICATION_EVENT,
      { notification: persisted.notification },
      publisher
    );

    return persisted.notification;
  } catch (error) {
    console.error(
      `[admin-notifications] failed to emit ${input.type}: ${scrubRealtimeError(error)}`
    );
    return null;
  }
}

export function buildOrderCreatedNotification(params: {
  orderNumber: string;
  customerFirstName: string;
  customerLastName: string;
  itemCount: number;
  total: number;
  createdAt?: Date;
}): CreateAdminNotificationInput {
  const normalizedOrder = params.orderNumber.replace(/^#/, '').trim().toUpperCase();
  const initial = params.customerLastName.trim().charAt(0).toUpperCase();
  const shortName = initial
    ? `${params.customerFirstName.trim()} ${initial}.`
    : params.customerFirstName.trim() || 'Guest';
  const itemLabel = params.itemCount === 1 ? '1 item' : `${params.itemCount} items`;

  return {
    type: 'order_created',
    severity: 'info',
    title: `New order #${normalizedOrder}`,
    description: `${shortName} · ${itemLabel} · $${params.total.toFixed(2)}`,
    targetTab: 'orders',
    relatedId: normalizedOrder,
    href: `/admin/orders`,
    dedupeKey: `order_created:${normalizedOrder}`,
    createdAt: params.createdAt,
  };
}

export function buildCustomerRegisteredNotification(params: {
  userId: string;
  firstName: string;
  lastName: string;
  createdAt?: Date;
}): CreateAdminNotificationInput {
  const initial = params.lastName.trim().charAt(0).toUpperCase();
  const shortName = initial
    ? `${params.firstName.trim()} ${initial}.`
    : params.firstName.trim() || 'A customer';

  return {
    type: 'customer_registered',
    severity: 'info',
    title: 'New customer registered',
    description: `${shortName} created an account`,
    targetTab: 'customers',
    relatedId: params.userId,
    href: '/admin/customers',
    dedupeKey: `customer_registered:${params.userId}`,
    createdAt: params.createdAt,
  };
}

export function buildReviewCreatedNotification(params: {
  reviewId: string;
  productName: string;
  productSlug: string;
  author: string;
  rating: number;
  createdAt?: Date;
}): CreateAdminNotificationInput {
  const safeRating = Math.min(5, Math.max(1, Math.round(params.rating)));
  const productLabel = cleanText(params.productName || params.productSlug, 80);
  const authorLabel = cleanText(params.author || 'Customer', 60);

  return {
    type: 'review_created',
    severity: 'info',
    title: `New ${safeRating}-star review`,
    description: `${authorLabel} reviewed ${productLabel}`,
    targetTab: 'products',
    relatedId: params.reviewId,
    href: '/admin/products',
    dedupeKey: `review_created:${params.reviewId}`,
    createdAt: params.createdAt,
  };
}

export interface LowStockCrossingInput {
  productId: string;
  productName: string;
  sku: string;
  previousStock: number;
  newStock: number;
  threshold: number;
  swatchId?: string;
  swatchName?: string;
  /** Unique suffix identifying the originating action (e.g. order number or movement ID). */
  eventKey: string;
  createdAt?: Date;
}

/**
 * Emits a low-stock alert payload ONLY when stock crosses strictly from above
 * the threshold to at-or-below it. Repeated reductions while already at/below
 * the threshold return `null` to prevent alert spam.
 */
export function buildLowStockCrossingNotification(
  input: LowStockCrossingInput
): CreateAdminNotificationInput | null {
  const { previousStock, newStock, threshold } = input;
  if (
    !Number.isFinite(previousStock) ||
    !Number.isFinite(newStock) ||
    !Number.isFinite(threshold)
  ) {
    return null;
  }

  // Trigger only on downward threshold crossing (> threshold -> <= threshold).
  if (!(previousStock > threshold && newStock <= threshold)) {
    return null;
  }

  const scope = input.swatchId ? `variant:${input.swatchId}` : 'pooled';
  const variantLabel = input.swatchName ? ` (${cleanText(input.swatchName, 40)})` : '';
  const productLabel = cleanText(input.productName, 70);
  const isOut = newStock <= 0;

  return {
    type: 'low_stock',
    severity: isOut ? 'critical' : 'warning',
    title: isOut
      ? `Out of stock: ${productLabel}${variantLabel}`
      : `Low stock: ${productLabel}${variantLabel}`,
    description: isOut
      ? `0 units remaining (threshold ${threshold}) · SKU ${cleanText(input.sku, 40)}`
      : `${newStock} ${newStock === 1 ? 'unit' : 'units'} remaining (threshold ${threshold}) · SKU ${cleanText(input.sku, 40)}`,
    targetTab: 'inventory',
    relatedId: input.productId,
    href: '/admin/inventory',
    dedupeKey: `low_stock:${input.eventKey}:${input.productId}:${scope}`,
    createdAt: input.createdAt,
  };
}
