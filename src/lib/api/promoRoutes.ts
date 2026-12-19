import { apiOk } from '@/lib/api/response';
import {
  defaultAuthDeps,
  defaultSessionDeps,
  parseJsonBody,
  withSession,
  type AuthDeps,
  type SessionContext,
  type SessionDeps,
} from '@/lib/api/guards';
import {
  getClientIp,
  ORDER_PREVIEW_RULE,
  PROMO_VALIDATE_RULE,
  promoRateLimiter,
  type RateLimitRule,
  type RateLimiter,
} from '@/lib/api/rateLimit';
import {
  SESSION_COOKIE_NAME,
  sessionCookieAttributes,
} from '@/lib/api/session';
import { parseBody } from '@/lib/api/validation';
import { FREE_SHIPPING_THRESHOLD, SHIPPING_METHODS } from '@/lib/checkout';
import {
  orderPreviewSchema,
  previewOrderWithStore,
  promoValidateSchema,
  validatePromoWithStore,
  type PromotionPricingStore,
} from '@/lib/api/promoPricing';
import { mongoPromotionStore } from '@/lib/db/promoStore';

export interface PromoDeps extends SessionDeps {
  promoStore: PromotionPricingStore;
  findUser: AuthDeps['findUser'];
  rateLimiter: RateLimiter;
}

export const defaultPromoDeps: PromoDeps = {
  ...defaultSessionDeps,
  promoStore: mongoPromotionStore,
  findUser: defaultAuthDeps.findUser,
  rateLimiter: promoRateLimiter,
};

/**
 * Shared sliding-window guard for the pricing endpoints: they read promo and
 * product documents, so callers are limited per signed-in user (per IP for
 * anonymous visitors) before any store work happens.
 */
function consumePromoRateLimit(
  ctx: SessionContext,
  request: Request,
  deps: PromoDeps,
  rule: RateLimitRule,
  scope: string
): void {
  const now = deps.now?.() ?? new Date();
  const owner = ctx.session ? `user:${ctx.session.userId}` : `ip:${getClientIp(request)}`;
  deps.rateLimiter.consumeAttempt(`${scope}:${owner}`, rule, now);
}

async function resolveActivePromoUserId(
  ctx: SessionContext,
  deps: PromoDeps,
  now: Date
): Promise<{ userId: string | null; clearSessionCookie: boolean }> {
  if (!ctx.session) {
    return { userId: null, clearSessionCookie: false };
  }
  const user = await deps.findUser(ctx.session.userId);
  if (!user || user.status !== 'active') {
    // Disabled accounts must not keep using sessions issued before the change.
    await deps.sessionStore.revokeAllForUser(ctx.session.userId, now);
    return { userId: null, clearSessionCookie: true };
  }
  return { userId: ctx.session.userId, clearSessionCookie: false };
}

export function makeValidatePromoHandler(deps: PromoDeps = defaultPromoDeps) {
  return withSession(async (ctx, request) => {
    consumePromoRateLimit(ctx, request, deps, PROMO_VALIDATE_RULE, 'promo:validate');
    const raw = await parseJsonBody(request);
    const input = parseBody(promoValidateSchema, raw);
    const now = deps.now?.() ?? new Date();
    const { userId, clearSessionCookie } = await resolveActivePromoUserId(ctx, deps, now);
    const result = await validatePromoWithStore(
      input,
      userId,
      deps.promoStore,
      now
    );
    const response = apiOk(result);
    if (clearSessionCookie) {
      response.cookies.set(SESSION_COOKIE_NAME, '', {
        ...sessionCookieAttributes(0),
        maxAge: 0,
      });
    }
    return response;
  }, deps);
}

export function makeOrderPreviewHandler(deps: PromoDeps = defaultPromoDeps) {
  return withSession(async (ctx, request) => {
    consumePromoRateLimit(ctx, request, deps, ORDER_PREVIEW_RULE, 'order:preview');
    const raw = await parseJsonBody(request);
    const input = parseBody(orderPreviewSchema, raw);
    const now = deps.now?.() ?? new Date();
    const { userId, clearSessionCookie } = await resolveActivePromoUserId(ctx, deps, now);
    const preview = await previewOrderWithStore(
      input,
      userId,
      deps.promoStore,
      now
    );
    const response = apiOk(preview);
    if (clearSessionCookie) {
      response.cookies.set(SESSION_COOKIE_NAME, '', {
        ...sessionCookieAttributes(0),
        maxAge: 0,
      });
    }
    return response;
  }, deps);
}

export function makeShippingMethodsHandler() {
  return async () =>
    apiOk({
      freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
      methods: SHIPPING_METHODS,
    });
}
