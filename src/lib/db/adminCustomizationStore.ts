import { Types } from 'mongoose';
import { ApiError } from '@/lib/api/response';
import type {
  AdminCustomizationCreateRecord,
  AdminCustomizationFilterInput,
  AdminCustomizationStore,
  AdminCustomizationUpdateRecord,
} from '@/lib/api/adminCustomizationService';
import type {
  AdminCustomizationOptionRecord,
  AdminCustomizationProductRef,
} from '@/lib/adminCustomizationShared';
import { connectToDatabase } from '@/lib/db/mongoose';
import {
  CustomizationOptionModel,
  type ICustomizationOption,
} from '@/models/CustomizationOption';
import { ProductModel } from '@/models/Product';
import type { CustomizationGroup } from '@/types/customization';

type RawOptionDoc = ICustomizationOption & {
  _id: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
};

function toAdminOptionRecord(doc: RawOptionDoc): AdminCustomizationOptionRecord {
  const nowIso = new Date().toISOString();
  return {
    id: String(doc._id),
    group: doc.group,
    code: doc.code,
    name: doc.name,
    description: doc.description ?? '',
    ...(doc.badge ? { badge: doc.badge } : {}),
    priceAdd: doc.priceAdd,
    isActive: doc.isActive,
    displayOrder: doc.displayOrder,
    scopeType: doc.scopeType,
    categoryTags: Array.isArray(doc.categoryTags) ? [...doc.categoryTags] : [],
    productIds: Array.isArray(doc.productIds) ? [...doc.productIds] : [],
    config: doc.config,
    compatibility: doc.compatibility ?? {},
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : nowIso,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : nowIso,
  };
}

function handleDuplicateKey(error: unknown, group?: string, code?: string): never {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  ) {
    throw new ApiError(
      group && code
        ? `An option with code "${code}" already exists in "${group}".`
        : 'A customization option with this group and code already exists.',
      409
    );
  }
  throw error;
}

export const mongoAdminCustomizationStore: AdminCustomizationStore = {
  async list(filter: AdminCustomizationFilterInput) {
    await connectToDatabase();
    const query: Record<string, unknown> = {};
    if (filter.group) query.group = filter.group;
    if (filter.status === 'active') query.isActive = true;
    if (filter.status === 'inactive') query.isActive = false;

    const docs = await CustomizationOptionModel.find(query)
      .sort({ group: 1, displayOrder: 1, name: 1 })
      .lean();

    return (docs as unknown as RawOptionDoc[]).map(toAdminOptionRecord);
  },

  async listAll() {
    await connectToDatabase();
    const docs = await CustomizationOptionModel.find({})
      .sort({ group: 1, displayOrder: 1, name: 1 })
      .lean();
    return (docs as unknown as RawOptionDoc[]).map(toAdminOptionRecord);
  },

  async listProductRefs(): Promise<AdminCustomizationProductRef[]> {
    await connectToDatabase();
    const docs = await ProductModel.find({})
      .select('_id sourceId name slug categoryTags status')
      .sort({ name: 1 })
      .limit(300)
      .lean();

    return docs.map((d) => ({
      id: String(d._id),
      ...(d.sourceId ? { sourceId: d.sourceId } : {}),
      name: d.name,
      slug: d.slug,
      categoryTags: Array.isArray(d.categoryTags) ? [...d.categoryTags] : [],
      status: d.status === 'inactive' ? 'inactive' : 'active',
    }));
  },

  async findById(id: string) {
    if (!Types.ObjectId.isValid(id)) return null;
    await connectToDatabase();
    const doc = await CustomizationOptionModel.findById(id).lean();
    return doc ? toAdminOptionRecord(doc as unknown as RawOptionDoc) : null;
  },

  async existsByGroupAndCode(group: CustomizationGroup, code: string) {
    await connectToDatabase();
    const found = await CustomizationOptionModel.exists({
      group,
      code: code.trim().toLowerCase(),
    });
    return Boolean(found);
  },

  async create(input: AdminCustomizationCreateRecord) {
    await connectToDatabase();
    try {
      const created = await CustomizationOptionModel.create({
        group: input.group,
        code: input.code,
        name: input.name,
        description: input.description,
        ...(input.badge ? { badge: input.badge } : {}),
        priceAdd: input.priceAdd,
        isActive: input.isActive,
        displayOrder: input.displayOrder,
        scopeType: input.scopeType,
        categoryTags: input.categoryTags,
        productIds: input.productIds,
        config: input.config,
        compatibility: input.compatibility,
      });
      return toAdminOptionRecord(created.toObject() as unknown as RawOptionDoc);
    } catch (error) {
      handleDuplicateKey(error, input.group, input.code);
    }
  },

  async update(id: string, input: AdminCustomizationUpdateRecord) {
    if (!Types.ObjectId.isValid(id)) return null;
    await connectToDatabase();
    const setFields: Record<string, unknown> = {};
    const unsetFields: Record<string, unknown> = {};

    if (input.name !== undefined) setFields.name = input.name;
    if (input.description !== undefined) setFields.description = input.description;
    if (input.badge !== undefined) {
      if (input.badge === null || input.badge.trim() === '') {
        unsetFields.badge = '';
      } else {
        setFields.badge = input.badge.trim();
      }
    }
    if (input.priceAdd !== undefined) setFields.priceAdd = input.priceAdd;
    if (input.isActive !== undefined) setFields.isActive = input.isActive;
    if (input.displayOrder !== undefined) setFields.displayOrder = input.displayOrder;
    if (input.scopeType !== undefined) setFields.scopeType = input.scopeType;
    if (input.categoryTags !== undefined) setFields.categoryTags = input.categoryTags;
    if (input.productIds !== undefined) setFields.productIds = input.productIds;
    if (input.config !== undefined) setFields.config = input.config;
    if (input.compatibility !== undefined) setFields.compatibility = input.compatibility;

    const updateDoc: Record<string, unknown> = {};
    if (Object.keys(setFields).length > 0) updateDoc.$set = setFields;
    if (Object.keys(unsetFields).length > 0) updateDoc.$unset = unsetFields;

    const updated = await CustomizationOptionModel.findByIdAndUpdate(id, updateDoc, {
      new: true,
      runValidators: true,
    }).lean();

    return updated ? toAdminOptionRecord(updated as unknown as RawOptionDoc) : null;
  },

  async setStatus(id: string, isActive: boolean) {
    if (!Types.ObjectId.isValid(id)) return null;
    await connectToDatabase();
    const updated = await CustomizationOptionModel.findByIdAndUpdate(
      id,
      { $set: { isActive } },
      { new: true, runValidators: true }
    ).lean();
    return updated ? toAdminOptionRecord(updated as unknown as RawOptionDoc) : null;
  },

  async reorder(group: CustomizationGroup, orderedIds: string[]) {
    await connectToDatabase();
    const existingDocs = await CustomizationOptionModel.find({ group })
      .sort({ displayOrder: 1, name: 1 })
      .lean();

    const orderedSet = new Set(orderedIds);
    const remainingIds = (existingDocs as unknown as RawOptionDoc[])
      .map((d) => String(d._id))
      .filter((id) => !orderedSet.has(id));

    const finalSequence = [...orderedIds, ...remainingIds];
    const ops = finalSequence.map((id, idx) => ({
      updateOne: {
        filter: { _id: new Types.ObjectId(id), group },
        update: { $set: { displayOrder: (idx + 1) * 10 } },
      },
    }));

    if (ops.length > 0) {
      await CustomizationOptionModel.bulkWrite(ops);
    }

    const updatedDocs = await CustomizationOptionModel.find({ group })
      .sort({ displayOrder: 1, name: 1 })
      .lean();

    return (updatedDocs as unknown as RawOptionDoc[]).map(toAdminOptionRecord);
  },
};
