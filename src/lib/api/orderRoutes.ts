import { assertNoForeignScopeHints, resolveOwnerFromSessionContext } from '@/lib/api/cartService';
import {
  attachGuestScopeCookie,
  defaultAccountDeps,
  parseJsonBody,
  requireActiveUser,
  withSession,
  type AccountDeps,
  type SessionContext,
} from '@/lib/api/guards';
import {
  parseOrderNumberParam,
  placeOrderSchema,
  resolveIdempotencyKey,
} from '@/lib/api/orderService';
import {
  getClientIp,
  ORDER_CREATE_RULE,
  ORDER_LOOKUP_RULE,
  orderRateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import { parseBody } from '@/lib/api/validation';
import { mongoOrderStore, type OrderStore } from '@/lib/db/orderStore';
import { invalidatePublicCatalogCache } from '@/lib/api/catalogCache';
import {
  buildOrderCreatedNotification,
  emitAdminNotification,
  type AdminNotificationEmitter,
} from '@/lib/api/adminNotificationPublisher';
import type { CartOwner } from '@/lib/cartShared';

export interface OrderDeps extends AccountDeps {
  orderStore: OrderStore;
  invalidateCatalogCache?: () => void;
  notifyAdmin?: AdminNotificationEmitter;
}

export const defaultOrderDeps: OrderDeps = {
  ...defaultAccountDeps,
  rateLimiter: orderRateLimiter,
  orderStore: mongoOrderStore,
  invalidateCatalogCache: invalidatePublicCatalogCache,
  notifyAdmin: emitAdminNotification,
};

export interface RouteContextWithOrderNumber {
  params: Promise<{ orderNumber: string }>;
}

async function resolveVerifiedOrderOwner(
  ctx: SessionContext,
  request: Request,
  deps: OrderDeps
): Promise<CartOwner> {
  if (ctx.session) {
    const account = await requireActiveUser(ctx, deps);
    const owner: CartOwner = { type: 'user', userId: account.user.id };
    assertNoForeignScopeHints(request, owner);
    return owner;
  }
  const owner = resolveOwnerFromSessionContext(ctx);
  assertNoForeignScopeHints(request, owner);
  return owner;
}

function consumeOrderRateLimit(
  owner: CartOwner,
  request: Request,
  deps: OrderDeps
): void {
  const now = deps.now?.() ?? new Date();
  const scopeKey =
    owner.type === 'user'
      ? `order:user:${owner.userId}`
      : `order:guest:${owner.guestSessionId}:${getClientIp(request)}`;
  deps.rateLimiter.consumeAttempt(scopeKey, ORDER_CREATE_RULE, now);
}

async function resolveOrderNumberParam(
  routeContext?: RouteContextWithOrderNumber
): Promise<string> {
  if (!routeContext?.params) {
    throw new ApiError('Order number is required.', 400);
  }
  const resolved = await routeContext.params;
  const raw = resolved?.orderNumber?.trim();
  if (!raw) {
    throw new ApiError('Order number is required.', 400);
  }
  return parseOrderNumberParam(raw);
}

/** Caps per-owner order lookups so order numbers cannot be enumerated. */
function consumeOrderLookupRateLimit(
  ctx: SessionContext,
  request: Request,
  deps: OrderDeps
): void {
  const now = deps.now?.() ?? new Date();
  // Anonymous callers key on IP only: guest scope ids are minted per request
  // when the cookie is absent, so they would let callers rotate past the limit.
  const owner = ctx.session ? `user:${ctx.session.userId}` : 'anon';
  deps.rateLimiter.consumeAttempt(
    `order:lookup:${owner}:${getClientIp(request)}`,
    ORDER_LOOKUP_RULE,
    now
  );
}

export function makePlaceOrderHandler(deps: OrderDeps = defaultOrderDeps) {
  return withSession(async (ctx, request) => {
    const owner = await resolveVerifiedOrderOwner(ctx, request, deps);
    consumeOrderRateLimit(owner, request, deps);

    const rawBody = await parseJsonBody(request);
    const input = parseBody(placeOrderSchema, rawBody);
    const idempotencyKey = resolveIdempotencyKey(
      request.headers.get('idempotency-key'),
      input.idempotencyKey
    );

    const result = await deps.orderStore.createOrderFromCart(owner, input, {
      idempotencyKey,
      now: deps.now?.(),
    });
    if (!result.idempotentReplay) {
      deps.invalidateCatalogCache?.();
      if (deps.notifyAdmin) {
        try {
          await deps.notifyAdmin(
            buildOrderCreatedNotification({
              orderNumber: result.order.orderNumber,
              customerFirstName: input.contact.firstName,
              customerLastName: input.contact.lastName,
              itemCount: result.order.items.reduce((sum, item) => sum + item.quantity, 0),
              total: result.order.pricing.total,
              createdAt: deps.now?.(),
            })
          );
        } catch {
          // Notification failures must never break order placement.
        }
      }
    }

    const response = apiOk(result, result.idempotentReplay ? 200 : 201);
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeListOrdersHandler(deps: OrderDeps = defaultOrderDeps) {
  return withSession(async (ctx, request) => {
    const account = await requireActiveUser(ctx, deps);
    assertNoForeignScopeHints(request, {
      type: 'user',
      userId: account.user.id,
    });
    const orders = await deps.orderStore.listUserOrders(account.user.id);
    return apiOk({ orders });
  }, deps);
}

export function makeGetOrderDetailHandler(
  deps: OrderDeps = defaultOrderDeps
): (request: Request, context: RouteContextWithOrderNumber) => Promise<Response> {
  return withSession<RouteContextWithOrderNumber>(
    async (ctx, request, routeContext) => {
      consumeOrderLookupRateLimit(ctx, request, deps);
      const owner = await resolveVerifiedOrderOwner(ctx, request, deps);
      const orderNumber = await resolveOrderNumberParam(routeContext);
      const order = await deps.orderStore.findOwnedOrder(owner, orderNumber);
      const response = apiOk({ order });
      attachGuestScopeCookie(response, ctx);
      return response;
    },
    deps
  );
}

export function makeGetLastOrderHandler(deps: OrderDeps = defaultOrderDeps) {
  return withSession(async (ctx, request) => {
    consumeOrderLookupRateLimit(ctx, request, deps);
    const owner = await resolveVerifiedOrderOwner(ctx, request, deps);
    const order = await deps.orderStore.findLastOrder(owner);
    const response = apiOk({ order });
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}
