import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { PromotionModel, type IPromotion } from '@/models/Promotion';
import { ProductModel } from '@/models/Product';
import { OrderModel } from '@/models/Order';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import { loadCustomizationCatalog } from '@/lib/api/customizationResolver';
import type {
  PromotionPricingStore,
  PromotionRecord,
} from '@/lib/api/promoPricing';
import type { EyewearProduct } from '@/types/eyewear';

const OBJECT_ID_HEX = /^[0-9a-fA-F]{24}$/;

export function mapPromotionDocToRecord(
  doc: IPromotion & { _id?: Types.ObjectId | string }
): PromotionRecord {
  return {
    ...(doc._id ? { id: String(doc._id) } : {}),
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
    startsAt: new Date(doc.startsAt),
    endsAt: new Date(doc.endsAt),
    isActive: doc.isActive,
    isArchived: Boolean(doc.isArchived),
    maxRedemptions: doc.maxRedemptions ?? null,
    usageCount: doc.usageCount,
    scope: doc.scope ?? 'store',
    targetProductIds: Array.isArray(doc.targetProductIds) ? [...doc.targetProductIds] : [],
    targetVariants: Array.isArray(doc.targetVariants)
      ? doc.targetVariants.map((v) => ({ productId: v.productId, swatchId: v.swatchId }))
      : [],
    priority: typeof doc.priority === 'number' ? doc.priority : 0,
    showInAnnouncementBar: Boolean(doc.showInAnnouncementBar),
  };
}

export const mongoPromotionStore: PromotionPricingStore = {
  async findPromotionByCode(normalizedCode: string): Promise<PromotionRecord | null> {
    await connectToDatabase();
    const doc = await PromotionModel.findOne({ code: normalizedCode }).lean();
    if (!doc) return null;
    return mapPromotionDocToRecord(doc as unknown as IPromotion & { _id?: Types.ObjectId });
  },

  async findActiveAutomaticPromotions(now: Date): Promise<PromotionRecord[]> {
    await connectToDatabase();
    const docs = await PromotionModel.find({
      promotionType: 'automatic',
      isActive: true,
      isArchived: { $ne: true },
      startsAt: { $lte: now },
      endsAt: { $gte: now },
    })
      .sort({ priority: -1, code: 1 })
      .lean();
    return docs.map((doc) =>
      mapPromotionDocToRecord(doc as unknown as IPromotion & { _id?: Types.ObjectId })
    );
  },

  async findProductsByIds(ids: string[]): Promise<Map<string, EyewearProduct>> {
    const result = new Map<string, EyewearProduct>();
    if (ids.length === 0) return result;

    await connectToDatabase();

    const objectIds = ids
      .filter((id) => OBJECT_ID_HEX.test(id))
      .map((id) => new Types.ObjectId(id));

    const orConditions: Record<string, unknown>[] = [{ sourceId: { $in: ids } }];
    if (objectIds.length > 0) {
      orConditions.push({ _id: { $in: objectIds } });
    }

    const docs = await ProductModel.find({
      status: 'active',
      $or: orConditions,
    }).lean();
    for (const raw of docs) {
      const record = raw as unknown as ProductRecord;
      const dto = toProductDto(record);
      result.set(dto.id, dto);
      if (record.sourceId) result.set(record.sourceId, dto);
      result.set(String(record._id), dto);
    }

    return result;
  },

  async hasUserPriorOrder(userId: string): Promise<boolean> {
    if (!OBJECT_ID_HEX.test(userId)) return false;
    await connectToDatabase();
    const existing = await OrderModel.exists({
      userId: new Types.ObjectId(userId),
      status: { $ne: 'Cancelled' },
    });
    return Boolean(existing);
  },

  loadCustomizationCatalog() {
    return loadCustomizationCatalog();
  },
};

