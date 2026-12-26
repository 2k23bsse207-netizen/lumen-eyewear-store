import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { PromotionModel, type IPromotion } from '@/models/Promotion';
import { ProductModel } from '@/models/Product';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import type { EyewearProduct } from '@/types/eyewear';
import {
  getPromotionScheduleStatus,
  isPromotionWindowActive,
  type PromotionDto,
  type StorefrontPromotionDto,
} from '@/types/promotion';
import { mapPromotionDocToRecord } from '@/lib/db/promoStore';
import type { PromotionRecord } from '@/lib/api/promoPricing';

export function toPromotionDto(
  doc: IPromotion & { _id: Types.ObjectId | string },
  now: Date = new Date()
): PromotionDto {
  return {
    id: String(doc._id),
    code: doc.code,
    promotionType: doc.promotionType ?? 'coupon',
    visibility: doc.visibility ?? 'public',
    title: doc.title ?? '',
    description: doc.description ?? '',
    badgeText: doc.badgeText ?? '',
    announcementText: doc.announcementText ?? '',
    ctaLabel: doc.ctaLabel ?? '',
    discountType: doc.discountType,
    discountValue: doc.discountValue,
    minSubtotal: doc.minSubtotal,
    firstOrderOnly: doc.firstOrderOnly,
    startsAt: new Date(doc.startsAt).toISOString(),
    endsAt: new Date(doc.endsAt).toISOString(),
    isActive: doc.isActive,
    isArchived: Boolean(doc.isArchived),
    archivedAt: doc.archivedAt ? new Date(doc.archivedAt).toISOString() : null,
    maxRedemptions: doc.maxRedemptions ?? null,
    usageCount: doc.usageCount,
    scope: doc.scope ?? 'store',
    targetProductIds: Array.isArray(doc.targetProductIds) ? [...doc.targetProductIds] : [],
    targetVariants: Array.isArray(doc.targetVariants)
      ? doc.targetVariants.map((v) => ({ productId: v.productId, swatchId: v.swatchId }))
      : [],
    priority: typeof doc.priority === 'number' ? doc.priority : 0,
    showInAnnouncementBar: Boolean(doc.showInAnnouncementBar),
    stackable: false,
    scheduleStatus: getPromotionScheduleStatus(doc, now),
    ...(doc.createdAt ? { createdAt: new Date(doc.createdAt).toISOString() } : {}),
    ...(doc.updatedAt ? { updatedAt: new Date(doc.updatedAt).toISOString() } : {}),
  };
}

export function toStorefrontPromotionDto(
  doc: IPromotion & { _id: Types.ObjectId | string }
): StorefrontPromotionDto {
  const isAutomatic = (doc.promotionType ?? 'coupon') === 'automatic';
  return {
    id: String(doc._id),
    // Never expose internal AUTO_* codes to storefront callers.
    code: isAutomatic ? null : doc.code,
    promotionType: doc.promotionType ?? 'coupon',
    discountType: doc.discountType,
    discountValue: doc.discountValue,
    minSubtotal: doc.minSubtotal,
    firstOrderOnly: doc.firstOrderOnly,
    startsAt: new Date(doc.startsAt).toISOString(),
    endsAt: new Date(doc.endsAt).toISOString(),
    scope: doc.scope ?? 'store',
    targetProductIds: Array.isArray(doc.targetProductIds) ? [...doc.targetProductIds] : [],
    targetVariants: Array.isArray(doc.targetVariants)
      ? doc.targetVariants.map((v) => ({ productId: v.productId, swatchId: v.swatchId }))
      : [],
    priority: typeof doc.priority === 'number' ? doc.priority : 0,
    title: doc.title ?? '',
    description: doc.description ?? '',
    badgeText: doc.badgeText ?? '',
    announcementText: doc.announcementText ?? '',
    ctaLabel: doc.ctaLabel ?? '',
    showInAnnouncementBar: Boolean(doc.showInAnnouncementBar),
  };
}

export async function listPublicActivePromotions(
  now: Date = new Date()
): Promise<StorefrontPromotionDto[]> {
  await connectToDatabase();
  const docs = await PromotionModel.find({
    visibility: { $ne: 'private' },
    isActive: true,
    isArchived: { $ne: true },
    startsAt: { $lte: now },
    endsAt: { $gte: now },
  })
    .sort({ showInAnnouncementBar: -1, priority: -1, createdAt: -1 })
    .lean();

  return (docs as Array<IPromotion & { _id: Types.ObjectId }>)
    .filter((doc) => isPromotionWindowActive(doc, now))
    .map(toStorefrontPromotionDto);
}

export interface AdminPromotionStore {
  listAll(): Promise<PromotionDto[]>;
  listAllRecords(): Promise<PromotionRecord[]>;
  findById(id: string): Promise<PromotionDto | null>;
  findByCode(code: string): Promise<PromotionDto | null>;
  create(data: Omit<IPromotion, 'usageCount' | 'createdAt' | 'updatedAt'>): Promise<PromotionDto>;
  update(
    id: string,
    patch: Partial<Omit<IPromotion, 'usageCount' | 'createdAt' | 'updatedAt'>>
  ): Promise<PromotionDto | null>;
  listActiveProducts(): Promise<
    Array<EyewearProduct & { mongoId: string; sourceId?: string }>
  >;
}

export const mongoAdminPromotionStore: AdminPromotionStore = {
  async listAll(): Promise<PromotionDto[]> {
    await connectToDatabase();
    const docs = await PromotionModel.find({})
      .sort({ isArchived: 1, isActive: -1, priority: -1, createdAt: -1 })
      .lean();
    const now = new Date();
    return (docs as Array<IPromotion & { _id: Types.ObjectId }>).map((doc) =>
      toPromotionDto(doc, now)
    );
  },

  async listAllRecords(): Promise<PromotionRecord[]> {
    await connectToDatabase();
    const docs = await PromotionModel.find({}).lean();
    return (docs as Array<IPromotion & { _id: Types.ObjectId }>).map(
      mapPromotionDocToRecord
    );
  },

  async findById(id: string): Promise<PromotionDto | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    await connectToDatabase();
    const doc = await PromotionModel.findById(id).lean();
    if (!doc) return null;
    return toPromotionDto(doc as unknown as IPromotion & { _id: Types.ObjectId });
  },

  async findByCode(code: string): Promise<PromotionDto | null> {
    await connectToDatabase();
    const doc = await PromotionModel.findOne({ code: code.trim().toUpperCase() }).lean();
    if (!doc) return null;
    return toPromotionDto(doc as unknown as IPromotion & { _id: Types.ObjectId });
  },

  async create(data) {
    await connectToDatabase();
    const created = await PromotionModel.create({
      ...data,
      usageCount: 0,
      stackable: false,
    });
    return toPromotionDto(created.toObject() as IPromotion & { _id: Types.ObjectId });
  },

  async update(id, patch) {
    if (!Types.ObjectId.isValid(id)) return null;
    await connectToDatabase();
    const doc = await PromotionModel.findById(id);
    if (!doc) return null;
    Object.assign(doc, patch, { stackable: false });
    await doc.save();
    return toPromotionDto(doc.toObject() as IPromotion & { _id: Types.ObjectId });
  },

  async listActiveProducts() {
    await connectToDatabase();
    const docs = await ProductModel.find({ status: 'active' }).sort({ name: 1 }).lean();
    return docs.map((raw) => {
      const record = raw as unknown as ProductRecord;
      const dto = toProductDto(record);
      return {
        ...dto,
        mongoId: String(record._id),
        ...(record.sourceId ? { sourceId: record.sourceId } : {}),
      };
    });
  },
};
