import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { PromotionModel } from '@/models/Promotion';
import { ProductModel } from '@/models/Product';
import { OrderModel } from '@/models/Order';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import type {
  PromotionPricingStore,
  PromotionRecord,
} from '@/lib/api/promoPricing';
import type { EyewearProduct } from '@/types/eyewear';

const OBJECT_ID_HEX = /^[0-9a-fA-F]{24}$/;

export const mongoPromotionStore: PromotionPricingStore = {
  async findPromotionByCode(normalizedCode: string): Promise<PromotionRecord | null> {
    await connectToDatabase();
    const doc = await PromotionModel.findOne({ code: normalizedCode }).lean();
    if (!doc) return null;
    return {
      code: doc.code,
      discountType: doc.discountType,
      discountValue: doc.discountValue,
      minSubtotal: doc.minSubtotal,
      firstOrderOnly: doc.firstOrderOnly,
      startsAt: new Date(doc.startsAt),
      endsAt: new Date(doc.endsAt),
      isActive: doc.isActive,
      maxRedemptions: doc.maxRedemptions ?? null,
      usageCount: doc.usageCount,
    };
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
};
