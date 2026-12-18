import {
  assertNoForeignScopeHints,
  mergeFavoritesSchema,
} from '@/lib/api/cartService';
import {
  attachGuestScopeCookie,
  defaultAccountDeps,
  parseJsonBody,
  requireActiveUser,
  withSession,
  type AccountDeps,
} from '@/lib/api/guards';
import { CART_MUTATION_RULE, cartRateLimiter } from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import { parseBody } from '@/lib/api/validation';
import { mongoWishlistStore, type WishlistStore } from '@/lib/db/wishlistStore';

export interface WishlistDeps extends AccountDeps {
  wishlistStore: WishlistStore;
}

export const defaultWishlistDeps: WishlistDeps = {
  ...defaultAccountDeps,
  rateLimiter: cartRateLimiter,
  wishlistStore: mongoWishlistStore,
};

export interface RouteContextWithProductId {
  params: Promise<{ productId: string }>;
}

export function makeGetFavoritesHandler(deps: WishlistDeps) {
  return withSession(async (ctx, request) => {
    const account = await requireActiveUser(ctx, deps);
    assertNoForeignScopeHints(request, { type: 'user', userId: account.user.id });

    const favorites = await deps.wishlistStore.listFavorites(account.user.id);
    const response = apiOk({ favorites });
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeToggleFavoriteHandler(
  deps: WishlistDeps = defaultWishlistDeps
): (request: Request, context: RouteContextWithProductId) => Promise<Response> {
  return withSession<RouteContextWithProductId>(async (ctx, request, routeContext) => {
    const account = await requireActiveUser(ctx, deps);
    assertNoForeignScopeHints(request, { type: 'user', userId: account.user.id });

    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `wishlist:user:${account.user.id}`,
      CART_MUTATION_RULE,
      now
    );

    const resolved = routeContext?.params ? await routeContext.params : null;
    const productId = resolved?.productId?.trim();
    if (!productId || productId.length > 120) {
      throw new ApiError('Product identifier is required.', 400);
    }

    const result = await deps.wishlistStore.toggleFavorite(account.user.id, productId);
    const response = apiOk(result);
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeMergeFavoritesHandler(deps: WishlistDeps) {
  return withSession(async (ctx, request) => {
    const account = await requireActiveUser(ctx, deps);
    assertNoForeignScopeHints(request, { type: 'user', userId: account.user.id });

    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `wishlist:user:${account.user.id}`,
      CART_MUTATION_RULE,
      now
    );

    const rawBody = await parseJsonBody(request);
    const input = parseBody(mergeFavoritesSchema, rawBody);

    const favorites = await deps.wishlistStore.mergeFavorites(
      account.user.id,
      input.productIds
    );
    const response = apiOk({ favorites });
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}
