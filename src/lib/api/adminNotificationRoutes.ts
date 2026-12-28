import { z } from 'zod';
import {
  ADMIN_NOTIFICATION_DEFAULT_LIMIT,
  ADMIN_NOTIFICATION_MAX_LIMIT,
  type AdminNotificationsListPayload,
} from '@/lib/adminNotificationsShared';
import {
  defaultAuthDeps,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import { paginated, paginationSchema, resolvePagination } from '@/lib/api/pagination';
import {
  ADMIN_NOTIFICATION_MUTATION_RULE,
  ADMIN_READ_RULE,
  adminRateLimiter,
  type RateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';
import {
  mongoAdminNotificationStore,
  type AdminNotificationStore,
} from '@/lib/db/adminNotificationStore';

const OBJECT_ID_HEX_REGEX = /^[0-9a-fA-F]{24}$/;

export const adminNotificationsQuerySchema = paginationSchema.extend({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ADMIN_NOTIFICATION_MAX_LIMIT)
    .default(ADMIN_NOTIFICATION_DEFAULT_LIMIT),
});

export interface AdminNotificationDeps extends AuthDeps {
  notificationStore: AdminNotificationStore;
  rateLimiter: RateLimiter;
}

export const defaultAdminNotificationDeps: AdminNotificationDeps = {
  ...defaultAuthDeps,
  notificationStore: mongoAdminNotificationStore,
  rateLimiter: adminRateLimiter,
};

type IdRouteContext = { params: Promise<{ id: string }> };

function parseNotificationIdParam(rawId: string | undefined): string {
  const trimmed = rawId?.trim() ?? '';
  if (!OBJECT_ID_HEX_REGEX.test(trimmed)) {
    throw new ApiError('Invalid notification identifier.', 400);
  }
  return trimmed;
}

/** `GET /api/admin/notifications` — recent admin notifications and unread count. */
export function makeAdminListNotificationsHandler(
  deps: AdminNotificationDeps = defaultAdminNotificationDeps
) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `admin-notif-read:${ctx.session!.userId}`,
      ADMIN_READ_RULE,
      now
    );

    const query = parseQuery(adminNotificationsQuerySchema, request);
    const pagination = resolvePagination({ page: query.page, limit: query.limit });
    const result = await deps.notificationStore.listNotifications({
      skip: pagination.skip,
      limit: pagination.limit,
    });

    const payload: AdminNotificationsListPayload = {
      ...paginated(result.items, result.total, pagination),
      unreadCount: result.unreadCount,
    };
    return apiOk(payload);
  }, deps);
}

/** `PATCH /api/admin/notifications/[id]/read` — mark one notification as read. */
export function makeAdminMarkNotificationReadHandler(
  deps: AdminNotificationDeps = defaultAdminNotificationDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, _request, routeContext) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `admin-notif-write:${ctx.session!.userId}`,
      ADMIN_NOTIFICATION_MUTATION_RULE,
      now
    );

    const resolved = await routeContext?.params;
    const id = parseNotificationIdParam(resolved?.id);
    const result = await deps.notificationStore.markAsRead(id, now);
    if (!result) {
      throw new ApiError('Notification not found.', 404);
    }

    return apiOk(result);
  }, deps);
}

/** `POST /api/admin/notifications/read-all` — mark all unread notifications as read. */
export function makeAdminMarkAllNotificationsReadHandler(
  deps: AdminNotificationDeps = defaultAdminNotificationDeps
) {
  return withSession(async (ctx) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `admin-notif-write:${ctx.session!.userId}`,
      ADMIN_NOTIFICATION_MUTATION_RULE,
      now
    );

    const result = await deps.notificationStore.markAllAsRead(now);
    return apiOk(result);
  }, deps);
}
