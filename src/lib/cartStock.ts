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
  if (liveProduct.status && liveProduct.status !== 'active') return 0;
  if (typeof liveProduct.stock === 'number') {
    return Number.isFinite(liveProduct.stock)
      ? Math.max(0, Math.floor(liveProduct.stock))
      : 0;
  }
  return DEFAULT_FALLBACK_STOCK;
}

/**
 * True when every swatch carries its own stock quantity (the all-or-nothing
 * invariant). Such products sell per colour; everything else shares one pool.
 */
export function hasVariantStock(product: EyewearProduct): boolean {
  return (
    product.swatches.length > 0 &&
    product.swatches.every((sw) => typeof sw.stock === 'number')
  );
}

/**
 * Stock available for one colour: the swatch's own quantity when the product
 * tracks per-colour stock, otherwise the shared product pool.
 */
export function resolveSwatchStock(
  product: EyewearProduct,
  swatch: FrameSwatch | undefined,
  catalogProducts?: EyewearProduct[]
): number {
  const liveProduct = catalogProducts?.find((p) => p.id === product.id) ?? product;
  if (liveProduct.status && liveProduct.status !== 'active') return 0;
  const liveSwatch = swatch
    ? liveProduct.swatches.find((s) => s.id === swatch.id) ?? swatch
    : undefined;
  if (hasVariantStock(liveProduct) && typeof liveSwatch?.stock === 'number') {
    return Math.max(0, Math.floor(liveSwatch.stock));
  }
  return resolveProductStock(liveProduct);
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

/**
 * Quantity already in the cart for the stock scope that will be checked:
 * per colour for variant-tracked products, the whole product otherwise
 * (a shared pool is drained by every colour alike).
 */
export function getCartScopeQuantity(
  cartItems: CartItem[],
  product: EyewearProduct,
  swatchId?: string
): number {
  const perColour = hasVariantStock(product) && Boolean(swatchId);
  return cartItems
    .filter(
      (ci) =>
        ci.product.id === product.id &&
        (!perColour || ci.swatch.id === swatchId)
    )
    .reduce((sum, ci) => sum + ci.quantity, 0);
}

export function getRemainingStockForProduct(
  cartItems: CartItem[],
  product: EyewearProduct,
  catalogProducts?: EyewearProduct[],
  swatch?: FrameSwatch
): number {
  const availableStock = swatch
    ? resolveSwatchStock(product, swatch, catalogProducts)
    : resolveProductStock(product, catalogProducts);
  const inCart = getCartScopeQuantity(cartItems, product, swatch?.id);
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
    quickViewOptionId?: string;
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
    quickViewOptionId,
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

  const availableStock = resolveSwatchStock(product, swatch, catalogProducts);
  if (availableStock <= 0) {
    return {
      items: prev,
      added: false,
      reason: 'out-of-stock',
      errorMessage: `${product.name} is currently out of stock.`,
    };
  }

  const currentInCart = getCartScopeQuantity(prev, product, swatch.id);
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
      (ci.customization?.configKey || ci.lensOption) === targetKey &&
      (ci.quickViewOptionId ?? undefined) === (quickViewOptionId ?? undefined)
  );

  if (existing) {
    return {
      items: prev.map((ci) =>
        ci === existing
          ? {
              ...ci,
              quantity: ci.quantity + quantity,
              unitPrice: resolvedPrice,
              ...(quickViewOptionId ? { quickViewOptionId } : {}),
            }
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
        ...(quickViewOptionId ? { quickViewOptionId } : {}),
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
    const liveProduct =
      catalogProducts?.find((p) => p.id === productId) ?? existing.product;
    const availableStock = resolveSwatchStock(
      existing.product,
      existing.swatch,
      catalogProducts
    );
    if (availableStock <= 0) {
      return {
        items: prev,
        updated: false,
        reason: 'out-of-stock',
        errorMessage: `${existing.product.name} is currently out of stock.`,
      };
    }

    const currentInCart = getCartScopeQuantity(prev, liveProduct, swatchId);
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
  const requestedByScope = new Map<
    string,
    {
      qty: number;
      fallbackProduct: EyewearProduct;
      swatch?: FrameSwatch;
      perColour: boolean;
    }
  >();

  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      errors.push(`Invalid quantity (${item.quantity}) for ${item.product.name}.`);
      continue;
    }
    const liveProduct =
      catalogProducts.find((p) => p.id === item.product.id) ?? item.product;
    const perColour = hasVariantStock(liveProduct);
    const key = perColour
      ? `${liveProduct.id}::${item.swatch.id}`
      : liveProduct.id;
    const existing = requestedByScope.get(key);
    if (existing) {
      existing.qty += item.quantity;
    } else {
      requestedByScope.set(key, {
        qty: item.quantity,
        fallbackProduct: item.product,
        swatch: item.swatch,
        perColour,
      });
    }
  }

  for (const { qty, fallbackProduct, swatch, perColour } of requestedByScope.values()) {
    const liveProduct =
      catalogProducts.find((p) => p.id === fallbackProduct.id) ?? fallbackProduct;
    const availableStock = perColour
      ? resolveSwatchStock(liveProduct, swatch, catalogProducts)
      : resolveProductStock(liveProduct, catalogProducts);
    const colourSuffix = perColour && swatch ? ` (${swatch.name})` : '';

    if (availableStock <= 0) {
      errors.push(
        `${liveProduct.name}${colourSuffix} is out of stock and cannot be ordered.`
      );
    } else if (qty > availableStock) {
      errors.push(
        `Only ${availableStock} unit${
          availableStock === 1 ? '' : 's'
        } of ${liveProduct.name}${colourSuffix} available (requested ${qty}).`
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
            ...(item.customization.engraving
              ? { engraving: { ...item.customization.engraving } }
              : {}),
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
    const productOrderItems = order.items.filter((i) => i.product.id === prod.id);
    const orderedQty = productOrderItems.reduce((sum, i) => sum + i.quantity, 0);
    if (orderedQty === 0) return prod;

    if (hasVariantStock(prod)) {
      const nextSwatches = prod.swatches.map((sw) => {
        const swatchOrderedQty = productOrderItems
          .filter((i) => i.swatch.id === sw.id)
          .reduce((sum, i) => sum + i.quantity, 0);
        if (swatchOrderedQty === 0 || typeof sw.stock !== 'number') return sw;
        return { ...sw, stock: Math.max(0, sw.stock - swatchOrderedQty) };
      });
      const nextTotal = nextSwatches.reduce(
        (sum, sw) => sum + (typeof sw.stock === 'number' ? sw.stock : 0),
        0
      );
      return { ...prod, stock: nextTotal, swatches: nextSwatches };
    }

    const currentStock = resolveProductStock(prod, catalogProducts);
    return { ...prod, stock: Math.max(0, currentStock - orderedQty) };
  });

  return {
    ok: true,
    order: enrichedOrder,
    catalogProducts: nextCatalog,
    orderHistory: [enrichedOrder, ...orderHistory],
    errors: [],
  };
}
