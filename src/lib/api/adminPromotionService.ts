import {
  createPromotionSchema,
  dedupeProductIds,
  dedupeTargetVariants,
  generateAutomaticPromoCode,
  normalizePromoCode,
  previewPromotionSchema,
  updatePromotionSchema,
  type PromotionDto,
} from '@/types/promotion';
import {
  buildPromotionPreview,
  detectPromotionConflicts,
} from '@/lib/api/promoPricing';
import { resolveSwatchFramePrice } from '@/lib/productVariants';
import { resolveProductDisplayImage } from '@/lib/productMedia';
import {
  defaultAuthDeps,
  parseJsonBody,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import {
  ADMIN_PRODUCT_MUTATION_RULE,
  ADMIN_READ_RULE,
  adminRateLimiter,
  type RateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import type { AuditActor, AuditLogStore } from '@/lib/api/auditLog';
import { mongoAuditLogStore, mongoFindAuditActor } from '@/lib/db/auditLogStore';
import type { AdminPromotionStore } from '@/lib/db/adminPromotionStore';

export interface AdminPromotionDeps extends AuthDeps {
  store: AdminPromotionStore;
  rateLimiter: RateLimiter;
  auditLogStore: AuditLogStore;
  findActor(userId: string): Promise<AuditActor | null>;
  now?: () => Date;
}

export function createDefaultAdminPromotionDeps(
  store: AdminPromotionStore
): AdminPromotionDeps {
  return {
    ...defaultAuthDeps,
    store,
    rateLimiter: adminRateLimiter,
    auditLogStore: mongoAuditLogStore,
    findActor: mongoFindAuditActor,
    now: () => new Date(),
  };
}

async function safeRecordAudit(
  deps: AdminPromotionDeps,
  userId: string,
  action: 'promotion.create' | 'promotion.update' | 'promotion.status' | 'promotion.archive',
  targetId: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null
): Promise<void> {
  try {
    const actor = await deps.findActor(userId);
    if (!actor) return;
    await deps.auditLogStore.record({
      actor,
      action,
      targetType: 'promotion',
      targetId,
      before,
      after,
      at: deps.now?.() ?? new Date(),
    });
  } catch {
    // Do not roll back an already saved promotion if audit logging fails.
  }
}

function summarizePromotion(p: PromotionDto): Record<string, unknown> {
  return {
    code: p.code,
    promotionType: p.promotionType,
    visibility: p.visibility,
    discountType: p.discountType,
    discountValue: p.discountValue,
    scope: p.scope,
    targetCount:
      p.scope === 'products'
        ? p.targetProductIds.length
        : p.scope === 'variants'
        ? p.targetVariants.length
        : 0,
    isActive: p.isActive,
    isArchived: Boolean(p.isArchived),
    priority: p.priority,
    showInAnnouncementBar: p.showInAnnouncementBar,
    startsAt: p.startsAt,
    endsAt: p.endsAt,
  };
}

function parseBody<T>(schema: { safeParse: (d: unknown) => { success: boolean; data?: T; error?: { issues: Array<{ message: string; path: PropertyKey[] }> } } }, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success || result.data === undefined) {
    const first = result.error?.issues[0];
    throw new ApiError(first?.message || 'Invalid promotion payload.', 400);
  }
  return result.data;
}

export function makeAdminListPromotionsHandler(deps: AdminPromotionDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(`admin:promo:read:${ctx.session!.userId}`, ADMIN_READ_RULE, now);

    const url = new URL(request.url);
    const rawType = url.searchParams.get('type');
    const typeFilter = rawType === 'automatic' || rawType === 'coupon' ? rawType : null;
    const includeArchived = url.searchParams.get('includeArchived') !== 'false';

    const [allPromotions, products] = await Promise.all([
      deps.store.listAll(),
      deps.store.listActiveProducts(),
    ]);

    const promotions = allPromotions.filter((p) => {
      if (typeFilter && p.promotionType !== typeFilter) return false;
      if (!includeArchived && p.isArchived) return false;
      return true;
    });

    return apiOk({
      promotions,
      products: products.map((p) => ({
        id: p.id,
        mongoId: p.mongoId,
        sourceId: p.sourceId,
        slug: p.slug,
        name: p.name,
        price: p.price,
        categoryTags: p.categoryTags,
        swatches: p.swatches.map((s) => ({
          id: s.id,
          name: s.name,
          hex: s.hex,
          price: resolveSwatchFramePrice(p.price, s),
          imageUrl: resolveProductDisplayImage(p, s),
        })),
      })),
    });
  }, deps);
}

export function makeAdminCreatePromotionHandler(deps: AdminPromotionDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `admin:promo:write:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE,
      now
    );

    const raw = await parseJsonBody(request);
    const input = parseBody(createPromotionSchema, raw);

    let code = input.code?.trim() ? normalizePromoCode(input.code) : '';
    if (!code && input.promotionType === 'automatic') {
      code = generateAutomaticPromoCode(input.title || 'OFFER');
    }
    if (input.promotionType === 'coupon' && code.startsWith('AUTO_')) {
      throw new ApiError('Coupon codes cannot start with the reserved AUTO_ prefix.', 400);
    }

    const existing = await deps.store.findByCode(code);
    if (existing) {
      throw new ApiError(`Promotion code "${code}" is already in use.`, 409);
    }

    if (input.visibility === 'private' && input.showInAnnouncementBar) {
      throw new ApiError(
        'Private promotions cannot be displayed in the public announcement bar.',
        400
      );
    }

    const targetProductIds =
      input.scope === 'products' ? dedupeProductIds(input.targetProductIds) : [];
    const targetVariants =
      input.scope === 'variants' ? dedupeTargetVariants(input.targetVariants) : [];

    const existingRecords = await deps.store.listAllRecords();
    const conflicts = detectPromotionConflicts(
      {
        promotionType: input.promotionType,
        scope: input.scope,
        targetProductIds,
        targetVariants,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        isActive: input.isActive,
        priority: input.priority,
      },
      existingRecords
    );

    const created = await deps.store.create({
      code,
      promotionType: input.promotionType,
      visibility: input.visibility,
      title: input.title,
      description: input.description,
      badgeText: input.badgeText,
      announcementText: input.announcementText,
      ctaLabel: input.ctaLabel,
      discountType: input.discountType,
      discountValue: input.discountValue,
      minSubtotal: input.minSubtotal,
      firstOrderOnly: input.firstOrderOnly,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      isActive: input.isActive,
      maxRedemptions: input.maxRedemptions ?? null,
      scope: input.scope,
      targetProductIds,
      targetVariants,
      priority: input.priority,
      showInAnnouncementBar: input.showInAnnouncementBar,
      stackable: false,
    });

    await safeRecordAudit(
      deps,
      ctx.session!.userId,
      'promotion.create',
      created.id,
      null,
      summarizePromotion(created)
    );

    return apiOk({ promotion: created, conflicts }, 201);
  }, deps);
}

export function makeAdminGetPromotionHandler(
  deps: AdminPromotionDeps
): (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response> {
  return withSession<{ params: Promise<{ id: string }> }>(async (ctx, _request, routeContext) => {
    await requireAdmin(ctx, deps);
    const params = routeContext ? await routeContext.params : { id: '' };
    const promo = await deps.store.findById(params.id);
    if (!promo) throw new ApiError('Promotion not found.', 404);
    return apiOk({ promotion: promo });
  }, deps);
}

export function makeAdminUpdatePromotionHandler(
  deps: AdminPromotionDeps
): (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response> {
  return withSession<{ params: Promise<{ id: string }> }>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `admin:promo:write:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE,
      now
    );

    const params = routeContext ? await routeContext.params : { id: '' };
    const before = await deps.store.findById(params.id);
    if (!before) throw new ApiError('Promotion not found.', 404);

    const raw = await parseJsonBody(request);
    const input = parseBody(updatePromotionSchema, raw);

    const nextCode =
      input.code !== undefined && input.code.trim().length > 0
        ? normalizePromoCode(input.code)
        : before.code;
    if (nextCode !== before.code) {
      const collision = await deps.store.findByCode(nextCode);
      if (collision && collision.id !== before.id) {
        throw new ApiError(`Promotion code "${nextCode}" is already in use.`, 409);
      }
    }

    const nextType = input.promotionType ?? before.promotionType;
    if (nextType === 'coupon' && nextCode.startsWith('AUTO_')) {
      throw new ApiError(
        'Provide a customer-facing coupon code (cannot start with AUTO_).',
        400
      );
    }
    const nextMaxRedemptions =
      input.maxRedemptions !== undefined ? input.maxRedemptions : before.maxRedemptions;
    if (typeof nextMaxRedemptions === 'number' && nextMaxRedemptions < before.usageCount) {
      throw new ApiError(
        `Redemption limit (${nextMaxRedemptions}) cannot be less than current usage (${before.usageCount}).`,
        400
      );
    }
    const nextScope = input.scope ?? before.scope;
    const nextProductIds =
      nextScope === 'products'
        ? dedupeProductIds(input.targetProductIds ?? before.targetProductIds)
        : [];
    const nextVariants =
      nextScope === 'variants'
        ? dedupeTargetVariants(input.targetVariants ?? before.targetVariants)
        : [];
    const nextStartsAt = input.startsAt ?? before.startsAt;
    const nextEndsAt = input.endsAt ?? before.endsAt;

    if (Date.parse(nextEndsAt) <= Date.parse(nextStartsAt)) {
      throw new ApiError('End date must be strictly after start date.', 400);
    }
    if (
      (input.discountType ?? before.discountType) === 'percentage' &&
      (input.discountValue ?? before.discountValue) > 100
    ) {
      throw new ApiError('Percentage discount cannot exceed 100%.', 400);
    }
    if (nextScope === 'products' && nextProductIds.length === 0) {
      throw new ApiError('Select at least one product for product-scoped promotion.', 400);
    }
    if (nextScope === 'variants' && nextVariants.length === 0) {
      throw new ApiError('Select at least one variant for variant-scoped promotion.', 400);
    }

    const nextVisibility = input.visibility ?? before.visibility;
    const nextIsArchived =
      input.isArchived !== undefined ? input.isArchived : Boolean(before.isArchived);
    const archiveChanged =
      input.isArchived !== undefined && input.isArchived !== Boolean(before.isArchived);

    if (nextIsArchived && input.isActive === true) {
      throw new ApiError('Unarchive this promotion before activating it.', 400);
    }

    const nextIsActive = nextIsArchived ? false : (input.isActive ?? before.isActive);
    const nextShowInAnnouncementBar = nextIsArchived
      ? false
      : (input.showInAnnouncementBar ?? before.showInAnnouncementBar);

    if (nextVisibility === 'private' && nextShowInAnnouncementBar) {
      throw new ApiError(
        'Private promotions cannot be displayed in the public announcement bar.',
        400
      );
    }

    const nextArchivedAt = nextIsArchived
      ? before.archivedAt
        ? new Date(before.archivedAt)
        : now
      : null;

    const updated = await deps.store.update(before.id, {
      code: nextCode,
      promotionType: nextType,
      visibility: nextVisibility,
      title: input.title ?? before.title,
      description: input.description ?? before.description,
      badgeText: input.badgeText ?? before.badgeText,
      announcementText: input.announcementText ?? before.announcementText,
      ctaLabel: input.ctaLabel ?? before.ctaLabel,
      discountType: input.discountType ?? before.discountType,
      discountValue: input.discountValue ?? before.discountValue,
      minSubtotal: input.minSubtotal ?? before.minSubtotal,
      firstOrderOnly: input.firstOrderOnly ?? before.firstOrderOnly,
      startsAt: new Date(nextStartsAt),
      endsAt: new Date(nextEndsAt),
      isActive: nextIsActive,
      isArchived: nextIsArchived,
      archivedAt: nextArchivedAt,
      maxRedemptions:
        input.maxRedemptions !== undefined ? input.maxRedemptions : before.maxRedemptions,
      scope: nextScope,
      targetProductIds: nextProductIds,
      targetVariants: nextVariants,
      priority: input.priority ?? before.priority,
      showInAnnouncementBar: nextShowInAnnouncementBar,
      stackable: false,
    });

    if (!updated) throw new ApiError('Promotion not found.', 404);

    const existingRecords = await deps.store.listAllRecords();
    const conflicts = detectPromotionConflicts(
      {
        excludeId: updated.id,
        promotionType: updated.promotionType,
        scope: updated.scope,
        targetProductIds: updated.targetProductIds,
        targetVariants: updated.targetVariants,
        startsAt: updated.startsAt,
        endsAt: updated.endsAt,
        isActive: updated.isActive,
        priority: updated.priority,
      },
      existingRecords
    );

    const isStatusOnly =
      Object.keys(input).length === 1 && typeof input.isActive === 'boolean';
    await safeRecordAudit(
      deps,
      ctx.session!.userId,
      archiveChanged
        ? 'promotion.archive'
        : isStatusOnly
        ? 'promotion.status'
        : 'promotion.update',
      updated.id,
      summarizePromotion(before),
      summarizePromotion(updated)
    );

    return apiOk({ promotion: updated, conflicts });
  }, deps);
}

export function makeAdminPreviewPromotionHandler(deps: AdminPromotionDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(`admin:promo:read:${ctx.session!.userId}`, ADMIN_READ_RULE, now);

    const raw = await parseJsonBody(request);
    const input = parseBody(previewPromotionSchema, raw);

    const [products, existingPromos] = await Promise.all([
      deps.store.listActiveProducts(),
      deps.store.listAllRecords(),
    ]);

    const preview = buildPromotionPreview(input, products, existingPromos);
    return apiOk({ preview });
  }, deps);
}
