import { Types, type QueryFilter } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { OrderModel, type IOrder, type IOrderItemSnapshot } from '@/models/Order';
import { ProductModel } from '@/models/Product';
import { StockMovementModel } from '@/models/StockMovement';
import { variantStockTotal } from '@/lib/db/adminProductStore';
import { resolveVariantSku } from '@/lib/productVariants';
import { toCustomizationDto } from '@/lib/api/dto/customization';
import { toSwatchDto } from '@/lib/api/dto/product';
import { getAllowedNextOrderStatuses, type CanonicalOrderStatus } from '@/lib/orderStatus';
import type {
  AdminOrderDetail,
  AdminOrderItemDetail,
  AdminOrderStatusCounts,
  AdminOrderSummary,
} from '@/lib/adminOpsShared';
import type { AdminOrderListInput, AdminOrderStore } from '@/lib/api/adminOrderService';
import type { AuditActor } from '@/lib/api/auditLog';
import { publishInventoryUpdated } from '@/lib/api/realtimeEvents';

type OrderDoc = IOrder & { _id: Types.ObjectId };

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function summarizeFirstItem(items: IOrderItemSnapshot[]): string {
  const first = items[0];
  if (!first) return '—';
  const parts = [first.productSnapshot.name];
  if (first.swatchSnapshot?.name) parts.push(first.swatchSnapshot.name);
  if (first.lensOption) parts.push(first.lensOption);
  return parts.join(' · ');
}

export function toAdminOrderSummary(doc: OrderDoc): AdminOrderSummary {
  const items = Array.isArray(doc.items) ? doc.items : [];
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const first = items[0];
  const status = doc.status as CanonicalOrderStatus;

  return {
    orderNumber: doc.orderNumber,
    placedAt: new Date(doc.placedAt).toISOString(),
    status,
    paymentStatus: doc.paymentSummary.status,
    customerName: `${doc.contact.firstName} ${doc.contact.lastName}`.trim() || doc.contact.email,
    customerEmail: doc.contact.email,
    itemCount,
    firstItemName: first?.productSnapshot.name ?? 'Eyewear Frame',
    firstItemSummary: summarizeFirstItem(items),
    lineItemsCount: items.length,
    total: Number(doc.pricing.total.toFixed(2)),
    allowedNextStatuses: [...getAllowedNextOrderStatuses(status)],
  };
}

function toAdminOrderItemDetail(item: IOrderItemSnapshot): AdminOrderItemDetail {
  const snap = item.productSnapshot;
  return {
    productId: String(item.productId),
    slug: snap.slug,
    sku: snap.sku,
    name: snap.name,
    brandLine: snap.brandLine,
    shape: snap.shape,
    ...(snap.lensType ? { lensType: snap.lensType } : {}),
    ...(snap.imageUrl ? { imageUrl: snap.imageUrl } : {}),
    specifications: { ...snap.specifications },
    swatch: toSwatchDto(item.swatchSnapshot),
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: item.lineTotal,
    lensOption: item.lensOption,
    ...(item.customization ? { customization: toCustomizationDto(item.customization) } : {}),
  };
}

/** Converts an Order document to AdminOrderDetail while intentionally omitting `transactionRef` and internal keys. */
export function toAdminOrderDetail(doc: OrderDoc): AdminOrderDetail {
  const status = doc.status as CanonicalOrderStatus;
  const history =
    Array.isArray(doc.statusHistory) && doc.statusHistory.length > 0
      ? doc.statusHistory.map((entry) => ({
          status: entry.status as CanonicalOrderStatus,
          timestamp: new Date(entry.timestamp).toISOString(),
          ...(entry.note ? { note: entry.note } : {}),
        }))
      : [
          {
            status,
            timestamp: new Date(doc.placedAt).toISOString(),
          },
        ];

  return {
    orderNumber: doc.orderNumber,
    userId: doc.userId ? String(doc.userId) : null,
    placedAt: new Date(doc.placedAt).toISOString(),
    status,
    paymentStatus: doc.paymentSummary.status,
    statusHistory: history,
    allowedNextStatuses: [...getAllowedNextOrderStatuses(status)],
    items: (doc.items ?? []).map(toAdminOrderItemDetail),
    contact: {
      email: doc.contact.email,
      firstName: doc.contact.firstName,
      lastName: doc.contact.lastName,
      phone: doc.contact.phone,
    },
    shippingAddress: {
      country: doc.shippingAddress.country,
      street: doc.shippingAddress.street,
      apartment: doc.shippingAddress.apartment,
      city: doc.shippingAddress.city,
      state: doc.shippingAddress.state,
      zipCode: doc.shippingAddress.zipCode,
    },
    billingAddress: {
      sameAsShipping: doc.billingAddress?.sameAsShipping ?? true,
      ...(doc.billingAddress?.recipientName
        ? { recipientName: doc.billingAddress.recipientName }
        : {}),
      ...(doc.billingAddress?.country ? { country: doc.billingAddress.country } : {}),
      ...(doc.billingAddress?.street ? { street: doc.billingAddress.street } : {}),
      ...(doc.billingAddress?.apartment ? { apartment: doc.billingAddress.apartment } : {}),
      ...(doc.billingAddress?.city ? { city: doc.billingAddress.city } : {}),
      ...(doc.billingAddress?.state ? { state: doc.billingAddress.state } : {}),
      ...(doc.billingAddress?.zipCode ? { zipCode: doc.billingAddress.zipCode } : {}),
    },
    shippingMethod: {
      id: doc.shippingMethod.id,
      label: doc.shippingMethod.label,
      eta: doc.shippingMethod.eta,
      price: doc.shippingMethod.price,
    },
    paymentSummary: {
      method: doc.paymentSummary.method,
      status: doc.paymentSummary.status,
      label: doc.paymentSummary.label,
      ...(doc.paymentSummary.cardBrand ? { cardBrand: doc.paymentSummary.cardBrand } : {}),
      ...(doc.paymentSummary.cardLast4 ? { cardLast4: doc.paymentSummary.cardLast4 } : {}),
    },
    pricing: {
      subtotal: doc.pricing.subtotal,
      promoCode: doc.pricing.promoCode ?? null,
      discountAmount: doc.pricing.discountAmount,
      shippingCost: doc.pricing.shippingCost,
      total: doc.pricing.total,
    },
  };
}

function buildAdminOrderFilter(input: AdminOrderListInput): QueryFilter<IOrder> {
  const conditions: QueryFilter<IOrder>[] = [];

  if (input.status !== 'all') {
    conditions.push({ status: input.status });
  }

  if (input.from || input.to) {
    const placedAt: Record<string, Date> = {};
    if (input.from) placedAt.$gte = input.from;
    if (input.to) placedAt.$lte = input.to;
    conditions.push({ placedAt });
  }

  if (input.q) {
    const regex = new RegExp(escapeRegex(input.q), 'i');
    conditions.push({
      $or: [
        { orderNumber: regex },
        { 'contact.email': regex },
        { 'contact.firstName': regex },
        { 'contact.lastName': regex },
        { 'items.productSnapshot.name': regex },
        { 'items.productSnapshot.sku': regex },
      ],
    });
  }

  if (conditions.length === 0) return {};
  if (conditions.length === 1) return conditions[0]!;
  return { $and: conditions };
}

function emptyStatusCounts(): AdminOrderStatusCounts {
  return {
    total: 0,
    confirmed: 0,
    processing: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0,
  };
}

interface AppliedOrderRestock {
  productId: Types.ObjectId;
  perColour: boolean;
  swatchId?: string;
  qty: number;
}

interface RestoredStockEventRecord {
  productId: string;
  slug?: string;
  sku: string;
  stockTracking: 'pooled' | 'variant';
  swatchId?: string;
  swatchName?: string;
  availableStock: number;
  totalStock: number;
  variantStocks?: Array<{ id: string; stock: number }>;
}

async function restoreStockForCancelledOrder(params: {
  orderNumber: string;
  items: IOrderItemSnapshot[];
  now: Date;
  actor?: AuditActor;
}): Promise<RestoredStockEventRecord[]> {
  const { orderNumber, items, now, actor } = params;
  const applied: AppliedOrderRestock[] = [];
  const restoredRecords: RestoredStockEventRecord[] = [];
  const latestStockByProductId = new Map<
    string,
    { totalStock: number; variantStocks?: Array<{ id: string; stock: number }> }
  >();
  const movementEntries: Array<Record<string, unknown>> = [];

  try {
    // Group by (productId, swatchId) so multi-line orders apply one atomic increment per scope.
    const grouped = new Map<
      string,
      { productId: Types.ObjectId; swatchId?: string; swatchName?: string; productName: string; qty: number }
    >();

    for (const item of items) {
      if (!item || !Number.isInteger(item.quantity) || item.quantity <= 0) continue;
      const pidStr = String(item.productId);
      const swatchId = item.swatchSnapshot?.id;
      const key = swatchId ? `${pidStr}::${swatchId}` : pidStr;
      const existing = grouped.get(key);
      if (existing) {
        existing.qty += item.quantity;
      } else {
        grouped.set(key, {
          productId: item.productId,
          swatchId,
          swatchName: item.swatchSnapshot?.name,
          productName: item.productSnapshot?.name || 'Eyewear Frame',
          qty: item.quantity,
        });
      }
    }

    const entries = Array.from(grouped.values()).sort((a, b) =>
      String(a.productId).localeCompare(String(b.productId))
    );

    for (const entry of entries) {
      const productDoc = await ProductModel.findById(entry.productId)
        .select('_id sourceId sku name stock swatches.id swatches.name swatches.sku swatches.stock')
        .lean();
      if (!productDoc) continue;

      const isVariantTracked =
        variantStockTotal(productDoc.swatches) !== null &&
        Boolean(entry.swatchId) &&
        productDoc.swatches.some((sw) => sw.id === entry.swatchId);

      const updatedProduct = await ProductModel.findOneAndUpdate(
        isVariantTracked
          ? {
              _id: entry.productId,
              swatches: { $elemMatch: { id: entry.swatchId } },
            }
          : { _id: entry.productId },
        isVariantTracked
          ? { $inc: { stock: entry.qty, 'swatches.$.stock': entry.qty } }
          : { $inc: { stock: entry.qty } },
        { new: true }
      ).lean();

      if (!updatedProduct) continue;

      applied.push({
        productId: entry.productId,
        perColour: isVariantTracked,
        ...(isVariantTracked && entry.swatchId ? { swatchId: entry.swatchId } : {}),
        qty: entry.qty,
      });

      const restoredSwatch = isVariantTracked && entry.swatchId
        ? updatedProduct.swatches?.find((sw) => sw.id === entry.swatchId)
        : undefined;
      const newStock =
        isVariantTracked && typeof restoredSwatch?.stock === 'number'
          ? restoredSwatch.stock
          : updatedProduct.stock ?? entry.qty;
      const movementSku = resolveVariantSku(
        updatedProduct.sku || 'UNKNOWN',
        restoredSwatch
      );

      movementEntries.push({
        productId: entry.productId,
        productPublicId: updatedProduct.sourceId || String(entry.productId),
        productName: updatedProduct.name || entry.productName,
        sku: movementSku,
        ...(isVariantTracked && entry.swatchId ? { swatchId: entry.swatchId } : {}),
        ...(isVariantTracked && (restoredSwatch?.name || entry.swatchName)
          ? { swatchName: restoredSwatch?.name || entry.swatchName }
          : {}),
        type: 'order_rollback' as const,
        delta: entry.qty,
        previousStock: Math.max(0, newStock - entry.qty),
        newStock,
        reason: `Order cancelled (${orderNumber})`,
        orderNumber,
        actorId:
          actor?.id && Types.ObjectId.isValid(actor.id)
            ? new Types.ObjectId(actor.id)
            : null,
        actorEmail: actor?.email ?? null,
        actorName: actor?.name ?? null,
        createdAt: now,
      });

      const variantStocks =
        isVariantTracked && Array.isArray(updatedProduct.swatches)
          ? updatedProduct.swatches
              .filter((sw) => typeof sw.stock === 'number')
              .map((sw) => ({ id: sw.id, stock: sw.stock as number }))
          : undefined;
      const finalTotalStock = updatedProduct.stock ?? newStock;
      const publicId = updatedProduct.sourceId || String(entry.productId);
      latestStockByProductId.set(publicId, {
        totalStock: finalTotalStock,
        ...(variantStocks ? { variantStocks } : {}),
      });
      restoredRecords.push({
        productId: publicId,
        ...(updatedProduct.slug ? { slug: updatedProduct.slug } : {}),
        sku: movementSku,
        stockTracking: isVariantTracked ? 'variant' : 'pooled',
        ...(isVariantTracked && entry.swatchId ? { swatchId: entry.swatchId } : {}),
        ...(isVariantTracked && (restoredSwatch?.name || entry.swatchName)
          ? { swatchName: restoredSwatch?.name || entry.swatchName }
          : {}),
        availableStock: newStock,
        totalStock: finalTotalStock,
        ...(variantStocks ? { variantStocks } : {}),
      });
    }
  } catch (error) {
    // Compensate any partial stock increments so caller can also revert order status.
    for (const rev of applied) {
      try {
        await ProductModel.findOneAndUpdate(
          rev.perColour && rev.swatchId
            ? {
                _id: rev.productId,
                stock: { $gte: rev.qty },
                swatches: { $elemMatch: { id: rev.swatchId, stock: { $gte: rev.qty } } },
              }
            : { _id: rev.productId, stock: { $gte: rev.qty } },
          rev.perColour && rev.swatchId
            ? { $inc: { stock: -rev.qty, 'swatches.$.stock': -rev.qty } }
            : { $inc: { stock: -rev.qty } }
        );
      } catch {
        // Best-effort compensation
      }
    }
    throw error;
  }

  if (movementEntries.length > 0) {
    try {
      await StockMovementModel.insertMany(movementEntries);
    } catch {
      // Best-effort ledger write after atomic stock restoration succeeded
    }
  }

  return restoredRecords.map((rec) => {
    const finalSnapshot = latestStockByProductId.get(rec.productId);
    if (!finalSnapshot) return rec;
    return {
      ...rec,
      totalStock: finalSnapshot.totalStock,
      ...(finalSnapshot.variantStocks
        ? { variantStocks: finalSnapshot.variantStocks }
        : {}),
    };
  });
}

export const mongoAdminOrderStore: AdminOrderStore = {
  async listOrders(input) {
    await connectToDatabase();
    const filter = buildAdminOrderFilter(input);

    const [docs, total, rawCounts] = await Promise.all([
      OrderModel.find(filter)
        .select('-paymentSummary.transactionRef -ownerScopeKey -idempotencyKey -requestFingerprint -guestSessionId')
        .sort({ placedAt: -1, _id: -1 })
        .skip(input.skip)
        .limit(input.limit)
        .lean(),
      OrderModel.countDocuments(filter),
      OrderModel.aggregate<{ _id: CanonicalOrderStatus; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const statusCounts = emptyStatusCounts();
    for (const row of rawCounts) {
      statusCounts.total += row.count;
      if (row._id === 'Confirmed') statusCounts.confirmed = row.count;
      else if (row._id === 'Processing Optical Lab') statusCounts.processing = row.count;
      else if (row._id === 'Shipped') statusCounts.shipped = row.count;
      else if (row._id === 'Delivered') statusCounts.delivered = row.count;
      else if (row._id === 'Cancelled') statusCounts.cancelled = row.count;
    }

    return {
      items: (docs as OrderDoc[]).map(toAdminOrderSummary),
      total,
      statusCounts,
    };
  },

  async findByOrderNumber(orderNumber) {
    await connectToDatabase();
    const doc = await OrderModel.findOne({ orderNumber: orderNumber.toUpperCase() })
      .select('-paymentSummary.transactionRef -ownerScopeKey -idempotencyKey -requestFingerprint -guestSessionId')
      .lean();
    if (!doc) return null;
    return toAdminOrderDetail(doc as OrderDoc);
  },

  async transitionStatus({ orderNumber, expectedCurrentStatus, nextStatus, note, now, actor }) {
    await connectToDatabase();
    if (nextStatus === 'Cancelled' && expectedCurrentStatus === 'Cancelled') {
      return null;
    }

    const historyEntry = {
      status: nextStatus,
      timestamp: now,
      ...(note ? { note } : {}),
    };

    const filter: Record<string, unknown> = {
      orderNumber: orderNumber.toUpperCase(),
      status:
        nextStatus === 'Cancelled'
          ? { $eq: expectedCurrentStatus, $ne: 'Cancelled' }
          : expectedCurrentStatus,
    };

    const updated = await OrderModel.findOneAndUpdate(
      filter,
      {
        $set: { status: nextStatus },
        $push: { statusHistory: historyEntry },
      },
      {
        returnDocument: 'after',
        runValidators: true,
        projection:
          '-paymentSummary.transactionRef -ownerScopeKey -idempotencyKey -requestFingerprint -guestSessionId',
      }
    ).lean();

    if (!updated) return null;

    if (nextStatus === 'Cancelled') {
      let restoredRecords: RestoredStockEventRecord[] = [];
      try {
        restoredRecords = await restoreStockForCancelledOrder({
          orderNumber: updated.orderNumber,
          items: updated.items ?? [],
          now,
          actor,
        });
      } catch (err) {
        // Revert the order transition so status and inventory remain consistent.
        try {
          await OrderModel.updateOne(
            { orderNumber: updated.orderNumber, status: 'Cancelled' },
            {
              $set: { status: expectedCurrentStatus },
              $pop: { statusHistory: 1 },
            }
          );
        } catch {
          // Best-effort revert
        }
        throw err;
      }

      for (const rec of restoredRecords) {
        try {
          await publishInventoryUpdated({
            productId: rec.productId,
            slug: rec.slug,
            sku: rec.sku,
            stockTracking: rec.stockTracking,
            swatchId: rec.swatchId,
            swatchName: rec.swatchName,
            availableStock: rec.availableStock,
            totalStock: rec.totalStock,
            variantStocks: rec.variantStocks,
            reason: 'order_cancellation',
            updatedAt: now,
            eventKey: `cancel:${updated.orderNumber}:${rec.productId}:${rec.swatchId ?? 'pooled'}:${now.toISOString()}`,
          });
        } catch {
          // Real-time failures must never disrupt cancelled orders or restored stock.
        }
      }
    }

    return toAdminOrderDetail(updated as OrderDoc);
  },
};
