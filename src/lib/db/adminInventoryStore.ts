import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { ProductModel } from '@/models/Product';
import { StockMovementModel, type IStockMovement } from '@/models/StockMovement';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import { ApiError } from '@/lib/api/response';
import { ADMIN_MAX_STOCK } from '@/lib/api/adminProductSchema';
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  deriveEffectiveInventoryStockState,
  type AdminInventoryItem,
  type AdminInventorySummary,
  type StockMovementDto,
} from '@/lib/adminInventoryShared';
import { resolveVariantSku } from '@/lib/productVariants';
import type {
  AdminInventoryAdjustParsed,
  AdminInventoryQueryParsed,
  AdminInventoryStore,
} from '@/lib/api/adminInventoryService';
import type { AuditActor } from '@/lib/api/auditLog';

function buildProductLookupFilter(rawId: string): Record<string, unknown> {
  const trimmed = rawId.trim();
  const orFilters: Array<Record<string, unknown>> = [{ sourceId: trimmed }];
  if (Types.ObjectId.isValid(trimmed)) {
    orFilters.push({ _id: new Types.ObjectId(trimmed) });
  }
  return { $or: orFilters };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toInventoryItem(record: ProductRecord): AdminInventoryItem {
  const dto = toProductDto(record);
  const stock = record.stock ?? 0;
  const threshold =
    typeof record.lowStockThreshold === 'number'
      ? record.lowStockThreshold
      : DEFAULT_LOW_STOCK_THRESHOLD;
  const variantStocks = dto.swatches
    .filter((sw) => typeof sw.stock === 'number')
    .map((sw) => ({
      id: sw.id,
      name: sw.name,
      hex: sw.hex,
      ...(sw.secondaryHex ? { secondaryHex: sw.secondaryHex } : {}),
      stock: sw.stock as number,
    }));
  const variantTracked =
    dto.swatches.length > 0 && variantStocks.length === dto.swatches.length;

  return {
    id: dto.id,
    name: dto.name,
    slug: dto.slug,
    sku: dto.sku,
    brandLine: dto.brandLine,
    shape: dto.shape,
    lensType: dto.lensType,
    status: dto.status ?? 'active',
    stock,
    lowStockThreshold: threshold,
    stockState: deriveEffectiveInventoryStockState(
      stock,
      threshold,
      variantTracked ? variantStocks : undefined
    ),
    swatchCount: dto.swatches.length,
    stockTracking: variantTracked ? 'variant' : 'pooled',
    ...(variantTracked ? { variantStocks } : {}),
    primarySwatch: dto.swatches[0],
    imageUrl: dto.imageUrl,
  };
}

function toMovementDto(doc: IStockMovement & { _id: Types.ObjectId }): StockMovementDto {
  return {
    id: String(doc._id),
    productId: doc.productPublicId,
    productName: doc.productName,
    sku: doc.sku,
    ...(doc.swatchId ? { swatchId: doc.swatchId } : {}),
    ...(doc.swatchName ? { swatchName: doc.swatchName } : {}),
    type: doc.type,
    delta: doc.delta,
    previousStock: doc.previousStock,
    newStock: doc.newStock,
    reason: doc.reason,
    ...(doc.note ? { note: doc.note } : {}),
    ...(doc.orderNumber ? { orderNumber: doc.orderNumber } : {}),
    ...(doc.actorName ? { actorName: doc.actorName } : {}),
    ...(doc.actorEmail ? { actorEmail: doc.actorEmail } : {}),
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

const THRESHOLD_EXPR = {
  $ifNull: ['$lowStockThreshold', DEFAULT_LOW_STOCK_THRESHOLD],
};

const IS_VARIANT_TRACKED_EXPR = {
  $and: [
    { $gt: [{ $size: { $ifNull: ['$swatches', []] } }, 0] },
    {
      $eq: [
        {
          $size: {
            $filter: {
              input: { $ifNull: ['$swatches', []] },
              as: 'sw',
              cond: { $isNumber: '$$sw.stock' },
            },
          },
        },
        { $size: { $ifNull: ['$swatches', []] } },
      ],
    },
  ],
};

const IS_OUT_OF_STOCK_EXPR = {
  $or: [
    { $lte: ['$stock', 0] },
    {
      $and: [
        IS_VARIANT_TRACKED_EXPR,
        {
          $gt: [
            {
              $size: {
                $filter: {
                  input: { $ifNull: ['$swatches', []] },
                  as: 'sw',
                  cond: { $lte: ['$$sw.stock', 0] },
                },
              },
            },
            0,
          ],
        },
      ],
    },
  ],
};

const IS_LOW_STOCK_EXPR = {
  $and: [
    { $not: IS_OUT_OF_STOCK_EXPR },
    {
      $or: [
        { $lte: ['$stock', THRESHOLD_EXPR] },
        {
          $and: [
            IS_VARIANT_TRACKED_EXPR,
            {
              $gt: [
                {
                  $size: {
                    $filter: {
                      input: { $ifNull: ['$swatches', []] },
                      as: 'sw',
                      cond: { $lte: ['$$sw.stock', THRESHOLD_EXPR] },
                    },
                  },
                },
                0,
              ],
            },
          ],
        },
      ],
    },
  ],
};

const IS_IN_STOCK_EXPR = {
  $and: [{ $not: IS_OUT_OF_STOCK_EXPR }, { $not: IS_LOW_STOCK_EXPR }],
};

async function computeInventorySummary(): Promise<AdminInventorySummary> {
  const [agg] = await ProductModel.aggregate<{
    _id: null;
    totalProducts: number;
    totalUnits: number;
    outOfStock: number;
    lowStock: number;
    inStock: number;
  }>([
    {
      $project: {
        stock: 1,
        isOut: IS_OUT_OF_STOCK_EXPR,
        isLow: IS_LOW_STOCK_EXPR,
        isIn: IS_IN_STOCK_EXPR,
      },
    },
    {
      $group: {
        _id: null,
        totalProducts: { $sum: 1 },
        totalUnits: { $sum: '$stock' },
        outOfStock: {
          $sum: { $cond: ['$isOut', 1, 0] },
        },
        lowStock: {
          $sum: { $cond: ['$isLow', 1, 0] },
        },
        inStock: {
          $sum: { $cond: ['$isIn', 1, 0] },
        },
      },
    },
  ]);

  return agg
    ? {
        totalProducts: agg.totalProducts,
        totalUnits: agg.totalUnits,
        inStock: agg.inStock,
        lowStock: agg.lowStock,
        outOfStock: agg.outOfStock,
      }
    : { totalProducts: 0, totalUnits: 0, inStock: 0, lowStock: 0, outOfStock: 0 };
}

/**
 * Per-colour adjustment for variant-tracked products: keeps the swatch quantity
 * and the product-level sum in lockstep under one conditional update.
 */
async function adjustVariantStock(params: {
  lookup: Record<string, unknown>;
  swatchId: string;
  input: AdminInventoryAdjustParsed;
}): Promise<
  | {
      updatedDoc: ProductRecord;
      previousStock: number;
      newStock: number;
      delta: number;
      swatchName: string;
      sku: string;
    }
  | 'not-found'
> {
  const { lookup, swatchId, input } = params;
  const before = await ProductModel.findOne({
    $and: [lookup, { swatches: { $elemMatch: { id: swatchId } } }],
  }).lean();
  if (!before) {
    const exists = await ProductModel.exists(lookup);
    if (!exists) return 'not-found';
    throw new ApiError('This product has no such frame colour.', 404);
  }

  const beforeRec = before as ProductRecord;
  if (!Array.isArray(beforeRec.swatches) || beforeRec.swatches.length === 0) {
    throw new ApiError('This product uses pooled stock; adjust the product total instead.', 400);
  }
  const prevSwatch = beforeRec.swatches.find((sw) => sw.id === swatchId);
  if (!prevSwatch || typeof prevSwatch.stock !== 'number') {
    throw new ApiError(
      'This product uses pooled stock. Open the product editor to enable per-colour stock first.',
      400
    );
  }

  const prevSwatchStock = prevSwatch.stock;
  const prevProductStock = beforeRec.stock ?? 0;
  const quantity = input.quantity;
  const delta =
    input.mode === 'add'
      ? quantity
      : input.mode === 'remove'
        ? -quantity
        : quantity - prevSwatchStock;
  const nextSwatchStock = prevSwatchStock + delta;
  const nextProductStock = prevProductStock + delta;

  if (nextSwatchStock < 0 || nextProductStock < 0) {
    throw new ApiError('Stock adjustment would make inventory negative.', 400);
  }
  if (nextSwatchStock > ADMIN_MAX_STOCK || nextProductStock > ADMIN_MAX_STOCK) {
    throw new ApiError(`Stock quantity cannot exceed ${ADMIN_MAX_STOCK}.`, 400);
  }

  const guard = delta >= 0 ? { $lte: ADMIN_MAX_STOCK - delta } : { $gte: -delta };
  const updated = await ProductModel.findOneAndUpdate(
    {
      $and: [
        lookup,
        { stock: guard },
        { swatches: { $elemMatch: { id: swatchId, stock: guard } } },
      ],
    },
    {
      $set: { 'swatches.$.stock': nextSwatchStock },
      ...(delta !== 0 ? { $inc: { stock: delta } } : {}),
    },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    throw new ApiError(
      delta >= 0
        ? `Stock quantity cannot exceed ${ADMIN_MAX_STOCK}.`
        : 'Stock adjustment would make inventory negative.',
      400
    );
  }

  return {
    updatedDoc: updated as ProductRecord,
    previousStock: prevSwatchStock,
    newStock: nextSwatchStock,
    delta,
    swatchName: prevSwatch.name,
    sku: resolveVariantSku((updated as ProductRecord).sku, prevSwatch),
  };
}

export const mongoAdminInventoryStore: AdminInventoryStore = {
  async listInventory(input: AdminInventoryQueryParsed & { skip: number }) {
    await connectToDatabase();

    const conditions: Record<string, unknown>[] = [];
    if (input.q) {
      const pattern = new RegExp(escapeRegex(input.q), 'i');
      conditions.push({
        $or: [{ name: pattern }, { sku: pattern }, { brandLine: pattern }],
      });
    }

    if (input.status === 'out-of-stock') {
      conditions.push({ $expr: IS_OUT_OF_STOCK_EXPR });
    } else if (input.status === 'low-stock') {
      conditions.push({ $expr: IS_LOW_STOCK_EXPR });
    } else if (input.status === 'in-stock') {
      conditions.push({ $expr: IS_IN_STOCK_EXPR });
    }

    const filter =
      conditions.length === 0
        ? {}
        : conditions.length === 1
        ? conditions[0]!
        : { $and: conditions };

    const sortSpec: Record<string, 1 | -1> =
      input.sort === 'stock-desc'
        ? { stock: -1, name: 1 }
        : input.sort === 'name-asc'
        ? { name: 1, _id: 1 }
        : input.sort === 'sku-asc'
        ? { sku: 1, _id: 1 }
        : { stock: 1, name: 1 };

    const [docs, total, summary] = await Promise.all([
      ProductModel.find(filter)
        .sort(sortSpec)
        .skip(input.skip)
        .limit(input.limit)
        .lean(),
      ProductModel.countDocuments(filter),
      computeInventorySummary(),
    ]);

    return {
      items: (docs as ProductRecord[]).map(toInventoryItem),
      total,
      summary,
    };
  },

  async adjustStock(
    id: string,
    input: AdminInventoryAdjustParsed,
    actor: AuditActor
  ) {
    await connectToDatabase();
    const lookup = buildProductLookupFilter(id);

    let updatedDoc: ProductRecord | null = null;
    let previousStock = 0;
    let movementNewStock: number | null = null;
    let movementSku: string | null = null;
    let delta = 0;
    let swatchId: string | undefined;
    let swatchName: string | undefined;

    if (input.swatchId) {
      const result = await adjustVariantStock({
        lookup,
        swatchId: input.swatchId,
        input,
      });
      if (result === 'not-found') return null;
      updatedDoc = result.updatedDoc;
      previousStock = result.previousStock;
      movementNewStock = result.newStock;
      movementSku = result.sku;
      delta = result.delta;
      swatchId = input.swatchId;
      swatchName = result.swatchName;
    } else if (input.mode === 'add') {
      delta = input.quantity;
      const before = await ProductModel.findOneAndUpdate(
        { $and: [lookup, { stock: { $lte: ADMIN_MAX_STOCK - delta } }] },
        { $inc: { stock: delta } },
        { new: false, runValidators: true }
      ).lean();

      if (!before) {
        const exists = await ProductModel.exists(lookup);
        if (!exists) return null;
        throw new ApiError(`Stock quantity cannot exceed ${ADMIN_MAX_STOCK}.`, 400);
      }
      previousStock = (before as ProductRecord).stock;
      updatedDoc = { ...(before as ProductRecord), stock: previousStock + delta };
    } else if (input.mode === 'remove') {
      delta = -input.quantity;
      const before = await ProductModel.findOneAndUpdate(
        { $and: [lookup, { stock: { $gte: input.quantity } }] },
        { $inc: { stock: delta } },
        { new: false, runValidators: true }
      ).lean();

      if (!before) {
        const exists = await ProductModel.exists(lookup);
        if (!exists) return null;
        throw new ApiError('Stock adjustment would make inventory negative.', 400);
      }
      previousStock = (before as ProductRecord).stock;
      updatedDoc = { ...(before as ProductRecord), stock: previousStock + delta };
    } else {
      const before = await ProductModel.findOneAndUpdate(
        lookup,
        { $set: { stock: input.quantity } },
        { new: false, runValidators: true }
      ).lean();
      if (!before) return null;
      previousStock = (before as ProductRecord).stock;
      delta = input.quantity - previousStock;
      updatedDoc = { ...(before as ProductRecord), stock: input.quantity };
    }

    const item = toInventoryItem(updatedDoc);
    const movementDoc = await StockMovementModel.create({
      productId: new Types.ObjectId(String(updatedDoc._id)),
      productPublicId: item.id,
      productName: item.name,
      sku: movementSku ?? item.sku,
      ...(swatchId ? { swatchId } : {}),
      ...(swatchName ? { swatchName } : {}),
      type: input.mode,
      delta,
      previousStock,
      newStock: movementNewStock ?? item.stock,
      reason: input.reason,
      ...(input.note ? { note: input.note } : {}),
      actorId: Types.ObjectId.isValid(actor.id) ? new Types.ObjectId(actor.id) : null,
      actorEmail: actor.email,
      actorName: actor.name,
      createdAt: new Date(),
    });

    return {
      item,
      movement: toMovementDto(movementDoc.toObject() as IStockMovement & { _id: Types.ObjectId }),
    };
  },

  async updateThreshold(id: string, threshold: number) {
    await connectToDatabase();
    const lookup = buildProductLookupFilter(id);
    const before = await ProductModel.findOneAndUpdate(
      lookup,
      { $set: { lowStockThreshold: threshold } },
      { new: false, runValidators: true }
    ).lean();
    if (!before) return null;
    const prevRec = before as ProductRecord;
    const previousThreshold =
      typeof prevRec.lowStockThreshold === 'number'
        ? prevRec.lowStockThreshold
        : DEFAULT_LOW_STOCK_THRESHOLD;
    const nextItem = toInventoryItem({ ...prevRec, lowStockThreshold: threshold });
    return { item: nextItem, previousThreshold };
  },

  async listMovements(input: { productId?: string; skip: number; limit: number }) {
    await connectToDatabase();
    const filter: Record<string, unknown> = {};
    if (input.productId) {
      const orConds: Record<string, unknown>[] = [{ productPublicId: input.productId }];
      if (Types.ObjectId.isValid(input.productId)) {
        orConds.push({ productId: new Types.ObjectId(input.productId) });
      }
      filter.$or = orConds;
    }

    const [docs, total] = await Promise.all([
      StockMovementModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(input.skip)
        .limit(input.limit)
        .lean(),
      StockMovementModel.countDocuments(filter),
    ]);

    return {
      items: (docs as Array<IStockMovement & { _id: Types.ObjectId }>).map(toMovementDto),
      total,
    };
  },
};
