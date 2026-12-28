import type { Paginated } from '@/lib/api/pagination';

export const ADMIN_NOTIFICATION_TYPE_ENUM = [
  'order_created',
  'customer_registered',
  'review_created',
  'low_stock',
] as const;

export type AdminNotificationType = (typeof ADMIN_NOTIFICATION_TYPE_ENUM)[number];

export const ADMIN_NOTIFICATION_SEVERITY_ENUM = [
  'info',
  'warning',
  'critical',
] as const;

export type AdminNotificationSeverity = (typeof ADMIN_NOTIFICATION_SEVERITY_ENUM)[number];

export const ADMIN_NOTIFICATION_TARGET_TAB_ENUM = [
  'dashboard',
  'analytics',
  'products',
  'customization',
  'discounts',
  'coupons',
  'promotions',
  'campaigns',
  'inventory',
  'orders',
  'customers',
] as const;

export type AdminNotificationTargetTab =
  (typeof ADMIN_NOTIFICATION_TARGET_TAB_ENUM)[number];

export const ADMIN_NOTIFICATION_EVENT = 'admin.notification.created' as const;
export const ADMIN_NOTIFICATION_CHANNEL = 'private-admin-ops' as const;
export const ADMIN_NOTIFICATION_DEFAULT_LIMIT = 20;
export const ADMIN_NOTIFICATION_MAX_LIMIT = 50;

export interface AdminNotificationDto {
  id: string;
  type: AdminNotificationType;
  severity: AdminNotificationSeverity;
  title: string;
  description: string;
  targetTab: AdminNotificationTargetTab;
  relatedId: string;
  href: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface AdminNotificationsListPayload
  extends Paginated<AdminNotificationDto> {
  unreadCount: number;
}

export interface AdminNotificationReadPayload {
  notification: AdminNotificationDto;
  unreadCount: number;
}

export interface AdminNotificationsReadAllPayload {
  modifiedCount: number;
  unreadCount: number;
}

export interface AdminNotificationRealtimePayload {
  notification: AdminNotificationDto;
}

export interface AdminNotificationsQueryParams {
  page?: number;
  limit?: number;
}

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

export function targetTabToAdminHref(tab: AdminNotificationTargetTab): string {
  if (tab === 'analytics') return '/admin/analytics';
  if (tab === 'products') return '/admin/products';
  if (tab === 'customization') return '/admin/customization';
  if (tab === 'discounts') return '/admin/discounts';
  if (tab === 'coupons' || tab === 'promotions') return '/admin/coupons';
  if (tab === 'campaigns') return '/admin/campaigns';
  if (tab === 'inventory') return '/admin/inventory';
  if (tab === 'orders') return '/admin/orders';
  if (tab === 'customers') return '/admin/customers';
  return '/admin';
}

/**
 * Ensures notification destination URLs stay strictly within `/admin` relative
 * routes so untrusted values can never cause open redirects or `javascript:` URLs.
 */
export function sanitizeAdminNotificationHref(
  rawHref: string | null | undefined,
  fallbackTab: AdminNotificationTargetTab
): string {
  const fallback = targetTabToAdminHref(fallbackTab);
  if (typeof rawHref !== 'string') return fallback;

  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.length > 240) return fallback;
  if (CONTROL_CHARS_RE.test(trimmed)) return fallback;
  if (trimmed.includes('\\')) return fallback;
  if (trimmed.startsWith('//')) return fallback;

  if (trimmed === '/admin' || trimmed.startsWith('/admin/') || trimmed.startsWith('/admin?')) {
    return trimmed;
  }

  return fallback;
}

/**
 * Pure runtime guard for incoming Pusher notification payloads so malformed
 * messages are safely ignored on the client.
 */
export function parseIncomingAdminNotificationPayload(
  raw: unknown
): AdminNotificationDto | null {
  if (!raw || typeof raw !== 'object') return null;
  const envelope = raw as { notification?: unknown };
  const candidate = envelope.notification;
  if (!candidate || typeof candidate !== 'object') return null;

  const n = candidate as Record<string, unknown>;
  if (
    typeof n.id !== 'string' ||
    !n.id.trim() ||
    typeof n.type !== 'string' ||
    !(ADMIN_NOTIFICATION_TYPE_ENUM as readonly string[]).includes(n.type) ||
    typeof n.severity !== 'string' ||
    !(ADMIN_NOTIFICATION_SEVERITY_ENUM as readonly string[]).includes(n.severity) ||
    typeof n.title !== 'string' ||
    !n.title.trim() ||
    typeof n.description !== 'string' ||
    typeof n.targetTab !== 'string' ||
    !(ADMIN_NOTIFICATION_TARGET_TAB_ENUM as readonly string[]).includes(n.targetTab) ||
    typeof n.relatedId !== 'string' ||
    typeof n.isRead !== 'boolean' ||
    typeof n.createdAt !== 'string'
  ) {
    return null;
  }

  const targetTab = n.targetTab as AdminNotificationTargetTab;
  return {
    id: n.id,
    type: n.type as AdminNotificationType,
    severity: n.severity as AdminNotificationSeverity,
    title: n.title,
    description: n.description,
    targetTab,
    relatedId: n.relatedId,
    href: sanitizeAdminNotificationHref(
      typeof n.href === 'string' ? n.href : undefined,
      targetTab
    ),
    isRead: n.isRead,
    readAt: typeof n.readAt === 'string' ? n.readAt : null,
    createdAt: n.createdAt,
  };
}
