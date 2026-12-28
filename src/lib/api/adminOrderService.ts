import {
  defaultAuthDeps,
  parseJsonBody,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import {
  adminOrderQuerySchema,
  adminOrderStatusUpdateSchema,
  resolveDateBound,
} from '@/lib/api/adminOpsSchema';
import { parseAdminBody } from '@/lib/api/adminProductSchema';
import {
  summarizeOrderForAudit,
  type AuditActor,
  type AuditLogStore,
} from '@/lib/api/auditLog';
import { parseOrderNumberParam } from '@/lib/api/orderService';
import { invalidatePublicCatalogCache } from '@/lib/api/catalogCache';
import {
  publishOrderStatusUpdated,
  type OrderStatusEventPublisher,
} from '@/lib/api/realtimeEvents';
import { paginated, resolvePagination } from '@/lib/api/pagination';
import {
  ADMIN_ORDER_MUTATION_RULE,
  ADMIN_READ_RULE,
  adminRateLimiter,
  type RateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';
import {
  getAllowedNextOrderStatuses,
  isValidOrderStatusTransition,
  type CanonicalOrderStatus,
} from '@/lib/orderStatus';
import type {
  AdminOrderDetail,
  AdminOrderDetailPayload,
  AdminOrderListPayload,
  AdminOrderStatusCounts,
  AdminOrderSummary,
} from '@/lib/adminOpsShared';

export interface AdminOrderListInput {
  q?: string;
  status: 'all' | CanonicalOrderStatus;
  from?: Date;
  to?: Date;
  page: number;
  limit: number;
  skip: number;
}

export interface AdminOrderStatusTransitionResult {
  order: AdminOrderDetail;
  previousStatus: CanonicalOrderStatus;
}

export interface AdminOrderStore {
  listOrders(input: AdminOrderListInput): Promise<{
    items: AdminOrderSummary[];
    total: number;
    statusCounts: AdminOrderStatusCounts;
  }>;
  findByOrderNumber(orderNumber: string): Promise<AdminOrderDetail | null>;
  transitionStatus(input: {
    orderNumber: string;
    expectedCurrentStatus: CanonicalOrderStatus;
    nextStatus: CanonicalOrderStatus;
    note?: string;
    now: Date;
    actor?: AuditActor;
  }): Promise<AdminOrderDetail | null>;
}

export interface AdminOrderDeps extends AuthDeps {
  orderStore: AdminOrderStore;
  auditLogStore: AuditLogStore;
  findActor: (userId: string) => Promise<AuditActor | null>;
  rateLimiter: RateLimiter;
  now?: () => Date;
  invalidateCatalogCache?: () => void;
  publishOrderStatus?: OrderStatusEventPublisher;
}

type OrderNumberRouteContext = { params: Promise<{ orderNumber: string }> };

async function resolveActorSafe(
  deps: Pick<AdminOrderDeps, 'findActor'>,
  userId: string
): Promise<AuditActor> {
  const found = await deps.findActor(userId);
  if (found) return found;
  return { id: userId, email: 'unknown@admin.local', name: 'Administrator' };
}

async function resolveOrderNumber(context?: OrderNumberRouteContext): Promise<string> {
  const params = await context?.params;
  return parseOrderNumberParam(params?.orderNumber ?? '');
}

/** `GET /api/admin/orders` — paginated, searchable, filterable admin order list. */
export function makeAdminListOrdersHandler(deps: AdminOrderDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(`admin-read:${ctx.session!.userId}`, ADMIN_READ_RULE);

    const query = parseQuery(adminOrderQuerySchema, request);
    const pagination = resolvePagination({ page: query.page, limit: query.limit });
    const result = await deps.orderStore.listOrders({
      q: query.q,
      status: query.status,
      from: resolveDateBound(query.from, 'start'),
      to: resolveDateBound(query.to, 'end'),
      ...pagination,
    });

    const payload: AdminOrderListPayload = {
      ...paginated(result.items, result.total, pagination),
      statusCounts: result.statusCounts,
    };
    return apiOk(payload);
  }, deps);
}

/** `GET /api/admin/orders/[orderNumber]` — full order detail (excluding payment transactionRef). */
export function makeAdminGetOrderHandler(
  deps: AdminOrderDeps
): (request: Request, context: OrderNumberRouteContext) => Promise<Response> {
  return withSession<OrderNumberRouteContext>(async (ctx, _request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(`admin-read:${ctx.session!.userId}`, ADMIN_READ_RULE);

    const orderNumber = await resolveOrderNumber(routeContext);
    const order = await deps.orderStore.findByOrderNumber(orderNumber);
    if (!order) {
      throw new ApiError('Order not found.', 404);
    }
    return apiOk<AdminOrderDetailPayload>({ order });
  }, deps);
}

/** `PATCH /api/admin/orders/[orderNumber]/status` — atomic validated order status transition + audit log. */
export function makeAdminUpdateOrderStatusHandler(
  deps: AdminOrderDeps
): (request: Request, context: OrderNumberRouteContext) => Promise<Response> {
  return withSession<OrderNumberRouteContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(
      `admin-order:${ctx.session!.userId}`,
      ADMIN_ORDER_MUTATION_RULE
    );

    const orderNumber = await resolveOrderNumber(routeContext);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminOrderStatusUpdateSchema, body);

    const current = await deps.orderStore.findByOrderNumber(orderNumber);
    if (!current) {
      throw new ApiError('Order not found.', 404);
    }

    if (current.status === parsed.status) {
      throw new ApiError(`Order is already marked as "${current.status}".`, 400);
    }

    if (!isValidOrderStatusTransition(current.status, parsed.status)) {
      const allowed = getAllowedNextOrderStatuses(current.status);
      const hint =
        allowed.length > 0
          ? `Allowed next statuses: ${allowed.join(', ')}.`
          : 'This order is in a terminal status and cannot be changed.';
      throw new ApiError(
        `Cannot transition order from "${current.status}" to "${parsed.status}". ${hint}`,
        400
      );
    }

    const now = deps.now ? deps.now() : new Date();
    const actor = await resolveActorSafe(deps, ctx.session!.userId);
    const updated = await deps.orderStore.transitionStatus({
      orderNumber,
      expectedCurrentStatus: current.status,
      nextStatus: parsed.status,
      note: parsed.note,
      now,
      actor,
    });

    if (!updated) {
      throw new ApiError(
        'Order status changed concurrently. Refresh the order and try again.',
        409
      );
    }

    if (parsed.status === 'Cancelled') {
      deps.invalidateCatalogCache?.();
    }

    await deps.auditLogStore.record({
      actor,
      action: 'order.status',
      targetType: 'order',
      targetId: updated.orderNumber,
      before: summarizeOrderForAudit({
        orderNumber: current.orderNumber,
        status: current.status,
        paymentStatus: current.paymentStatus,
        total: current.pricing.total,
      }),
      after: summarizeOrderForAudit({
        orderNumber: updated.orderNumber,
        status: updated.status,
        paymentStatus: updated.paymentStatus,
        total: updated.pricing.total,
        note: parsed.note,
      }),
      metadata: parsed.note ? { note: parsed.note } : null,
      at: now,
    });

    if (deps.publishOrderStatus) {
      try {
        await deps.publishOrderStatus({
          orderNumber: updated.orderNumber,
          userId: updated.userId,
          status: updated.status,
          previousStatus: current.status,
          note: parsed.note,
          updatedAt: now,
          statusHistory: updated.statusHistory,
        });
      } catch {
        // Real-time failures must never disrupt order status updates.
      }
    }

    return apiOk<AdminOrderDetailPayload>({ order: updated });
  }, deps);
}

export function createDefaultAdminOrderDeps(
  orderStore: AdminOrderStore,
  auditLogStore: AuditLogStore,
  findActor: (userId: string) => Promise<AuditActor | null>
): AdminOrderDeps {
  return {
    ...defaultAuthDeps,
    orderStore,
    auditLogStore,
    findActor,
    rateLimiter: adminRateLimiter,
    invalidateCatalogCache: invalidatePublicCatalogCache,
    publishOrderStatus: publishOrderStatusUpdated,
  };
}
