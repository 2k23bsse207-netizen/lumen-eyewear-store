import { Types } from 'mongoose';
import { ApiError } from '@/lib/api/response';
import { toOrderDto } from '@/lib/api/dto/order';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import { normalizePromoCode, PROMO_ERROR_MESSAGES, type PromotionRecord } from '@/lib/api/promoPricing';
import { loadCustomizationCatalog } from '@/lib/api/customizationResolver';
import {
  assertOrderOwnership,
  computeCheckoutInputFingerprint,
  computeOrderSnapshot,
  generateOrderNumber,
  resolveOwnerScopeKey,
  type StockDeductionPlanEntry,
} from '@/lib/api/orderService';
import { connectToDatabase } from '@/lib/db/mongoose';
import type { CartOwner } from '@/lib/cartShared';
import type { PlaceOrderInput, PlaceOrderResult } from '@/lib/orderShared';
import { CartModel, type ICartItem } from '@/models/Cart';
import { OrderModel, type IOrder } from '@/models/Order';
import { ProductModel } from '@/models/Product';
import { PromotionModel, type IPromotion } from '@/models/Promotion';
import { mapPromotionDocToRecord } from '@/lib/db/promoStore';
import { StockMovementModel } from '@/models/StockMovement';
import { resolveVariantSku } from '@/lib/productVariants';
import { DEFAULT_LOW_STOCK_THRESHOLD } from '@/lib/adminInventoryShared';
import {
  buildLowStockCrossingNotification,
  emitAdminNotification,
} from '@/lib/api/adminNotificationPublisher';
import { publishInventoryUpdated } from '@/lib/api/realtimeEvents';
import type { CompletedOrder, EyewearProduct } from '@/types/eyewear';

export interface OrderStore {
  createOrderFromCart(
    owner: CartOwner,
    input: PlaceOrderInput,
    options?: { idempotencyKey?: string; now?: Date }
  ): Promise<PlaceOrderResult>;
  listUserOrders(userId: string): Promise<CompletedOrder[]>;
  findOwnedOrder(owner: CartOwner, orderNumber: string): Promise<CompletedOrder>;
  findLastOrder(owner: CartOwner): Promise<CompletedOrder | null>;
}

function toPlainCartItem(item: ICartItem | { toObject(): ICartItem }): ICartItem {
  if (typeof (item as { toObject?: unknown }).toObject === 'function') {
    return (item as { toObject(): ICartItem }).toObject();
  }
  return item as ICartItem;
}

function isDuplicateKeyError(
  error: unknown
): { isDup: boolean; isOrderNumber: boolean; isIdempotency: boolean } {
  if (!error || typeof error !== 'object') {
    return { isDup: false, isOrderNumber: false, isIdempotency: false };
  }
  const err = error as {
    code?: number;
    keyPattern?: Record<string, unknown>;
    message?: string;
  };
  if (err.code !== 11000) {
    return { isDup: false, isOrderNumber: false, isIdempotency: false };
  }
  const keyPattern = err.keyPattern ?? {};
  const msg = err.message ?? '';
  const isOrderNumber = 'orderNumber' in keyPattern || msg.includes('orderNumber');
  const isIdempotency =
    'idempotencyKey' in keyPattern ||
    'ownerScopeKey' in keyPattern ||
    msg.includes('idempotencyKey');
  return { isDup: true, isOrderNumber, isIdempotency };
}

async function fetchProductsByObjectIds(
  objectIds: Array<Types.ObjectId | string>
): Promise<{
  dtoByObjectId: Map<string, EyewearProduct>;
  sourceIdByObjectId: Map<string, string>;
}> {
  const uniqueIds = Array.from(
    new Set(objectIds.map((id) => String(id)).filter((id) => Types.ObjectId.isValid(id)))
  ).map((id) => new Types.ObjectId(id));

  const dtoByObjectId = new Map<string, EyewearProduct>();
  const sourceIdByObjectId = new Map<string, string>();
  if (uniqueIds.length === 0) {
    return { dtoByObjectId, sourceIdByObjectId };
  }

  const docs = await ProductModel.find({ _id: { $in: uniqueIds } }).lean();
  for (const doc of docs) {
    const rec = doc as unknown as ProductRecord;
    const key = String(rec._id);
    dtoByObjectId.set(key, toProductDto(rec));
    sourceIdByObjectId.set(key, rec.sourceId || key);
  }
  return { dtoByObjectId, sourceIdByObjectId };
}

async function hydrateOrdersToDto(orders: Array<IOrder & { _id?: Types.ObjectId }>): Promise<CompletedOrder[]> {
  if (orders.length === 0) return [];
  const allProductIds = orders.flatMap((o) => o.items.map((i) => i.productId));
  const { sourceIdByObjectId } = await fetchProductsByObjectIds(allProductIds);
  return orders.map((order) =>
    toOrderDto(order, { productIdByObjectId: sourceIdByObjectId })
  );
}

interface DecrementedStockRecord {
  entry: StockDeductionPlanEntry;
  productPublicId: string;
  slug?: string;
  sku: string;
  stockTracking: 'pooled' | 'variant';
  previousStock: number;
  newStock: number;
  totalStock: number;
  variantStocks?: Array<{ id: string; stock: number }>;
  lowStockThreshold: number;
}

async function rollbackStockAndPromo(params: {
  decremented: StockDeductionPlanEntry[];
  incrementedPromoCode: string | null;
  orderNumber?: string;
}): Promise<void> {
  const { decremented, incrementedPromoCode, orderNumber } = params;

  for (const entry of decremented) {
    try {
      const restored = await ProductModel.findOneAndUpdate(
        entry.swatchId
          ? {
              _id: entry.productObjectId,
              swatches: { $elemMatch: { id: entry.swatchId } },
            }
          : { _id: entry.productObjectId },
        entry.swatchId
          ? { $inc: { stock: entry.qty, 'swatches.$.stock': entry.qty } }
          : { $inc: { stock: entry.qty } },
        { new: true }
      ).lean();

      if (restored && orderNumber) {
        try {
          const restoredSwatch = entry.swatchId
            ? restored.swatches?.find((sw) => sw.id === entry.swatchId)
            : undefined;
          const newStock =
            entry.swatchId && typeof restoredSwatch?.stock === 'number'
              ? restoredSwatch.stock
              : restored.stock ?? entry.qty;
          const movementSku = resolveVariantSku(
            restored.sku || 'UNKNOWN',
            restoredSwatch
          );
          await StockMovementModel.create({
            productId: entry.productObjectId,
            productPublicId: restored.sourceId || String(entry.productObjectId),
            productName: entry.productName,
            sku: movementSku,
            ...(entry.swatchId ? { swatchId: entry.swatchId } : {}),
            ...(entry.swatchName ? { swatchName: entry.swatchName } : {}),
            type: 'order_rollback',
            delta: entry.qty,
            previousStock: Math.max(0, newStock - entry.qty),
            newStock,
            reason: `Order rollback (${orderNumber})`,
            orderNumber,
            createdAt: new Date(),
          });
        } catch {
          // Best-effort ledger logging must not break rollback
        }
      }
    } catch {
      // Best-effort compensating rollback
    }
  }

  if (incrementedPromoCode) {
    try {
      await PromotionModel.updateOne(
        { code: incrementedPromoCode, usageCount: { $gt: 0 } },
        { $inc: { usageCount: -1 } }
      );
    } catch {
      // Best-effort compensating rollback
    }
  }
}

export const mongoOrderStore: OrderStore = {
  async createOrderFromCart(owner, input, options) {
    await connectToDatabase();
    const now = options?.now ?? new Date();
    const ownerScopeKey = resolveOwnerScopeKey(owner);
    const idempotencyKey = options?.idempotencyKey;

    const ownerCartQuery =
      owner.type === 'user'
        ? { userId: new Types.ObjectId(owner.userId) }
        : { guestSessionId: owner.guestSessionId };

    const checkExistingIdempotentOrder = async (): Promise<PlaceOrderResult | null> => {
      if (!idempotencyKey) return null;
      const existing = await OrderModel.findOne({
        ownerScopeKey,
        idempotencyKey,
      }).lean();
      if (!existing) return null;

      const typedExisting = existing as unknown as IOrder & { _id?: Types.ObjectId };
      const existingPromo = typedExisting.pricing.promoCode ?? null;
      const existingIsAuto = Boolean(existingPromo && existingPromo.startsWith('AUTO_'));
      const submittedPromoRaw =
        input.promoCode !== undefined
          ? (input.promoCode === null || input.promoCode.trim() === '') && existingIsAuto
            ? existingPromo
            : input.promoCode
          : existingPromo;
      const submittedPromoNormalized = submittedPromoRaw?.trim()
        ? normalizePromoCode(submittedPromoRaw)
        : null;

      const incomingFingerprint = computeCheckoutInputFingerprint(
        ownerScopeKey,
        input,
        submittedPromoNormalized
      );

      if (
        typedExisting.requestFingerprint &&
        typedExisting.requestFingerprint !== incomingFingerprint
      ) {
        throw new ApiError(
          'This idempotency key has already been used for a different order request.',
          409
        );
      }

      const [dto] = await hydrateOrdersToDto([typedExisting]);
      return { order: dto, idempotentReplay: true };
    };

    // Fast path idempotency replay check (works even after the first request cleared the cart)
    const preExisting = await checkExistingIdempotentOrder();
    if (preExisting) {
      return preExisting;
    }

    const cartDoc = await CartModel.findOne(ownerCartQuery).lean();
    if (!cartDoc || !Array.isArray(cartDoc.items) || cartDoc.items.length === 0) {
      throw new ApiError('Your shopping bag is empty.', 400);
    }

    const cartItems = cartDoc.items.map(toPlainCartItem);
    const { dtoByObjectId, sourceIdByObjectId } = await fetchProductsByObjectIds(
      cartItems.map((i) => i.productId)
    );

    const rawPromo =
      input.promoCode !== undefined ? input.promoCode : cartDoc.promoCode ?? null;
    const trimmedPromo = rawPromo?.trim() || '';
    const normalizedPromo = trimmedPromo ? normalizePromoCode(trimmedPromo) : null;

    let promoRecord: PromotionRecord | null = null;
    let automaticPromotions: PromotionRecord[] = [];
    if (normalizedPromo) {
      const promoDoc = await PromotionModel.findOne({ code: normalizedPromo }).lean();
      if (promoDoc) {
        promoRecord = mapPromotionDocToRecord(
          promoDoc as unknown as IPromotion & { _id?: Types.ObjectId }
        );
      }
    } else {
      const autoDocs = await PromotionModel.find({
        promotionType: 'automatic',
        isActive: true,
        isArchived: { $ne: true },
        startsAt: { $lte: now },
        endsAt: { $gte: now },
      })
        .sort({ priority: -1, code: 1 })
        .lean();
      automaticPromotions = autoDocs.map((doc) =>
        mapPromotionDocToRecord(doc as unknown as IPromotion & { _id?: Types.ObjectId })
      );
    }

    const needsFirstOrderCheck = Boolean(
      promoRecord?.firstOrderOnly || automaticPromotions.some((p) => p.firstOrderOnly)
    );
    const hasPriorOrder =
      owner.type === 'user' && needsFirstOrderCheck
        ? Boolean(
            await OrderModel.exists({
              userId: new Types.ObjectId(owner.userId),
              status: { $ne: 'Cancelled' },
            })
          )
        : false;

    const catalog = await loadCustomizationCatalog();
    const snapshot = computeOrderSnapshot({
      owner,
      cartItems,
      cartPromoCode: cartDoc.promoCode ?? null,
      productsByObjectId: dtoByObjectId,
      sourceIdByObjectId,
      promoRecord,
      automaticPromotions,
      hasPriorOrder,
      input,
      catalog,
      now,
    });

    const requestFingerprint = computeCheckoutInputFingerprint(
      ownerScopeKey,
      input,
      snapshot.appliedPromotionCode
    );

    // Atomically decrement product stock in deterministic productId order
    const decremented: StockDeductionPlanEntry[] = [];
    const decrementedRecords: DecrementedStockRecord[] = [];
    const latestStockByProductId = new Map<
      string,
      { totalStock: number; variantStocks?: Array<{ id: string; stock: number }> }
    >();
    let incrementedPromoCode: string | null = null;

    try {
      for (const entry of snapshot.stockDeductions) {
        const perColour = Boolean(entry.swatchId);
        const updatedProduct = await ProductModel.findOneAndUpdate(
          perColour
            ? {
                _id: entry.productObjectId,
                status: 'active',
                stock: { $gte: entry.qty },
                swatches: {
                  $elemMatch: { id: entry.swatchId, stock: { $gte: entry.qty } },
                },
              }
            : {
                _id: entry.productObjectId,
                status: 'active',
                stock: { $gte: entry.qty },
              },
          perColour
            ? { $inc: { stock: -entry.qty, 'swatches.$.stock': -entry.qty } }
            : { $inc: { stock: -entry.qty } },
          { new: true }
        ).lean();

        if (!updatedProduct) {
          const latestDoc = await ProductModel.findById(entry.productObjectId)
            .select('name status stock swatches.id swatches.name swatches.stock')
            .lean();
          const latestSwatch = entry.swatchId
            ? latestDoc?.swatches?.find((sw) => sw.id === entry.swatchId)
            : undefined;
          const remaining = entry.swatchId
            ? Math.max(0, latestSwatch?.stock ?? 0)
            : Math.max(0, latestDoc?.stock ?? 0);
          const colourSuffix = entry.swatchName
            ? ` (${entry.swatchName})`
            : '';
          const msg =
            !latestDoc || latestDoc.status !== 'active'
              ? `${entry.productName} is no longer available for purchase.`
              : remaining === 0
              ? `${entry.productName}${colourSuffix} is out of stock and cannot be ordered.`
              : `Only ${remaining} unit${
                  remaining === 1 ? '' : 's'
                } of ${entry.productName}${colourSuffix} available (requested ${entry.qty}).`;
          throw new ApiError(msg, 409);
        }

        decremented.push(entry);
        const updatedSwatch = entry.swatchId
          ? updatedProduct.swatches?.find((sw) => sw.id === entry.swatchId)
          : undefined;
        const newStock =
          entry.swatchId && typeof updatedSwatch?.stock === 'number'
            ? updatedSwatch.stock
            : updatedProduct.stock ?? 0;
        const movementSku = resolveVariantSku(
          updatedProduct.sku || 'UNKNOWN',
          updatedSwatch
        );
        const variantStocks =
          entry.swatchId && Array.isArray(updatedProduct.swatches)
            ? updatedProduct.swatches
                .filter((sw) => typeof sw.stock === 'number')
                .map((sw) => ({ id: sw.id, stock: sw.stock as number }))
            : undefined;
        const finalTotalStock = updatedProduct.stock ?? newStock;
        latestStockByProductId.set(String(entry.productObjectId), {
          totalStock: finalTotalStock,
          ...(variantStocks ? { variantStocks } : {}),
        });
        decrementedRecords.push({
          entry,
          productPublicId: updatedProduct.sourceId || String(entry.productObjectId),
          ...(updatedProduct.slug ? { slug: updatedProduct.slug } : {}),
          sku: movementSku,
          stockTracking: entry.swatchId ? 'variant' : 'pooled',
          previousStock: newStock + entry.qty,
          newStock,
          totalStock: finalTotalStock,
          ...(variantStocks ? { variantStocks } : {}),
          lowStockThreshold:
            typeof updatedProduct.lowStockThreshold === 'number'
              ? updatedProduct.lowStockThreshold
              : DEFAULT_LOW_STOCK_THRESHOLD,
        });
      }

      // Atomically increment promotion usage inside active-window + cap guard (coupon or automatic)
      const appliedPromoRecord =
        promoRecord && promoRecord.code === snapshot.appliedPromotionCode
          ? promoRecord
          : automaticPromotions.find((p) => p.code === snapshot.appliedPromotionCode) ?? null;
      if (
        snapshot.appliedPromotionCode &&
        snapshot.requiresPromoUsageIncrement &&
        appliedPromoRecord
      ) {
        const isCapped = typeof appliedPromoRecord.maxRedemptions === 'number';
        const updatedPromo = await PromotionModel.findOneAndUpdate(
          {
            code: snapshot.appliedPromotionCode,
            isActive: true,
            isArchived: { $ne: true },
            startsAt: { $lte: now },
            endsAt: { $gte: now },
            ...(isCapped
              ? { usageCount: { $lt: appliedPromoRecord.maxRedemptions } }
              : {}),
          },
          { $inc: { usageCount: 1 } },
          { new: true }
        ).lean();

        if (!updatedPromo) {
          throw new ApiError(
            isCapped
              ? PROMO_ERROR_MESSAGES.REDEMPTION_CAP_REACHED
              : PROMO_ERROR_MESSAGES.INVALID_OR_EXPIRED,
            409
          );
        }
        incrementedPromoCode = snapshot.appliedPromotionCode;
      }

      // Insert Order with unique collision-free orderNumber & atomic idempotency guard
      let createdOrder: (IOrder & { _id?: Types.ObjectId }) | null = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        const orderNumber = generateOrderNumber();
        try {
          const createdDoc = await OrderModel.create({
            orderNumber,
            userId: owner.type === 'user' ? new Types.ObjectId(owner.userId) : null,
            ...(owner.type === 'guest' ? { guestSessionId: owner.guestSessionId } : {}),
            ownerScopeKey,
            ...(idempotencyKey ? { idempotencyKey } : {}),
            requestFingerprint,
            contact: {
              email: input.contact.email.trim().toLowerCase(),
              firstName: input.contact.firstName.trim(),
              lastName: input.contact.lastName.trim(),
              phone: input.contact.phone.trim(),
            },
            shippingAddress: {
              recipientName: `${input.contact.firstName.trim()} ${input.contact.lastName.trim()}`.trim(),
              phone: input.contact.phone.trim(),
              country: input.shippingAddress.country.trim(),
              street: input.shippingAddress.street.trim(),
              apartment: input.shippingAddress.apartment.trim(),
              city: input.shippingAddress.city.trim(),
              state: input.shippingAddress.state.trim(),
              zipCode: input.shippingAddress.zipCode.trim(),
            },
            billingAddress: snapshot.billingAddress,
            shippingMethod: snapshot.shippingMethod,
            paymentSummary: snapshot.paymentSummary,
            status: 'Confirmed',
            statusHistory: [
              {
                status: 'Confirmed',
                timestamp: snapshot.placedAt,
                note: 'Order created (demo payment pending)',
              },
            ],
            pricing: snapshot.pricing,
            items: snapshot.items,
            placedAt: snapshot.placedAt,
          });

          createdOrder = createdDoc.toObject() as unknown as IOrder & {
            _id?: Types.ObjectId;
          };
          break;
        } catch (createError) {
          const dup = isDuplicateKeyError(createError);
          if (dup.isDup && dup.isIdempotency && idempotencyKey) {
            await rollbackStockAndPromo({ decremented, incrementedPromoCode });
            const replay = await checkExistingIdempotentOrder();
            if (replay) return replay;
            throw new ApiError('Duplicate order submission detected.', 409);
          }
          if (dup.isDup && dup.isOrderNumber && attempt < 4) {
            continue;
          }
          throw createError;
        }
      }

      if (!createdOrder) {
        throw new ApiError('Unable to allocate a unique order number. Please retry.', 500);
      }

      // Clear purchased cart items and promo code before emitting best-effort alerts/realtime events,
      // so a cart-clear failure triggering rollback can never broadcast a phantom stock update.
      await CartModel.updateOne(ownerCartQuery, {
        $set: { items: [] },
        $unset: { promoCode: '' },
      });

      // Record immutable stock movement ledger entries (best-effort so order placement never fails)
      if (decrementedRecords.length > 0) {
        try {
          await StockMovementModel.insertMany(
            decrementedRecords.map((rec) => ({
              productId: rec.entry.productObjectId,
              productPublicId: rec.productPublicId,
              productName: rec.entry.productName,
              sku: rec.sku,
              ...(rec.entry.swatchId ? { swatchId: rec.entry.swatchId } : {}),
              ...(rec.entry.swatchName ? { swatchName: rec.entry.swatchName } : {}),
              type: 'order_deduction' as const,
              delta: -rec.entry.qty,
              previousStock: rec.previousStock,
              newStock: rec.newStock,
              reason: `Order placed (${createdOrder!.orderNumber})`,
              orderNumber: createdOrder!.orderNumber,
              actorId:
                owner.type === 'user' && Types.ObjectId.isValid(owner.userId)
                  ? new Types.ObjectId(owner.userId)
                  : null,
              actorEmail: input.contact.email.trim().toLowerCase(),
              actorName: `${input.contact.firstName.trim()} ${input.contact.lastName.trim()}`.trim(),
              createdAt: snapshot.placedAt,
            }))
          );
        } catch {
          // Best-effort ledger write
        }

        // Best-effort low-stock crossing alerts & live inventory sync (never break completed orders).
        for (const rec of decrementedRecords) {
          const alert = buildLowStockCrossingNotification({
            productId: rec.productPublicId,
            productName: rec.entry.productName,
            sku: rec.sku,
            previousStock: rec.previousStock,
            newStock: rec.newStock,
            threshold: rec.lowStockThreshold,
            swatchId: rec.entry.swatchId,
            swatchName: rec.entry.swatchName,
            eventKey: `order:${createdOrder!.orderNumber}`,
            createdAt: snapshot.placedAt,
          });
          if (alert) {
            try {
              await emitAdminNotification(alert);
            } catch {
              // Best-effort notification emit
            }
          }

          try {
            const finalSnapshot = latestStockByProductId.get(
              String(rec.entry.productObjectId)
            );
            await publishInventoryUpdated({
              productId: rec.productPublicId,
              slug: rec.slug,
              sku: rec.sku,
              stockTracking: rec.stockTracking,
              swatchId: rec.entry.swatchId,
              swatchName: rec.entry.swatchName,
              availableStock: rec.newStock,
              totalStock: finalSnapshot?.totalStock ?? rec.totalStock,
              variantStocks: finalSnapshot?.variantStocks ?? rec.variantStocks,
              reason: 'order_deduction',
              updatedAt: snapshot.placedAt,
              eventKey: `order-deduct:${createdOrder!.orderNumber}:${rec.productPublicId}:${rec.entry.swatchId ?? 'pooled'}`,
            });
          } catch {
            // Best-effort real-time inventory sync
          }
        }
      }

      const dto = toOrderDto(createdOrder, {
        productIdByObjectId: sourceIdByObjectId,
      });
      return { order: dto, idempotentReplay: false };
    } catch (err) {
      await rollbackStockAndPromo({ decremented, incrementedPromoCode });
      throw err;
    }
  },

  async listUserOrders(userId) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new ApiError('Authentication required.', 401);
    }
    await connectToDatabase();
    const docs = await OrderModel.find({ userId: new Types.ObjectId(userId) })
      .sort({ placedAt: -1, createdAt: -1 })
      .lean();
    return hydrateOrdersToDto(
      docs as unknown as Array<IOrder & { _id?: Types.ObjectId }>
    );
  },

  async findOwnedOrder(owner, orderNumber) {
    await connectToDatabase();
    const normalized = orderNumber.replace(/^#/, '').trim().toUpperCase();
    const doc = await OrderModel.findOne({ orderNumber: normalized }).lean();
    if (!doc) {
      throw new ApiError(`Order #${normalized} not found.`, 404);
    }

    const typedDoc = doc as unknown as IOrder & { _id?: Types.ObjectId };
    assertOrderOwnership(typedDoc, owner);

    const [dto] = await hydrateOrdersToDto([typedDoc]);
    return dto;
  },

  async findLastOrder(owner) {
    await connectToDatabase();
    const query =
      owner.type === 'user'
        ? { userId: new Types.ObjectId(owner.userId) }
        : { userId: null, guestSessionId: owner.guestSessionId };

    const doc = await OrderModel.findOne(query)
      .sort({ placedAt: -1, createdAt: -1 })
      .lean();
    if (!doc) return null;

    const [dto] = await hydrateOrdersToDto([
      doc as unknown as IOrder & { _id?: Types.ObjectId },
    ]);
    return dto;
  },
};
