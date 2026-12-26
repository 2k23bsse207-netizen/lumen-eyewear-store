import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { CampaignModel, type ICampaign } from '@/models/Campaign';
import { PromotionModel, type IPromotion } from '@/models/Promotion';
import { ProductModel } from '@/models/Product';
import { OrderModel } from '@/models/Order';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import { resolveCampaignProducts } from '@/lib/campaignProducts';
import {
  CAMPAIGN_DEFAULT_MAX_PRODUCTS,
  CAMPAIGN_PLACEMENTS,
  CAMPAIGN_SLUG_REGEX,
  getCampaignScheduleStatus,
  type CampaignDto,
  type CampaignLinkedPromotionSummary,
  type CampaignPlacement,
} from '@/types/campaign';
import type { EyewearProduct } from '@/types/eyewear';
import { seedDefaultCampaignsIfMissing } from '@/lib/db/seedCampaigns';
import { isPromotionWindowActive } from '@/types/promotion';

function toLinkedPromotionSummary(
  doc: IPromotion & { _id: Types.ObjectId | string },
  includePrivate: boolean
): CampaignLinkedPromotionSummary | null {
  const isPrivate = (doc.visibility ?? 'public') === 'private';
  if (!includePrivate && isPrivate) return null;
  const isAutomatic = (doc.promotionType ?? 'coupon') === 'automatic';
  return {
    id: String(doc._id),
    code: isAutomatic ? null : doc.code,
    title: doc.title || doc.code,
    discountType: doc.discountType,
    discountValue: doc.discountValue,
    promotionType: doc.promotionType ?? 'coupon',
    visibility: doc.visibility ?? 'public',
    badgeText: doc.badgeText ?? '',
    announcementText: doc.announcementText ?? '',
    endsAt: new Date(doc.endsAt).toISOString(),
  };
}

export function toCampaignDto(
  doc: ICampaign & { _id: Types.ObjectId | string },
  options?: {
    linkedPromotion?: CampaignLinkedPromotionSummary | null;
    resolvedProducts?: EyewearProduct[];
    now?: Date;
  }
): CampaignDto {
  const now = options?.now ?? new Date();
  return {
    id: String(doc._id),
    slug: doc.slug,
    placement: doc.placement,
    title: doc.title,
    subtitle: doc.subtitle ?? '',
    eyebrow: doc.eyebrow ?? '',
    description: doc.description ?? '',
    badgeText: doc.badgeText ?? '',
    ctaLabel: doc.ctaLabel ?? 'Shop Now',
    ctaHref: doc.ctaHref ?? '',
    themeVariant: doc.themeVariant ?? 'light',
    linkType: doc.linkType ?? 'none',
    promotionId: doc.promotionId ?? null,
    collectionSlug: doc.collectionSlug ?? '',
    featuredProductIds: Array.isArray(doc.featuredProductIds)
      ? [...doc.featuredProductIds]
      : [],
    displayMode: doc.displayMode ?? 'banner_only',
    productSelectionMethod: doc.productSelectionMethod ?? 'manual',
    productCollectionSlug: doc.productCollectionSlug ?? '',
    automaticRule: doc.automaticRule ?? 'new_arrivals',
    automaticSort: doc.automaticSort ?? 'default',
    maxProducts:
      typeof doc.maxProducts === 'number' && Number.isFinite(doc.maxProducts)
        ? doc.maxProducts
        : CAMPAIGN_DEFAULT_MAX_PRODUCTS,
    ...(options?.resolvedProducts !== undefined
      ? { resolvedProducts: options.resolvedProducts }
      : {}),
    media: {
      desktop: {
        url: doc.media.desktop.url,
        alt: doc.media.desktop.alt ?? '',
        focalX: doc.media.desktop.focalX ?? 50,
        focalY: doc.media.desktop.focalY ?? 50,
        ...(doc.media.desktop.aspectRatio
          ? { aspectRatio: doc.media.desktop.aspectRatio }
          : {}),
        width: doc.media.desktop.width ?? null,
        height: doc.media.desktop.height ?? null,
        ...(doc.media.desktop.mimeType ? { mimeType: doc.media.desktop.mimeType } : {}),
        ...(typeof doc.media.desktop.fileSize === 'number'
          ? { fileSize: doc.media.desktop.fileSize }
          : {}),
        ...(doc.media.desktop.storageKey
          ? { storageKey: doc.media.desktop.storageKey }
          : {}),
      },
      tablet: doc.media.tablet
        ? {
            url: doc.media.tablet.url,
            alt: doc.media.tablet.alt ?? '',
            focalX: doc.media.tablet.focalX ?? 50,
            focalY: doc.media.tablet.focalY ?? 50,
            ...(doc.media.tablet.aspectRatio
              ? { aspectRatio: doc.media.tablet.aspectRatio }
              : {}),
            width: doc.media.tablet.width ?? null,
            height: doc.media.tablet.height ?? null,
            ...(doc.media.tablet.mimeType ? { mimeType: doc.media.tablet.mimeType } : {}),
            ...(typeof doc.media.tablet.fileSize === 'number'
              ? { fileSize: doc.media.tablet.fileSize }
              : {}),
            ...(doc.media.tablet.storageKey
              ? { storageKey: doc.media.tablet.storageKey }
              : {}),
          }
        : null,
      mobile: doc.media.mobile
        ? {
            url: doc.media.mobile.url,
            alt: doc.media.mobile.alt ?? '',
            focalX: doc.media.mobile.focalX ?? 50,
            focalY: doc.media.mobile.focalY ?? 50,
            ...(doc.media.mobile.aspectRatio
              ? { aspectRatio: doc.media.mobile.aspectRatio }
              : {}),
            width: doc.media.mobile.width ?? null,
            height: doc.media.mobile.height ?? null,
            ...(doc.media.mobile.mimeType ? { mimeType: doc.media.mobile.mimeType } : {}),
            ...(typeof doc.media.mobile.fileSize === 'number'
              ? { fileSize: doc.media.mobile.fileSize }
              : {}),
            ...(doc.media.mobile.storageKey
              ? { storageKey: doc.media.mobile.storageKey }
              : {}),
          }
        : null,
    },
    displayOrder: doc.displayOrder ?? 0,
    isActive: doc.isActive,
    isArchived: Boolean(doc.isArchived),
    archivedAt: doc.archivedAt ? new Date(doc.archivedAt).toISOString() : null,
    showOnStorefront: doc.showOnStorefront ?? true,
    startsAt: doc.startsAt ? new Date(doc.startsAt).toISOString() : null,
    endsAt: doc.endsAt ? new Date(doc.endsAt).toISOString() : null,
    scheduleStatus: getCampaignScheduleStatus(doc, now),
    linkedPromotion: options?.linkedPromotion ?? null,
    ...(doc.createdAt ? { createdAt: new Date(doc.createdAt).toISOString() } : {}),
    ...(doc.updatedAt ? { updatedAt: new Date(doc.updatedAt).toISOString() } : {}),
  };
}

async function hydratePromotionsForCampaigns(
  docs: Array<ICampaign & { _id: Types.ObjectId }>,
  options: { includePrivate: boolean; onlyActiveNow: boolean; now: Date }
): Promise<Map<string, CampaignLinkedPromotionSummary>> {
  const promoIds = Array.from(
    new Set(
      docs
        .map((d) => d.promotionId)
        .filter((id): id is string => typeof id === 'string' && Types.ObjectId.isValid(id))
    )
  );
  const map = new Map<string, CampaignLinkedPromotionSummary>();
  if (promoIds.length === 0) return map;

  const promoDocs = await PromotionModel.find({
    _id: { $in: promoIds.map((id) => new Types.ObjectId(id)) },
  }).lean();

  for (const raw of promoDocs as Array<IPromotion & { _id: Types.ObjectId }>) {
    if (options.onlyActiveNow && !isPromotionWindowActive(raw, options.now)) continue;
    const summary = toLinkedPromotionSummary(raw, options.includePrivate);
    if (summary) map.set(summary.id, summary);
  }
  return map;
}

async function loadCampaignProductContext(needsSalesCounts: boolean): Promise<{
  activeProducts: EyewearProduct[];
  createdAtByProductId: Map<string, number>;
  salesCountByProductId: Map<string, number>;
}> {
  const createdAtByProductId = new Map<string, number>();
  const salesCountByProductId = new Map<string, number>();

  const [rawProducts, salesAgg] = await Promise.all([
    ProductModel.find({ status: 'active' }).sort({ _id: 1 }).lean(),
    needsSalesCounts
      ? OrderModel.aggregate<{ _id: Types.ObjectId | string; unitsSold: number }>([
          { $match: { status: { $ne: 'Cancelled' } } },
          { $unwind: '$items' },
          {
            $group: {
              _id: '$items.productId',
              unitsSold: { $sum: '$items.quantity' },
            },
          },
        ])
      : Promise.resolve([]),
  ]);

  const activeProducts = (rawProducts as ProductRecord[]).map((record) => {
    const dto = toProductDto(record);
    const rawCreated = (record as { createdAt?: Date | string }).createdAt;
    if (rawCreated) {
      const ms = new Date(rawCreated).getTime();
      if (!Number.isNaN(ms)) {
        createdAtByProductId.set(dto.id, ms);
        if (dto.slug) createdAtByProductId.set(dto.slug, ms);
      }
    }
    return dto;
  });

  for (const row of salesAgg) {
    const idStr = String(row._id);
    const qty = typeof row.unitsSold === 'number' ? row.unitsSold : 0;
    if (qty <= 0) continue;
    salesCountByProductId.set(idStr, qty);
    const matchedDoc = (
      rawProducts as Array<{ _id: Types.ObjectId; sourceId?: string; slug?: string }>
    ).find((r) => String(r._id) === idStr);
    if (matchedDoc?.sourceId) salesCountByProductId.set(matchedDoc.sourceId, qty);
    if (matchedDoc?.slug) salesCountByProductId.set(matchedDoc.slug, qty);
  }

  return { activeProducts, createdAtByProductId, salesCountByProductId };
}

export async function listPublicActiveCampaigns(
  placement?: CampaignPlacement,
  now: Date = new Date()
): Promise<CampaignDto[]> {
  await connectToDatabase();
  const filter: Record<string, unknown> = {
    isActive: true,
    isArchived: { $ne: true },
    showOnStorefront: true,
  };
  if (placement) filter.placement = placement;

  const docs = (await CampaignModel.find(filter)
    .sort({ placement: 1, displayOrder: 1, createdAt: 1 })
    .lean()) as Array<ICampaign & { _id: Types.ObjectId }>;

  const activeDocs = docs.filter(
    (doc) => getCampaignScheduleStatus(doc, now) === 'active'
  );
  const promoMap = await hydratePromotionsForCampaigns(activeDocs, {
    includePrivate: false,
    onlyActiveNow: true,
    now,
  });

  // Only load active products (and real order sales counts) when at least one active
  // campaign explicitly uses `banner_and_products`, keeping banner-only pages fast.
  const needsProducts = activeDocs.some(
    (doc) => doc.displayMode === 'banner_and_products'
  );
  const needsSalesCounts = activeDocs.some(
    (doc) =>
      doc.displayMode === 'banner_and_products' &&
      doc.productSelectionMethod === 'automatic' &&
      doc.automaticRule === 'best_sellers'
  );

  const productContext = needsProducts
    ? await loadCampaignProductContext(needsSalesCounts)
    : null;

  return activeDocs.map((doc) => {
    const resolvedProducts =
      productContext && doc.displayMode === 'banner_and_products'
        ? resolveCampaignProducts(doc, productContext.activeProducts, {
            salesCountByProductId: productContext.salesCountByProductId,
            createdAtByProductId: productContext.createdAtByProductId,
          })
        : [];
    return toCampaignDto(doc, {
      linkedPromotion: doc.promotionId ? promoMap.get(doc.promotionId) ?? null : null,
      resolvedProducts,
      now,
    });
  });
}

/**
 * Loads a single active, published, non-archived campaign by slug along with its
 * resolved eligible active products for the dedicated `/campaigns/[slug]` page.
 * Returns `null` for unknown, malformed, paused, scheduled, expired, unpublished,
 * or archived campaigns.
 */
export async function getPublicCampaignBySlug(
  slug: string,
  now: Date = new Date()
): Promise<CampaignDto | null> {
  const normalized = slug.trim().toLowerCase();
  if (!normalized || !CAMPAIGN_SLUG_REGEX.test(normalized)) return null;

  await connectToDatabase();
  const doc = (await CampaignModel.findOne({
    slug: normalized,
    isActive: true,
    isArchived: { $ne: true },
    showOnStorefront: true,
  }).lean()) as (ICampaign & { _id: Types.ObjectId }) | null;

  if (!doc) return null;
  if (getCampaignScheduleStatus(doc, now) !== 'active') return null;

  const promoMap = await hydratePromotionsForCampaigns([doc], {
    includePrivate: false,
    onlyActiveNow: true,
    now,
  });

  const needsSalesCounts =
    (doc.productSelectionMethod ?? 'manual') === 'automatic' &&
    doc.automaticRule === 'best_sellers';

  const productContext = await loadCampaignProductContext(needsSalesCounts);

  // Resolve configured products for the dedicated landing page even when the
  // homepage keeps `displayMode: 'banner_only'`. Never invents assignments:
  // manual with empty `featuredProductIds` still returns `[]`.
  const resolvedProducts = resolveCampaignProducts(
    { ...doc, displayMode: 'banner_and_products' },
    productContext.activeProducts,
    {
      salesCountByProductId: productContext.salesCountByProductId,
      createdAtByProductId: productContext.createdAtByProductId,
    }
  );

  return toCampaignDto(doc, {
    linkedPromotion: doc.promotionId ? promoMap.get(doc.promotionId) ?? null : null,
    resolvedProducts,
    now,
  });
}

export async function listManagedPlacements(): Promise<CampaignPlacement[]> {
  await connectToDatabase();
  const raw = (await CampaignModel.distinct('placement')) as string[];
  return raw.filter((p): p is CampaignPlacement =>
    (CAMPAIGN_PLACEMENTS as readonly string[]).includes(p)
  );
}

export interface CampaignProductValidationResult {
  missingIds: string[];
  inactiveIds: string[];
  matchedIds: string[];
}

export interface AdminCampaignStore {
  listAll(placement?: CampaignPlacement): Promise<CampaignDto[]>;
  findById(id: string): Promise<CampaignDto | null>;
  findBySlug(slug: string): Promise<CampaignDto | null>;
  create(data: Omit<ICampaign, 'createdAt' | 'updatedAt'>): Promise<CampaignDto>;
  update(
    id: string,
    patch: Partial<Omit<ICampaign, 'slug' | 'createdAt' | 'updatedAt'>>
  ): Promise<CampaignDto | null>;
  reorder(placement: CampaignPlacement, orderedIds: string[]): Promise<CampaignDto[]>;
  promotionExists(id: string): Promise<boolean>;
  validateProductIds?(ids: string[]): Promise<CampaignProductValidationResult>;
  syncDefaults?(): Promise<{ inserted: number; skipped: number }>;
}

export const mongoAdminCampaignStore: AdminCampaignStore = {
  async listAll(placement) {
    await connectToDatabase();
    const filter = placement ? { placement } : {};
    const docs = (await CampaignModel.find(filter)
      .sort({ placement: 1, displayOrder: 1, createdAt: 1 })
      .lean()) as Array<ICampaign & { _id: Types.ObjectId }>;
    const now = new Date();
    const promoMap = await hydratePromotionsForCampaigns(docs, {
      includePrivate: true,
      onlyActiveNow: false,
      now,
    });
    return docs.map((doc) =>
      toCampaignDto(doc, {
        linkedPromotion: doc.promotionId ? promoMap.get(doc.promotionId) ?? null : null,
        now,
      })
    );
  },

  async findById(id) {
    if (!Types.ObjectId.isValid(id)) return null;
    await connectToDatabase();
    const doc = (await CampaignModel.findById(id).lean()) as
      | (ICampaign & { _id: Types.ObjectId })
      | null;
    if (!doc) return null;
    const now = new Date();
    const promoMap = await hydratePromotionsForCampaigns([doc], {
      includePrivate: true,
      onlyActiveNow: false,
      now,
    });
    return toCampaignDto(doc, {
      linkedPromotion: doc.promotionId ? promoMap.get(doc.promotionId) ?? null : null,
      now,
    });
  },

  async findBySlug(slug) {
    await connectToDatabase();
    const doc = (await CampaignModel.findOne({ slug: slug.trim().toLowerCase() }).lean()) as
      | (ICampaign & { _id: Types.ObjectId })
      | null;
    if (!doc) return null;
    return toCampaignDto(doc);
  },

  async create(data) {
    await connectToDatabase();
    const created = await CampaignModel.create(data);
    const obj = created.toObject() as ICampaign & { _id: Types.ObjectId };
    const promoMap = await hydratePromotionsForCampaigns([obj], {
      includePrivate: true,
      onlyActiveNow: false,
      now: new Date(),
    });
    return toCampaignDto(obj, {
      linkedPromotion: obj.promotionId ? promoMap.get(obj.promotionId) ?? null : null,
    });
  },

  async update(id, patch) {
    if (!Types.ObjectId.isValid(id)) return null;
    await connectToDatabase();
    const doc = await CampaignModel.findById(id);
    if (!doc) return null;
    Object.assign(doc, patch);
    await doc.save();
    const obj = doc.toObject() as ICampaign & { _id: Types.ObjectId };
    const promoMap = await hydratePromotionsForCampaigns([obj], {
      includePrivate: true,
      onlyActiveNow: false,
      now: new Date(),
    });
    return toCampaignDto(obj, {
      linkedPromotion: obj.promotionId ? promoMap.get(obj.promotionId) ?? null : null,
    });
  },

  async reorder(placement, orderedIds) {
    await connectToDatabase();
    const validIds = orderedIds.filter((id) => Types.ObjectId.isValid(id));
    await Promise.all(
      validIds.map((id, index) =>
        CampaignModel.updateOne(
          { _id: new Types.ObjectId(id), placement },
          { $set: { displayOrder: index } }
        )
      )
    );
    return this.listAll(placement);
  },

  async promotionExists(id) {
    if (!Types.ObjectId.isValid(id)) return false;
    await connectToDatabase();
    const found = await PromotionModel.exists({ _id: new Types.ObjectId(id) });
    return Boolean(found);
  },

  async validateProductIds(ids) {
    const cleaned = Array.from(new Set(ids.map((v) => v.trim()).filter(Boolean)));
    if (cleaned.length === 0) {
      return { missingIds: [], inactiveIds: [], matchedIds: [] };
    }
    await connectToDatabase();
    const objectIds = cleaned
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    const orFilters: Array<Record<string, unknown>> = [
      { slug: { $in: cleaned } },
      { sourceId: { $in: cleaned } },
    ];
    if (objectIds.length > 0) {
      orFilters.push({ _id: { $in: objectIds } });
    }
    const docs = (await ProductModel.find({ $or: orFilters })
      .select('_id slug sourceId status')
      .lean()) as Array<{
      _id: Types.ObjectId;
      slug: string;
      sourceId?: string;
      status: string;
    }>;

    const statusByKey = new Map<string, string>();
    for (const doc of docs) {
      statusByKey.set(String(doc._id), doc.status);
      if (doc.slug) statusByKey.set(doc.slug, doc.status);
      if (doc.sourceId) statusByKey.set(doc.sourceId, doc.status);
    }

    const missingIds: string[] = [];
    const inactiveIds: string[] = [];
    const matchedIds: string[] = [];
    for (const key of cleaned) {
      const status = statusByKey.get(key);
      if (!status) missingIds.push(key);
      else if (status === 'inactive') {
        inactiveIds.push(key);
        matchedIds.push(key);
      } else {
        matchedIds.push(key);
      }
    }
    return { missingIds, inactiveIds, matchedIds };
  },

  async syncDefaults() {
    return seedDefaultCampaignsIfMissing();
  },
};
