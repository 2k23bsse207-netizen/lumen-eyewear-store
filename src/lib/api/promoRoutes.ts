import { apiOk } from '@/lib/api/response';
import {
  defaultSessionDeps,
  parseJsonBody,
  withSession,
  type SessionDeps,
} from '@/lib/api/guards';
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
}

export const defaultPromoDeps: PromoDeps = {
  ...defaultSessionDeps,
  promoStore: mongoPromotionStore,
};

export function makeValidatePromoHandler(deps: PromoDeps = defaultPromoDeps) {
  return withSession(async (ctx, request) => {
    const raw = await parseJsonBody(request);
    const input = parseBody(promoValidateSchema, raw);
    const now = deps.now?.() ?? new Date();
    const result = await validatePromoWithStore(
      input,
      ctx.session?.userId ?? null,
      deps.promoStore,
      now
    );
    return apiOk(result);
  }, deps);
}

export function makeOrderPreviewHandler(deps: PromoDeps = defaultPromoDeps) {
  return withSession(async (ctx, request) => {
    const raw = await parseJsonBody(request);
    const input = parseBody(orderPreviewSchema, raw);
    const now = deps.now?.() ?? new Date();
    const preview = await previewOrderWithStore(
      input,
      ctx.session?.userId ?? null,
      deps.promoStore,
      now
    );
    return apiOk(preview);
  }, deps);
}

export function makeShippingMethodsHandler() {
  return async () =>
    apiOk({
      freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
      methods: SHIPPING_METHODS,
    });
}
