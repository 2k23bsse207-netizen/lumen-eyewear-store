import {
  CAMPAIGN_PLACEMENTS,
  createCampaignSchema,
  reorderCampaignsSchema,
  updateCampaignSchema,
  type CampaignDto,
  type CampaignPlacement,
} from '@/types/campaign';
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
import {
  buildMediaAssetId,
  getMediaStorageProvider,
  isAllowedProductImageMime,
  MAX_PRODUCT_IMAGE_BYTES,
  sanitizeUploadFilename,
  validateImageMagicBytes,
  type MediaStorageProvider,
} from '@/lib/media/storage';
import type { AuditActor, AuditLogStore } from '@/lib/api/auditLog';
import { mongoAuditLogStore, mongoFindAuditActor } from '@/lib/db/auditLogStore';
import type { AdminCampaignStore } from '@/lib/db/adminCampaignStore';
import { buildDefaultCampaignPayloads } from '@/lib/db/seedCampaigns';
import { getCollectionBySlug } from '@/lib/data';
import { invalidatePublicCatalogCache } from '@/lib/api/catalogCache';

export interface AdminCampaignDeps extends AuthDeps {
  store: AdminCampaignStore;
  rateLimiter: RateLimiter;
  auditLogStore: AuditLogStore;
  mediaStorage: MediaStorageProvider;
  findActor(userId: string): Promise<AuditActor | null>;
  now?: () => Date;
}

export function createDefaultAdminCampaignDeps(
  store: AdminCampaignStore
): AdminCampaignDeps {
  return {
    ...defaultAuthDeps,
    store,
    rateLimiter: adminRateLimiter,
    auditLogStore: mongoAuditLogStore,
    mediaStorage: getMediaStorageProvider(),
    findActor: mongoFindAuditActor,
    now: () => new Date(),
  };
}

async function safeRecordAudit(
  deps: AdminCampaignDeps,
  userId: string,
  action:
    | 'campaign.create'
    | 'campaign.update'
    | 'campaign.status'
    | 'campaign.archive'
    | 'campaign.reorder'
    | 'campaign.media.upload',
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
      targetType: 'campaign',
      targetId,
      before,
      after,
      at: deps.now?.() ?? new Date(),
    });
  } catch {
    // Do not undo persisted campaign mutations when audit logging fails.
  }
}

function summarizeCampaign(c: CampaignDto): Record<string, unknown> {
  return {
    slug: c.slug,
    placement: c.placement,
    title: c.title,
    linkType: c.linkType,
    promotionId: c.promotionId,
    collectionSlug: c.collectionSlug,
    displayMode: c.displayMode,
    productSelectionMethod: c.productSelectionMethod,
    productCollectionSlug: c.productCollectionSlug,
    automaticRule: c.automaticRule,
    automaticSort: c.automaticSort,
    maxProducts: c.maxProducts,
    featuredProductIds: c.featuredProductIds,
    isActive: c.isActive,
    isArchived: Boolean(c.isArchived),
    displayOrder: c.displayOrder,
    hasTabletImage: Boolean(c.media.tablet?.url),
    hasMobileImage: Boolean(c.media.mobile?.url),
  };
}

function dedupeOrderedIds(ids: ReadonlyArray<string>): string[] {
  return Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
}

async function validateCampaignProductConfig(
  deps: AdminCampaignDeps,
  config: {
    displayMode: string;
    linkType?: string;
    productSelectionMethod: string;
    productCollectionSlug: string;
    featuredProductIds: string[];
  },
  isExistingIdsAllowed?: Set<string>
): Promise<void> {
  if (
    (config.displayMode === 'banner_and_products' || config.linkType === 'campaign') &&
    config.productSelectionMethod === 'collection'
  ) {
    const slug = config.productCollectionSlug.trim().toLowerCase();
    if (!slug) {
      throw new ApiError(
        'Select a collection when product selection method is Collection.',
        400
      );
    }
    if (!getCollectionBySlug(slug)) {
      throw new ApiError(`Collection "${slug}" does not exist.`, 400);
    }
  }

  if (config.featuredProductIds.length > 0 && deps.store.validateProductIds) {
    const checkIds = isExistingIdsAllowed
      ? config.featuredProductIds.filter((id) => !isExistingIdsAllowed.has(id))
      : config.featuredProductIds;
    if (checkIds.length > 0) {
      const validation = await deps.store.validateProductIds(checkIds);
      if (validation.missingIds.length > 0) {
        throw new ApiError(
          `Selected product(s) not found: ${validation.missingIds.slice(0, 5).join(', ')}.`,
          400
        );
      }
      if (validation.inactiveIds.length > 0) {
        throw new ApiError(
          `Inactive products cannot be newly assigned to a campaign: ${validation.inactiveIds
            .slice(0, 5)
            .join(', ')}.`,
          400
        );
      }
    }
  }
}

function parseBody<T>(
  schema: {
    safeParse: (d: unknown) => {
      success: boolean;
      data?: T;
      error?: { issues: Array<{ message: string }> };
    };
  },
  raw: unknown
): T {
  const result = schema.safeParse(raw);
  if (!result.success || result.data === undefined) {
    throw new ApiError(result.error?.issues[0]?.message || 'Invalid campaign payload.', 400);
  }
  return result.data;
}

export function makeAdminListCampaignsHandler(deps: AdminCampaignDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(`admin:campaign:read:${ctx.session!.userId}`, ADMIN_READ_RULE, now);

    const url = new URL(request.url);
    const rawPlacement = url.searchParams.get('placement');
    const placement =
      rawPlacement && (CAMPAIGN_PLACEMENTS as readonly string[]).includes(rawPlacement)
        ? (rawPlacement as CampaignPlacement)
        : undefined;

    const allCampaigns = await deps.store.listAll();
    const campaigns = placement
      ? allCampaigns.filter((c) => c.placement === placement)
      : allCampaigns;

    const existingSlugs = new Set(allCampaigns.map((c) => c.slug));
    const defaultSlugs = buildDefaultCampaignPayloads().map((d) => d.slug);
    const missingDefaultCount = defaultSlugs.filter((s) => !existingSlugs.has(s)).length;
    const managedPlacements = Array.from(new Set(allCampaigns.map((c) => c.placement)));

    return apiOk({
      campaigns,
      managedPlacements,
      missingDefaultCount,
      mediaUploadConfigured: deps.mediaStorage.isConfigured,
    });
  }, deps);
}

export function makeAdminCreateCampaignHandler(deps: AdminCampaignDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `admin:campaign:write:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE,
      now
    );

    const raw = await parseJsonBody(request);
    const input = parseBody(createCampaignSchema, raw);

    const existing = await deps.store.findBySlug(input.slug);
    if (existing) {
      throw new ApiError(`Campaign slug "${input.slug}" already exists.`, 409);
    }

    if (input.promotionId) {
      const exists = await deps.store.promotionExists(input.promotionId);
      if (!exists) throw new ApiError('Linked promotion was not found.', 400);
    }

    const dedupedProductIds = dedupeOrderedIds(input.featuredProductIds);
    await validateCampaignProductConfig(deps, {
      displayMode: input.displayMode,
      linkType: input.linkType,
      productSelectionMethod: input.productSelectionMethod,
      productCollectionSlug: input.productCollectionSlug,
      featuredProductIds: dedupedProductIds,
    });

    const created = await deps.store.create({
      slug: input.slug,
      placement: input.placement,
      title: input.title,
      subtitle: input.subtitle,
      eyebrow: input.eyebrow,
      description: input.description,
      badgeText: input.badgeText,
      ctaLabel: input.ctaLabel,
      ctaHref: input.ctaHref,
      themeVariant: input.themeVariant,
      linkType: input.linkType,
      promotionId: input.promotionId ?? null,
      collectionSlug: input.collectionSlug,
      featuredProductIds: dedupedProductIds,
      displayMode: input.displayMode,
      productSelectionMethod: input.productSelectionMethod,
      productCollectionSlug: input.productCollectionSlug,
      automaticRule: input.automaticRule,
      automaticSort: input.automaticSort,
      maxProducts: input.maxProducts,
      media: {
        desktop: input.media.desktop,
        tablet: input.media.tablet ?? null,
        mobile: input.media.mobile ?? null,
      },
      displayOrder: input.displayOrder,
      isActive: input.isActive,
      showOnStorefront: input.showOnStorefront,
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
    });

    invalidatePublicCatalogCache();

    await safeRecordAudit(
      deps,
      ctx.session!.userId,
      'campaign.create',
      created.id,
      null,
      summarizeCampaign(created)
    );

    return apiOk({ campaign: created }, 201);
  }, deps);
}

export function makeAdminGetCampaignHandler(
  deps: AdminCampaignDeps
): (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response> {
  return withSession<{ params: Promise<{ id: string }> }>(async (ctx, _request, routeContext) => {
    await requireAdmin(ctx, deps);
    const params = routeContext ? await routeContext.params : { id: '' };
    const campaign = await deps.store.findById(params.id);
    if (!campaign) throw new ApiError('Campaign not found.', 404);
    return apiOk({ campaign });
  }, deps);
}

export function makeAdminUpdateCampaignHandler(
  deps: AdminCampaignDeps
): (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response> {
  return withSession<{ params: Promise<{ id: string }> }>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `admin:campaign:write:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE,
      now
    );

    const params = routeContext ? await routeContext.params : { id: '' };
    const before = await deps.store.findById(params.id);
    if (!before) throw new ApiError('Campaign not found.', 404);

    const raw = await parseJsonBody(request);
    const input = parseBody(updateCampaignSchema, raw);

    if (input.promotionId) {
      const exists = await deps.store.promotionExists(input.promotionId);
      if (!exists) throw new ApiError('Linked promotion was not found.', 400);
    }

    const nextStartsAt =
      input.startsAt !== undefined ? input.startsAt : before.startsAt;
    const nextEndsAt = input.endsAt !== undefined ? input.endsAt : before.endsAt;
    if (
      nextStartsAt &&
      nextEndsAt &&
      Date.parse(nextEndsAt) <= Date.parse(nextStartsAt)
    ) {
      throw new ApiError('End date must be strictly after start date.', 400);
    }

    const nextLinkType = input.linkType ?? before.linkType;
    const nextPromotionId =
      input.promotionId !== undefined ? input.promotionId : before.promotionId;
    const nextCollectionSlug = input.collectionSlug ?? before.collectionSlug;
    const nextCtaHref = input.ctaHref ?? before.ctaHref;

    if (nextLinkType === 'collection' && !nextCollectionSlug.trim()) {
      throw new ApiError('Select a collection slug when link type is Collection.', 400);
    }
    if (nextLinkType === 'promotion' && !nextPromotionId) {
      throw new ApiError('Select a promotion when link type is Promotion.', 400);
    }
    if (nextLinkType === 'custom_url' && !nextCtaHref.trim()) {
      throw new ApiError('Provide a destination URL when link type is Custom URL.', 400);
    }

    const nextIsArchived =
      input.isArchived !== undefined ? input.isArchived : Boolean(before.isArchived);
    const archiveChanged =
      input.isArchived !== undefined && input.isArchived !== Boolean(before.isArchived);

    if (nextIsArchived && input.isActive === true) {
      throw new ApiError('Unarchive this campaign before activating it.', 400);
    }

    const nextIsActive = nextIsArchived ? false : (input.isActive ?? before.isActive);
    const nextShowOnStorefront = nextIsArchived
      ? false
      : (input.showOnStorefront ?? before.showOnStorefront);
    const nextArchivedAt = nextIsArchived
      ? before.archivedAt
        ? new Date(before.archivedAt)
        : now
      : null;

    const nextDisplayMode = input.displayMode ?? before.displayMode ?? 'banner_only';
    const nextSelectionMethod =
      input.productSelectionMethod ?? before.productSelectionMethod ?? 'manual';
    const nextProductCollectionSlug =
      input.productCollectionSlug ?? before.productCollectionSlug ?? '';
    const nextAutomaticRule =
      input.automaticRule ?? before.automaticRule ?? 'new_arrivals';
    const nextAutomaticSort =
      input.automaticSort ?? before.automaticSort ?? 'default';
    const nextMaxProducts = input.maxProducts ?? before.maxProducts ?? 8;
    const nextFeaturedProductIds = dedupeOrderedIds(
      input.featuredProductIds ?? before.featuredProductIds
    );

    // Allow keeping already-saved IDs (e.g. if a previously selected product was later
    // deactivated), while blocking newly added nonexistent or inactive products.
    await validateCampaignProductConfig(
      deps,
      {
        displayMode: nextDisplayMode,
        linkType: nextLinkType,
        productSelectionMethod: nextSelectionMethod,
        productCollectionSlug: nextProductCollectionSlug,
        featuredProductIds: nextFeaturedProductIds,
      },
      new Set(before.featuredProductIds)
    );

    const updated = await deps.store.update(before.id, {
      placement: input.placement ?? before.placement,
      title: input.title ?? before.title,
      subtitle: input.subtitle ?? before.subtitle,
      eyebrow: input.eyebrow ?? before.eyebrow,
      description: input.description ?? before.description,
      badgeText: input.badgeText ?? before.badgeText,
      ctaLabel: input.ctaLabel ?? before.ctaLabel,
      ctaHref: input.ctaHref ?? before.ctaHref,
      themeVariant: input.themeVariant ?? before.themeVariant,
      linkType: input.linkType ?? before.linkType,
      promotionId:
        input.promotionId !== undefined ? input.promotionId : before.promotionId,
      collectionSlug: input.collectionSlug ?? before.collectionSlug,
      featuredProductIds: nextFeaturedProductIds,
      displayMode: nextDisplayMode,
      productSelectionMethod: nextSelectionMethod,
      productCollectionSlug: nextProductCollectionSlug,
      automaticRule: nextAutomaticRule,
      automaticSort: nextAutomaticSort,
      maxProducts: nextMaxProducts,
      media: input.media
        ? {
            desktop: input.media.desktop,
            tablet: input.media.tablet ?? null,
            mobile: input.media.mobile ?? null,
          }
        : before.media,
      displayOrder: input.displayOrder ?? before.displayOrder,
      isActive: nextIsActive,
      isArchived: nextIsArchived,
      archivedAt: nextArchivedAt,
      showOnStorefront: nextShowOnStorefront,
      startsAt: nextStartsAt ? new Date(nextStartsAt) : null,
      endsAt: nextEndsAt ? new Date(nextEndsAt) : null,
    });

    if (!updated) throw new ApiError('Campaign not found.', 404);

    invalidatePublicCatalogCache();

    const isStatusOnly =
      Object.keys(input).length === 1 && typeof input.isActive === 'boolean';
    await safeRecordAudit(
      deps,
      ctx.session!.userId,
      archiveChanged
        ? 'campaign.archive'
        : isStatusOnly
        ? 'campaign.status'
        : 'campaign.update',
      updated.id,
      summarizeCampaign(before),
      summarizeCampaign(updated)
    );

    return apiOk({ campaign: updated });
  }, deps);
}

export function makeAdminReorderCampaignsHandler(deps: AdminCampaignDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `admin:campaign:write:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE,
      now
    );

    const raw = await parseJsonBody(request);
    const input = parseBody(reorderCampaignsSchema, raw);

    const campaigns = await deps.store.reorder(input.placement, input.orderedIds);
    invalidatePublicCatalogCache();
    await safeRecordAudit(
      deps,
      ctx.session!.userId,
      'campaign.reorder',
      input.placement,
      null,
      { orderedIds: input.orderedIds }
    );
    return apiOk({ campaigns });
  }, deps);
}

export function makeAdminSyncDefaultCampaignsHandler(deps: AdminCampaignDeps) {
  return withSession(async (ctx) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `admin:campaign:write:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE,
      now
    );

    if (!deps.store.syncDefaults) {
      throw new ApiError('Campaign default sync is not configured.', 501);
    }

    const result = await deps.store.syncDefaults();
    invalidatePublicCatalogCache();
    const campaigns = await deps.store.listAll();
    const existingSlugs = new Set(campaigns.map((c) => c.slug));
    const defaultSlugs = buildDefaultCampaignPayloads().map((d) => d.slug);
    const missingDefaultCount = defaultSlugs.filter((s) => !existingSlugs.has(s)).length;

    await safeRecordAudit(
      deps,
      ctx.session!.userId,
      'campaign.create',
      'sync-defaults',
      null,
      {
        action: 'sync_defaults',
        inserted: result.inserted,
        skipped: result.skipped,
      }
    );

    return apiOk({
      inserted: result.inserted,
      skipped: result.skipped,
      missingDefaultCount,
      campaigns,
    });
  }, deps);
}

export function makeAdminUploadCampaignMediaHandler(deps: AdminCampaignDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    const now = deps.now?.() ?? new Date();
    deps.rateLimiter.consumeAttempt(
      `admin:campaign:media:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE,
      now
    );

    if (!deps.mediaStorage.isConfigured) {
      await deps.mediaStorage.upload({
        buffer: Buffer.alloc(0),
        filename: 'unconfigured',
        contentType: 'image/png',
        folder: 'unconfigured',
      });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      throw new ApiError('Attach an image file under the "file" field.', 400);
    }
    const deviceRaw = String(formData.get('device') ?? 'desktop').toLowerCase();
    const device =
      deviceRaw === 'tablet' || deviceRaw === 'mobile' ? deviceRaw : 'desktop';

    if (!isAllowedProductImageMime(file.type)) {
      throw new ApiError('Only JPEG, PNG, WebP, or AVIF images are allowed.', 400);
    }
    if (file.size <= 0 || file.size > MAX_PRODUCT_IMAGE_BYTES) {
      throw new ApiError('Image size must be between 1 byte and 8 MB.', 400);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!validateImageMagicBytes(buffer, file.type)) {
      throw new ApiError('Uploaded file contents do not match the declared image type.', 400);
    }

    const safeName = `${buildMediaAssetId()}-${sanitizeUploadFilename(file.name)}`;
    const uploaded = await deps.mediaStorage.upload({
      buffer,
      filename: safeName,
      contentType: file.type,
      folder: `campaigns/${device}`,
    });

    await safeRecordAudit(
      deps,
      ctx.session!.userId,
      'campaign.media.upload',
      device,
      null,
      { url: uploaded.url, storageKey: uploaded.storageKey, size: file.size }
    );

    return apiOk(
      {
        asset: {
          url: uploaded.url,
          storageKey: uploaded.storageKey,
          mimeType: file.type,
          fileSize: file.size,
          width: uploaded.width ?? null,
          height: uploaded.height ?? null,
          device,
        },
      },
      201
    );
  }, deps);
}
