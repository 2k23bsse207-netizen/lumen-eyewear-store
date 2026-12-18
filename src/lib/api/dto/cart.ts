import type { Types } from 'mongoose';
import type { ICart, ICartItem } from '@/models/Cart';
import type { CartItem } from '@/types/eyewear';
import { toCustomizationDto } from '@/lib/api/dto/customization';
import { toProductDto, toSwatchDto, type ProductRecord } from '@/lib/api/dto/product';

export type CartRecord = ICart & { _id?: Types.ObjectId | string };

export interface CartDto {
  items: CartItem[];
  promoCode: string | null;
}

/**
 * Hydrates one cart line against its product. Returns `null` when the product
 * or the referenced swatch no longer exists — such lines are dropped rather
 * than rendered with fabricated data.
 */
export function toCartItemDto(
  line: ICartItem,
  product: ProductRecord
): CartItem | null {
  const swatch = product.swatches.find((s) => s.id === line.swatchId);
  if (!swatch) return null;

  return {
    ...(line._id ? { lineId: String(line._id) } : {}),
    product: toProductDto(product),
    swatch: toSwatchDto(swatch),
    quantity: line.quantity,
    lensOption: line.lensOption,
    ...(line.unitPrice !== undefined ? { unitPrice: line.unitPrice } : {}),
    ...(line.customization
      ? { customization: toCustomizationDto(line.customization) }
      : {}),
  };
}

/**
 * Cart model -> frontend cart payload. `productsById` is keyed by the stored
 * product `_id`; lines whose product is missing are dropped.
 */
export function toCartDto(
  cart: CartRecord,
  productsById: Map<string, ProductRecord>
): CartDto {
  const items = cart.items
    .map((line) => {
      const product = productsById.get(String(line.productId));
      return product ? toCartItemDto(line, product) : null;
    })
    .filter((item): item is CartItem => item !== null);

  return { items, promoCode: cart.promoCode ?? null };
}
