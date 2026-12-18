import type { Types } from 'mongoose';
import type { IOrder, IOrderItemSnapshot } from '@/models/Order';
import type {
  CartItem,
  CompletedOrder,
  EyewearProduct,
} from '@/types/eyewear';
import { toCustomizationDto } from '@/lib/api/dto/customization';
import { formatOrderDate } from '@/lib/api/dto/format';
import { toSwatchDto } from '@/lib/api/dto/product';
import { toOrderStatusLabel } from '@/lib/orderStatus';

export type OrderRecord = IOrder & { _id?: Types.ObjectId | string };

export interface OrderDtoOptions {
  /** Maps stored product `_id`s to D1-compatible `sourceId`s (legacy `prod-*`). */
  productIdByObjectId?: Map<string, string>;
}

/**
 * Order snapshot -> `EyewearProduct` for cart/order line rendering. The
 * snapshot predates live catalog stats, so display-only fields the snapshot
 * does not carry (`rating`, `reviewCount`, `description`, `deliveryNote`,
 * `categoryTags`, `features`) fall back to neutral values — never fabricated
 * ratings or copy.
 */
function snapshotToProduct(
  item: IOrderItemSnapshot,
  options: OrderDtoOptions
): EyewearProduct {
  const snapshot = item.productSnapshot;
  return {
    id: options.productIdByObjectId?.get(String(item.productId)) ?? snapshot.productId,
    slug: snapshot.slug,
    sku: snapshot.sku,
    name: snapshot.name,
    brandLine: snapshot.brandLine,
    price: snapshot.basePrice,
    rating: 0,
    reviewCount: '0',
    deliveryNote: '',
    shape: snapshot.shape,
    ...(snapshot.lensType ? { lensType: snapshot.lensType } : {}),
    categoryTags: [],
    swatches: [toSwatchDto(item.swatchSnapshot)],
    description: '',
    features: [],
    specifications: { ...snapshot.specifications },
    ...(snapshot.imageUrl ? { imageUrl: snapshot.imageUrl } : {}),
  };
}

function toOrderItemDto(
  item: IOrderItemSnapshot,
  options: OrderDtoOptions
): CartItem {
  return {
    product: snapshotToProduct(item, options),
    swatch: toSwatchDto(item.swatchSnapshot),
    quantity: item.quantity,
    lensOption: item.lensOption,
    ...(item.unitPrice !== undefined ? { unitPrice: item.unitPrice } : {}),
    ...(item.customization
      ? { customization: toCustomizationDto(item.customization) }
      : {}),
  };
}

/**
 * Order model -> `CompletedOrder`: canonical status -> display label (D2),
 * ISO `placedAt` -> display string, snapshot address/items reshaped to the
 * frontend types. Payment internals (`status`, `transactionRef`) and address
 * extras (`label`, `recipientName`, `phone`) are intentionally dropped.
 */
export function toOrderDto(
  order: OrderRecord,
  options: OrderDtoOptions = {}
): CompletedOrder {
  const statusHistory = Array.isArray(order.statusHistory)
    ? order.statusHistory.map((entry) => ({
        status: toOrderStatusLabel(entry.status),
        timestamp: formatOrderDate(new Date(entry.timestamp)),
        ...(entry.note ? { note: entry.note } : {}),
      }))
    : undefined;

  return {
    orderNumber: order.orderNumber,
    userId: order.userId ? String(order.userId) : null,
    placedAt: formatOrderDate(new Date(order.placedAt)),
    status: toOrderStatusLabel(order.status),
    paymentStatus: order.paymentSummary.status,
    ...(statusHistory && statusHistory.length > 0 ? { statusHistory } : {}),
    items: order.items.map((item) => toOrderItemDto(item, options)),
    contact: {
      email: order.contact.email,
      firstName: order.contact.firstName,
      lastName: order.contact.lastName,
      phone: order.contact.phone,
    },
    address: {
      country: order.shippingAddress.country,
      street: order.shippingAddress.street,
      apartment: order.shippingAddress.apartment,
      city: order.shippingAddress.city,
      state: order.shippingAddress.state,
      zipCode: order.shippingAddress.zipCode,
    },
    shippingMethod: { ...order.shippingMethod },
    paymentSummary: {
      method: order.paymentSummary.method,
      label: order.paymentSummary.label,
      ...(order.paymentSummary.cardLast4
        ? { cardLast4: order.paymentSummary.cardLast4 }
        : {}),
      ...(order.paymentSummary.cardBrand
        ? { cardBrand: order.paymentSummary.cardBrand }
        : {}),
    },
    pricing: { ...order.pricing },
  };
}
