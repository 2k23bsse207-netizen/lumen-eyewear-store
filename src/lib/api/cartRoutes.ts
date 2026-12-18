import {
  addCartItemSchema,
  assertNoForeignScopeHints,
  checkoutDraftSchema,
  mergeGuestCartSchema,
  resolveOwnerFromSessionContext,
  setCartPromoSchema,
  updateCartQtySchema,
} from '@/lib/api/cartService';
import {
  attachGuestScopeCookie,
  defaultAccountDeps,
  parseJsonBody,
  requireActiveUser,
  withSession,
  type AccountDeps,
  type SessionContext,
} from '@/lib/api/guards';
import { CART_MUTATION_RULE, cartRateLimiter, getClientIp } from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import { parseBody } from '@/lib/api/validation';
import { mongoCartStore, type CartStore } from '@/lib/db/cartStore';
import type { CartOwner } from '@/lib/cartShared';

export interface CartDeps extends AccountDeps {
  cartStore: CartStore;
}

export const defaultCartDeps: CartDeps = {
  ...defaultAccountDeps,
  rateLimiter: cartRateLimiter,
  cartStore: mongoCartStore,
};

export interface RouteContextWithLineId {
  params: Promise<{ lineId: string }>;
}

async function resolveVerifiedCartOwner(
  ctx: SessionContext,
  request: Request,
  deps: CartDeps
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

function consumeCartRateLimit(
  owner: CartOwner,
  request: Request,
  deps: CartDeps
): void {
  const now = deps.now?.() ?? new Date();
  const scopeKey =
    owner.type === 'user'
      ? `cart:user:${owner.userId}`
      : `cart:guest:${owner.guestSessionId}:${getClientIp(request)}`;
  deps.rateLimiter.consumeAttempt(scopeKey, CART_MUTATION_RULE, now);
}

async function resolveLineIdParam(routeContext?: RouteContextWithLineId): Promise<string> {
  if (!routeContext?.params) {
    throw new ApiError('Cart item identifier is required.', 400);
  }
  const resolved = await routeContext.params;
  const lineId = resolved?.lineId?.trim();
  if (!lineId) {
    throw new ApiError('Cart item identifier is required.', 400);
  }
  return lineId;
}

export function makeGetCartHandler(deps: CartDeps) {
  return withSession(async (ctx, request) => {
    const owner = await resolveVerifiedCartOwner(ctx, request, deps);
    const cart = await deps.cartStore.getCart(owner);
    const response = apiOk(cart);
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeClearCartHandler(deps: CartDeps) {
  return withSession(async (ctx, request) => {
    const owner = await resolveVerifiedCartOwner(ctx, request, deps);
    consumeCartRateLimit(owner, request, deps);
    const cart = await deps.cartStore.clearCart(owner);
    const response = apiOk(cart);
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeAddCartItemHandler(deps: CartDeps) {
  return withSession(async (ctx, request) => {
    const owner = await resolveVerifiedCartOwner(ctx, request, deps);
    consumeCartRateLimit(owner, request, deps);

    const rawBody = await parseJsonBody(request);
    const input = parseBody(addCartItemSchema, rawBody);

    const cart = await deps.cartStore.addItem(owner, input);
    const response = apiOk(cart, 201);
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeUpdateCartItemHandler(
  deps: CartDeps = defaultCartDeps
): (request: Request, context: RouteContextWithLineId) => Promise<Response> {
  return withSession<RouteContextWithLineId>(async (ctx, request, routeContext) => {
    const owner = await resolveVerifiedCartOwner(ctx, request, deps);
    consumeCartRateLimit(owner, request, deps);
    const lineId = await resolveLineIdParam(routeContext);

    const rawBody = await parseJsonBody(request);
    const input = parseBody(updateCartQtySchema, rawBody);

    const cart = await deps.cartStore.updateItemQty(owner, lineId, input);
    const response = apiOk(cart);
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeRemoveCartItemHandler(
  deps: CartDeps = defaultCartDeps
): (request: Request, context: RouteContextWithLineId) => Promise<Response> {
  return withSession<RouteContextWithLineId>(async (ctx, request, routeContext) => {
    const owner = await resolveVerifiedCartOwner(ctx, request, deps);
    consumeCartRateLimit(owner, request, deps);
    const lineId = await resolveLineIdParam(routeContext);

    const cart = await deps.cartStore.removeItem(owner, lineId);
    const response = apiOk(cart);
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeSetCartPromoHandler(deps: CartDeps) {
  return withSession(async (ctx, request) => {
    const owner = await resolveVerifiedCartOwner(ctx, request, deps);
    consumeCartRateLimit(owner, request, deps);

    const rawBody = await parseJsonBody(request);
    const input = parseBody(setCartPromoSchema, rawBody);

    const cart = await deps.cartStore.setPromoCode(owner, input.promoCode);
    const response = apiOk(cart);
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeImportGuestCartHandler(deps: CartDeps) {
  return withSession(async (ctx, request) => {
    const owner = await resolveVerifiedCartOwner(ctx, request, deps);
    consumeCartRateLimit(owner, request, deps);

    const rawBody = await parseJsonBody(request);
    const input = parseBody(mergeGuestCartSchema, rawBody);

    const cart = await deps.cartStore.importGuestCartItems(owner, input);
    const response = apiOk(cart);
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeGetCheckoutDraftHandler(deps: CartDeps) {
  return withSession(async (ctx, request) => {
    const owner = await resolveVerifiedCartOwner(ctx, request, deps);
    const draft = await deps.cartStore.getCheckoutDraft(owner);
    const response = apiOk({ draft });
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeSaveCheckoutDraftHandler(deps: CartDeps) {
  return withSession(async (ctx, request) => {
    const owner = await resolveVerifiedCartOwner(ctx, request, deps);
    consumeCartRateLimit(owner, request, deps);

    const rawBody = await parseJsonBody(request);
    const input = parseBody(checkoutDraftSchema, rawBody);

    const draft = await deps.cartStore.saveCheckoutDraft(owner, input);
    const response = apiOk({ draft });
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}
