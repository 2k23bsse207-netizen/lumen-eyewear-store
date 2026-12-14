import type {
  CartItem,
  CompletedOrder,
  EyewearProduct,
  FrameSwatch,
  LensCustomizationSummary,
} from '@/types/eyewear';
import { roundCurrency } from '@/lib/quickViewPricing';

const DEFAULT_FALLBACK_STOCK = 25;

export function resolveProductStock(
  product: EyewearProduct,
  catalogProducts?: EyewearProduct[]
): number {
  const liveProduct = catalogProducts?.find((p) => p.id === product.id) ?? product;
  if (liveProduct.status === 'inactive') return 0;
  if (typeof liveProduct.stock === 'number') {
    return Number.isFinite(liveProduct.stock)
      ? Math.max(0, Math.floor(liveProduct.stock))
      : 0;
  }
  return DEFAULT_FALLBACK_STOCK;
}

export function isProductOutOfStock(
  product: EyewearProduct,
  catalogProducts?: EyewearProduct[]
): boolean {
  return resolveProductStock(product, catalogProducts) <= 0;
}

export function isValidPurchaseQuantity(
  quantity: number,
  availableStock: number
): boolean {
  return (
    Number.isInteger(quantity) &&
    quantity >= 1 &&
    availableStock > 0 &&
    quantity <= availableStock
  );
}

export function getCartProductQuantity(
  cartItems: CartItem[],
  productId: string
): number {
  return cartItems
    .filter((ci) => ci.product.id === productId)
    .reduce((sum, ci) => sum + ci.quantity, 0);
}

export function getRemainingStockForProduct(
  cartItems: CartItem[],
  product: EyewearProduct,
  catalogProducts?: EyewearProduct[]
): number {
  const availableStock = resolveProductStock(product, catalogProducts);
  const inCart = getCartProductQuantity(cartItems, product.id);
  return Math.max(0, availableStock - inCart);
}

export interface AddToCartStateResult {
  items: CartItem[];
  added: boolean;
  reason?: 'invalid-quantity' | 'out-of-stock' | 'exceeds-stock';
  errorMessage?: string;
}

export function applyAddToCartState(
  prev: CartItem[],
  params: {
    product: EyewearProduct;
    swatch: FrameSwatch;
    lensOption?: string;
    quantity?: number;
    unitPrice?: number;
    customization?: LensCustomizationSummary;
    catalogProducts?: EyewearProduct[];
  }
): AddToCartStateResult {
  const {
    product,
    swatch,
    lensOption = 'Standard Clear (Included)',
    quantity = 1,
    unitPrice,
    customization,
    catalogProducts,
  } = params;

  if (!Number.isInteger(quantity) || quantity <= 0) {
    return {
      items: prev,
      added: false,
      reason: 'invalid-quantity',
      errorMessage: 'Please select a valid quantity of at least 1.',
    };
  }

  const availableStock = resolveProductStock(product, catalogProducts);
  if (availableStock <= 0) {
    return {
      items: prev,
      added: false,
      reason: 'out-of-stock',
      errorMessage: `${product.name} is currently out of stock.`,
    };
  }

  const currentInCart = getCartProductQuantity(prev, product.id);
  const remaining = Math.max(0, availableStock - currentInCart);
  if (currentInCart + quantity > availableStock) {
    return {
      items: prev,
      added: false,
      reason: 'exceeds-stock',
      errorMessage:
        remaining === 0
          ? `You already have all ${availableStock} available ${product.name} frame${
              availableStock === 1 ? '' : 's'
            } in your bag.`
          : `Only ${remaining} more ${product.name} available (${availableStock} in stock).`,
    };
  }

  const resolvedPrice = roundCurrency(unitPrice ?? product.price);
  const targetKey = customization?.configKey || lensOption;

  const existing = prev.find(
    (ci) =>
      ci.product.id === product.id &&
      ci.swatch.id === swatch.id &&
      (ci.customization?.configKey || ci.lensOption) === targetKey
  );

  if (existing) {
    return {
      items: prev.map((ci) =>
        ci === existing
          ? { ...ci, quantity: ci.quantity + quantity, unitPrice: resolvedPrice }
          : ci
      ),
      added: true,
    };
  }

  return {
    items: [
      ...prev,
      {
        product,
        swatch,
        quantity,
        lensOption,
        unitPrice: resolvedPrice,
        customization,
      },
    ],
    added: true,
  };
}

export interface UpdateCartQtyStateResult {
  items: CartItem[];
  updated: boolean;
  reason?: 'not-found' | 'invalid-delta' | 'out-of-stock' | 'exceeds-stock';
  errorMessage?: string;
}

export function applyUpdateCartQtyState(
  prev: CartItem[],
  params: {
    productId: string;
    swatchId: string;
    configKeyOrLensOption: string;
    delta: number;
    catalogProducts?: EyewearProduct[];
  }
): UpdateCartQtyStateResult {
  const { productId, swatchId, configKeyOrLensOption, delta, catalogProducts } = params;

  if (!Number.isInteger(delta) || delta === 0) {
    return { items: prev, updated: false, reason: 'invalid-delta' };
  }

  const existing = prev.find(
    (ci) =>
      ci.product.id === productId &&
      ci.swatch.id === swatchId &&
      (ci.customization?.configKey || ci.lensOption) === configKeyOrLensOption
  );

  if (!existing) {
    return { items: prev, updated: false, reason: 'not-found' };
  }

  if (delta > 0) {
    const availableStock = resolveProductStock(existing.product, catalogProducts);
    if (availableStock <= 0) {
      return {
        items: prev,
        updated: false,
        reason: 'out-of-stock',
        errorMessage: `${existing.product.name} is currently out of stock.`,
      };
    }

    const currentInCart = getCartProductQuantity(prev, productId);
    if (currentInCart + delta > availableStock) {
      return {
        items: prev,
        updated: false,
        reason: 'exceeds-stock',
        errorMessage: `Only ${availableStock} ${existing.product.name} available in stock.`,
      };
    }
  }

  const nextItems = prev
    .map((ci) =>
      ci === existing ? { ...ci, quantity: ci.quantity + delta } : ci
    )
    .filter((ci) => ci.quantity > 0);

  return { items: nextItems, updated: true };
}

export interface OrderStockValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateOrderStock(
  items: CartItem[],
  catalogProducts: EyewearProduct[]
): OrderStockValidationResult {
  if (items.length === 0) {
    return { valid: false, errors: ['Your shopping bag is empty.'] };
  }

  const errors: string[] = [];
  const requestedByProduct = new Map<
    string,
    { qty: number; fallbackProduct: EyewearProduct }
  >();

  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      errors.push(`Invalid quantity (${item.quantity}) for ${item.product.name}.`);
      continue;
    }
    const existing = requestedByProduct.get(item.product.id);
    if (existing) {
      existing.qty += item.quantity;
    } else {
      requestedByProduct.set(item.product.id, {
        qty: item.quantity,
        fallbackProduct: item.product,
      });
    }
  }

  for (const [productId, { qty, fallbackProduct }] of requestedByProduct.entries()) {
    const liveProduct =
      catalogProducts.find((p) => p.id === productId) ?? fallbackProduct;
    const availableStock = resolveProductStock(liveProduct, catalogProducts);

    if (availableStock <= 0) {
      errors.push(`${liveProduct.name} is out of stock and cannot be ordered.`);
    } else if (qty > availableStock) {
      errors.push(
        `Only ${availableStock} unit${
          availableStock === 1 ? '' : 's'
        } of ${liveProduct.name} available (requested ${qty}).`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

export interface PlaceOrderStateResult {
  ok: boolean;
  order: CompletedOrder | null;
  catalogProducts: EyewearProduct[];
  orderHistory: CompletedOrder[];
  errors: string[];
  errorMessage?: string;
}

export function applyPlaceOrderState(params: {
  order: CompletedOrder;
  catalogProducts: EyewearProduct[];
  orderHistory: CompletedOrder[];
}): PlaceOrderStateResult {
  const { order, catalogProducts, orderHistory } = params;
  const validation = validateOrderStock(order.items, catalogProducts);

  if (!validation.valid) {
    return {
      ok: false,
      order: null,
      catalogProducts,
      orderHistory,
      errors: validation.errors,
      errorMessage: validation.errors[0],
    };
  }

  const enrichedOrder: CompletedOrder = {
    ...order,
    items: order.items.map((item) => ({
      ...item,
      customization: item.customization
        ? {
            ...item.customization,
            enhancementsSummary: [...item.customization.enhancementsSummary],
            breakdown: item.customization.breakdown.map((b) => ({ ...b })),
            prescriptionData: item.customization.prescriptionData
              ? {
                  ...item.customization.prescriptionData,
                  od: { ...item.customization.prescriptionData.od },
                  os: { ...item.customization.prescriptionData.os },
                }
              : undefined,
          }
        : undefined,
    })),
    status: order.status || 'Confirmed (Demo)',
  };

  const nextCatalog = catalogProducts.map((prod) => {
    const orderedQty = order.items
      .filter((i) => i.product.id === prod.id)
      .reduce((sum, i) => sum + i.quantity, 0);
    if (orderedQty === 0) return prod;
    const currentStock = resolveProductStock(prod, catalogProducts);
    return { ...prod, stock: currentStock - orderedQty };
  });

  return {
    ok: true,
    order: enrichedOrder,
    catalogProducts: nextCatalog,
    orderHistory: [enrichedOrder, ...orderHistory],
    errors: [],
  };
}
