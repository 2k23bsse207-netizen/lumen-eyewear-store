import { createHash, randomInt } from 'crypto';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { ApiError } from '@/lib/api/response';
import {
  computeStoredLineUnitPrice,
  toStoredCustomization,
  validatePrescriptionAgainstCatalog,
} from '@/lib/api/cartService';
import type { CustomizationCatalog } from '@/lib/api/customizationResolver';
import { toOrderDto, type OrderDtoOptions } from '@/lib/api/dto/order';
import { toSwatchDto } from '@/lib/api/dto/product';
import {
  evaluatePromotion,
  normalizePromoCode,
  resolveServerCustomizationPricing,
  resolveServerCustomizationPricingWithCatalog,
  selectBestAutomaticPromotion,
  type EligiblePromoLine,
  type PromotionRecord,
} from '@/lib/api/promoPricing';
import { hasVariantStock, resolveProductStock, resolveSwatchStock } from '@/lib/cartStock';
import { getShippingPrice, SHIPPING_METHODS } from '@/lib/checkout';
import { resolveProductCoverImage, resolveProductDisplayImage } from '@/lib/productMedia';
import { roundCurrency } from '@/lib/quickViewPricing';
import type { CartOwner } from '@/lib/cartShared';
import type { PlaceOrderInput, PlaceOrderPaymentInput } from '@/lib/orderShared';
import type { ICartItem } from '@/models/Cart';
import type {
  IOrder,
  IOrderBillingAddressSnapshot,
  IOrderItemSnapshot,
  IOrderSwatchSnapshot,
} from '@/models/Order';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';

/**
 * Compact variant snapshot for new orders: omits full swatch image galleries,
 * stock counts, and internal storage keys while preserving order display data.
 */
export function toOrderSwatchSnapshot(swatch: FrameSwatch): IOrderSwatchSnapshot {
  const dto = toSwatchDto(swatch);
  return {
    id: dto.id,
    name: dto.name,
    hex: dto.hex,
    ...(dto.secondaryHex ? { secondaryHex: dto.secondaryHex } : {}),
    ...(dto.pattern ? { pattern: dto.pattern } : {}),
    ...(dto.sku ? { sku: dto.sku } : {}),
    ...(dto.priceDelta !== undefined ? { priceDelta: dto.priceDelta } : {}),
    ...(dto.coverImageUrl ? { coverImageUrl: dto.coverImageUrl } : {}),
  };
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CARD_LAST4_REGEX = /^\d{4}$/;
const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9._:-]{8,128}$/;
const ORDER_NUMBER_PARAM_REGEX = /^[A-Z0-9-]{4,32}$/;

const orderContactSchema = z
  .object({
    email: z
      .string({ message: 'Valid email address is required.' })
      .trim()
      .max(160, 'Email address is too long.')
      .refine((v) => EMAIL_REGEX.test(v), 'Enter a valid email address for order updates.'),
    firstName: z
      .string({ message: 'First name is required.' })
      .trim()
      .min(1, 'First name is required.')
      .max(120, 'First name is too long.'),
    lastName: z
      .string({ message: 'Last name is required.' })
      .trim()
      .min(1, 'Last name is required.')
      .max(120, 'Last name is too long.'),
    phone: z
      .string({ message: 'Phone number is required.' })
      .trim()
      .max(60, 'Phone number is too long.')
      .refine(
        (v) => v.replace(/\D/g, '').length >= 7,
        'Enter a valid phone number (at least 7 digits).'
      ),
  })
  .strict();

const orderShippingAddressSchema = z
  .object({
    country: z
      .string({ message: 'Country or region is required.' })
      .trim()
      .min(1, 'Select a country or region.')
      .max(120, 'Country name is too long.'),
    street: z
      .string({ message: 'Street address is required.' })
      .trim()
      .min(1, 'Street address is required.')
      .max(200, 'Street address is too long.'),
    apartment: z.string().trim().max(120, 'Apartment is too long.').default(''),
    city: z
      .string({ message: 'City is required.' })
      .trim()
      .min(1, 'City is required.')
      .max(120, 'City is too long.'),
    state: z
      .string({ message: 'State or region is required.' })
      .trim()
      .min(1, 'State or region is required.')
      .max(120, 'State is too long.'),
    zipCode: z
      .string({ message: 'Postal or ZIP code is required.' })
      .trim()
      .min(3, 'Enter a valid postal or ZIP code.')
      .max(40, 'Postal code is too long.'),
  })
  .strict();

const orderBillingAddressSchema = z
  .object({
    sameAsShipping: z.boolean().default(true),
    recipientName: z.string().trim().max(160).optional(),
    country: z.string().trim().max(120).optional(),
    street: z.string().trim().max(200).optional(),
    apartment: z.string().trim().max(120).optional(),
    city: z.string().trim().max(120).optional(),
    state: z.string().trim().max(120).optional(),
    zipCode: z.string().trim().max(40).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (!val.sameAsShipping) {
      if (
        !val.country?.trim() ||
        !val.street?.trim() ||
        !val.city?.trim() ||
        !val.state?.trim() ||
        !val.zipCode?.trim() ||
        val.zipCode.trim().length < 3
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'Complete billing address fields when billing differs from shipping.',
        });
      }
    }
  });

const orderPaymentSchema = z
  .object({
    method: z.enum(['card', 'paypal', 'afterpay', 'fsa'], {
      message: 'Select a valid payment method.',
    }),
    cardBrand: z.string().trim().min(1).max(40).optional(),
    cardLast4: z
      .string()
      .trim()
      .regex(CARD_LAST4_REGEX, 'Card last 4 digits must be exactly 4 numeric digits.')
      .optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.method === 'card' && !val.cardLast4) {
      ctx.addIssue({
        code: 'custom',
        message: 'Card last 4 digits are required for card payment metadata.',
      });
    }
    if (val.method !== 'card' && (val.cardLast4 || val.cardBrand)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Card metadata is only valid when paying by card.',
      });
    }
  });

export const placeOrderSchema = z
  .object({
    contact: orderContactSchema,
    shippingAddress: orderShippingAddressSchema,
    billingAddress: orderBillingAddressSchema.optional(),
    shippingMethodId: z.enum(['standard', 'express'], {
      message: 'Select a valid shipping method.',
    }),
    payment: orderPaymentSchema,
    promoCode: z.string().trim().max(64, 'Promo code is too long.').nullable().optional(),
    idempotencyKey: z
      .string()
      .trim()
      .regex(
        IDEMPOTENCY_KEY_REGEX,
        'Idempotency key must be 8-128 URL-safe characters.'
      )
      .optional(),
  })
  .strict();

export function resolveOwnerScopeKey(owner: CartOwner): string {
  return owner.type === 'user'
    ? `user:${owner.userId}`
    : `guest:${owner.guestSessionId.trim()}`;
}

export function resolveIdempotencyKey(
  headerValue: string | null,
  bodyValue?: string
): string | undefined {
  const trimmedHeader = headerValue?.trim();
  const trimmedBody = bodyValue?.trim();

  if (trimmedHeader && trimmedBody && trimmedHeader !== trimmedBody) {
    throw new ApiError('Conflicting idempotency keys provided.', 400);
  }

  const resolved = trimmedHeader || trimmedBody;
  if (!resolved) return undefined;

  if (!IDEMPOTENCY_KEY_REGEX.test(resolved)) {
    throw new ApiError(
      'Idempotency key must be 8-128 alphanumeric, dash, dot, colon, or underscore characters.',
      400
    );
  }

  return resolved;
}

export function parseOrderNumberParam(raw: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    throw new ApiError('Invalid order number format.', 400);
  }
  const normalized = decoded.replace(/^#/, '').trim().toUpperCase();
  if (!normalized || !ORDER_NUMBER_PARAM_REGEX.test(normalized)) {
    throw new ApiError('Invalid order number format.', 400);
  }
  return normalized;
}

export function generateOrderNumber(): string {
  const digits = randomInt(100_000, 1_000_000);
  return `ZN-${digits}`;
}

export function computeCheckoutInputFingerprint(
  ownerScopeKey: string,
  input: PlaceOrderInput,
  effectivePromoCode: string | null
): string {
  const canonicalPayload = {
    ownerScopeKey,
    contact: {
      email: input.contact.email.trim().toLowerCase(),
      firstName: input.contact.firstName.trim(),
      lastName: input.contact.lastName.trim(),
      phone: input.contact.phone.trim(),
    },
    shippingAddress: {
      country: input.shippingAddress.country.trim(),
      street: input.shippingAddress.street.trim(),
      apartment: input.shippingAddress.apartment.trim(),
      city: input.shippingAddress.city.trim(),
      state: input.shippingAddress.state.trim(),
      zipCode: input.shippingAddress.zipCode.trim(),
    },
    billingAddress: input.billingAddress
      ? {
          sameAsShipping: input.billingAddress.sameAsShipping,
          country: input.billingAddress.country?.trim() || '',
          street: input.billingAddress.street?.trim() || '',
          city: input.billingAddress.city?.trim() || '',
          state: input.billingAddress.state?.trim() || '',
          zipCode: input.billingAddress.zipCode?.trim() || '',
        }
      : { sameAsShipping: true },
    shippingMethodId: input.shippingMethodId,
    payment: {
      method: input.payment.method,
      cardBrand: input.payment.cardBrand?.trim() || '',
      cardLast4: input.payment.cardLast4?.trim() || '',
    },
    promoCode: effectivePromoCode,
  };

  return createHash('sha256').update(JSON.stringify(canonicalPayload)).digest('hex');
}

export function buildPendingPaymentSummary(
  payment: PlaceOrderPaymentInput
): IOrder['paymentSummary'] {
  if (payment.method === 'card') {
    const safeBrand = payment.cardBrand?.trim() || 'Card';
    const last4 = payment.cardLast4?.trim();
    if (!last4 || !CARD_LAST4_REGEX.test(last4)) {
      throw new ApiError('Card last 4 digits must be valid.', 400);
    }
    return {
      method: 'card',
      status: 'pending',
      label: `${safeBrand} ending in ${last4} (Demo — Payment Pending)`,
      cardBrand: safeBrand,
      cardLast4: last4,
    };
  }

  const label =
    payment.method === 'paypal'
      ? 'PayPal Express (Demo — Payment Pending)'
      : payment.method === 'afterpay'
      ? 'Afterpay 4x Installments (Demo — Payment Pending)'
      : 'FSA / HSA Vision Benefit (Demo — Payment Pending)';

  return {
    method: payment.method,
    status: 'pending',
    label,
  };
}

export function buildBillingAddressSnapshot(
  input: PlaceOrderInput
): IOrderBillingAddressSnapshot {
  if (!input.billingAddress || input.billingAddress.sameAsShipping) {
    return { sameAsShipping: true };
  }
  return {
    sameAsShipping: false,
    ...(input.billingAddress.recipientName?.trim()
      ? { recipientName: input.billingAddress.recipientName.trim() }
      : {}),
    country: input.billingAddress.country?.trim(),
    street: input.billingAddress.street?.trim(),
    apartment: input.billingAddress.apartment?.trim() || '',
    city: input.billingAddress.city?.trim(),
    state: input.billingAddress.state?.trim(),
    zipCode: input.billingAddress.zipCode?.trim(),
  };
}

export interface StockDeductionPlanEntry {
  productObjectId: Types.ObjectId;
  productName: string;
  qty: number;
  /** Present when the product tracks stock per colour. */
  swatchId?: string;
  swatchName?: string;
}

export interface ComputedOrderSnapshot {
  items: IOrderItemSnapshot[];
  pricing: IOrder['pricing'];
  shippingMethod: IOrder['shippingMethod'];
  paymentSummary: IOrder['paymentSummary'];
  billingAddress: IOrderBillingAddressSnapshot;
  stockDeductions: StockDeductionPlanEntry[];
  appliedPromotionCode: string | null;
  requiresPromoUsageIncrement: boolean;
  effectivePromoInput: string | null;
  placedAt: Date;
}

export function computeOrderSnapshot(params: {
  owner: CartOwner;
  cartItems: ICartItem[];
  cartPromoCode?: string | null;
  productsByObjectId: Map<string, EyewearProduct>;
  sourceIdByObjectId?: Map<string, string>;
  promoRecord: PromotionRecord | null;
  automaticPromotions?: PromotionRecord[];
  hasPriorOrder: boolean;
  input: PlaceOrderInput;
  catalog?: CustomizationCatalog;
  now?: Date;
}): ComputedOrderSnapshot {
  const {
    owner,
    cartItems,
    cartPromoCode,
    productsByObjectId,
    sourceIdByObjectId,
    promoRecord,
    automaticPromotions = [],
    hasPriorOrder,
    input,
    catalog,
    now = new Date(),
  } = params;

  if (cartItems.length === 0) {
    throw new ApiError('Your shopping bag is empty.', 400);
  }

  const orderItems: IOrderItemSnapshot[] = [];
  const eligiblePromoLines: EligiblePromoLine[] = [];
  const deductionByProductId = new Map<
    string,
    {
      productObjectId: Types.ObjectId;
      productName: string;
      qty: number;
      swatchId?: string;
      swatchName?: string;
    }
  >();

  let subtotal = 0;

  for (const line of cartItems) {
    const productObjIdStr = String(line.productId);
    const product = productsByObjectId.get(productObjIdStr);
    if (!product || (product.status && product.status !== 'active')) {
      throw new ApiError(
        'One or more frames in your bag are no longer available for purchase.',
        409
      );
    }

    const swatch = product.swatches.find((s) => s.id === line.swatchId);
    if (!swatch) {
      throw new ApiError(
        `Selected frame finish for ${product.name} is no longer available.`,
        409
      );
    }

    if (catalog && line.customization?.prescriptionData) {
      validatePrescriptionAgainstCatalog(
        catalog,
        line.customization.usageId,
        line.customization.prescriptionData
      );
    }

    const customPreviewInput = line.customization
      ? {
          productId: product.id,
          swatchId: line.swatchId,
          quantity: line.quantity,
          entrySource: 'customizer' as const,
          lensOption: line.lensOption,
          customization: {
            configKey: line.customization.configKey,
            usageId: line.customization.usageId,
            lensTypeId: line.customization.lensTypeId,
            lensTypeLabel: line.customization.lensTypeLabel,
            ...(line.customization.tintColor
              ? { tintColor: line.customization.tintColor }
              : {}),
            lensIndexId: line.customization.lensIndexId,
            lensIndexLabel: line.customization.lensIndexLabel,
            coatingId: line.customization.coatingId,
            coatingLabel: line.customization.coatingLabel,
            isPolarized: line.customization.isPolarized,
            insideEngraving: line.customization.engraving?.insideEnabled,
            outsideEngraving: line.customization.engraving?.outsideEnabled,
            ...(line.customization.engraving
              ? { engraving: { ...line.customization.engraving } }
              : {}),
            extraAddOnIds: line.customization.extraAddOns,
            enhancementsSummary: line.customization.enhancementsSummary,
          },
        }
      : undefined;

    const serverCustomPricing = customPreviewInput
      ? catalog
        ? resolveServerCustomizationPricingWithCatalog(catalog, product, customPreviewInput)
        : resolveServerCustomizationPricing(product, customPreviewInput)
      : undefined;

    const unitPrice = serverCustomPricing
      ? serverCustomPricing.unitPrice
      : roundCurrency(computeStoredLineUnitPrice(product, line, catalog));
    const lineTotal = roundCurrency(unitPrice * line.quantity);
    subtotal = roundCurrency(subtotal + lineTotal);

    const aliases = [
      product.id,
      product.slug,
      productObjIdStr,
      sourceIdByObjectId?.get(productObjIdStr),
    ].filter((v): v is string => Boolean(v));
    eligiblePromoLines.push({
      productId: product.id,
      productAliases: aliases,
      swatchId: swatch.id,
      lineTotal,
    });

    // Variant-tracked products deduct per colour; pooled products share one bucket.
    const perColour = hasVariantStock(product);
    const deductionKey = perColour
      ? `${productObjIdStr}::${swatch.id}`
      : productObjIdStr;
    const existingDeduction = deductionByProductId.get(deductionKey);
    if (existingDeduction) {
      existingDeduction.qty += line.quantity;
    } else {
      deductionByProductId.set(deductionKey, {
        productObjectId: line.productId,
        productName: product.name,
        qty: line.quantity,
        ...(perColour ? { swatchId: swatch.id, swatchName: swatch.name } : {}),
      });
    }

    const storedCustomization = line.customization
      ? toStoredCustomization(
          {
            configKey: line.customization.configKey,
            usageId: line.customization.usageId,
            usageLabel: line.customization.usageLabel,
            ...(line.customization.lensTypeId
              ? { lensTypeId: line.customization.lensTypeId }
              : {}),
            lensTypeLabel: line.customization.lensTypeLabel,
            ...(line.customization.tintColor
              ? { tintColor: line.customization.tintColor }
              : {}),
            ...(line.customization.lensIndexId
              ? { lensIndexId: line.customization.lensIndexId }
              : {}),
            lensIndexLabel: line.customization.lensIndexLabel,
            ...(line.customization.coatingId
              ? { coatingId: line.customization.coatingId }
              : {}),
            coatingLabel: line.customization.coatingLabel,
            isPolarized: line.customization.isPolarized,
            ...(line.customization.engraving
              ? { engraving: line.customization.engraving }
              : {}),
            extraAddOnIds: line.customization.extraAddOns,
            prescriptionSummary: line.customization.prescriptionSummary,
            ...(line.customization.prescriptionData
              ? { prescriptionData: line.customization.prescriptionData }
              : {}),
            enhancementsSummary: line.customization.enhancementsSummary,
            breakdown: line.customization.breakdown,
          },
          serverCustomPricing
        )
      : undefined;

    const resolvedSnapshotImageUrl =
      resolveProductDisplayImage(product, swatch, { preferSwatch: true }) ??
      resolveProductCoverImage(product);

    orderItems.push({
      productId: line.productId,
      productSnapshot: {
        productId: product.id,
        slug: product.slug,
        sku: product.sku,
        name: product.name,
        brandLine: product.brandLine,
        basePrice: product.price,
        shape: product.shape,
        ...(product.lensType ? { lensType: product.lensType } : {}),
        ...(resolvedSnapshotImageUrl ? { imageUrl: resolvedSnapshotImageUrl } : {}),
        specifications: { ...product.specifications },
      },
      swatchSnapshot: toOrderSwatchSnapshot(swatch),
      quantity: line.quantity,
      unitPrice,
      lineTotal,
      entrySource: line.entrySource,
      lensOption: line.lensOption,
      ...(storedCustomization ? { customization: storedCustomization } : {}),
    });
  }

  // Validate stock sufficiency across aggregated quantities per product before deducting
  const stockDeductions = Array.from(deductionByProductId.values()).sort((a, b) =>
    String(a.productObjectId).localeCompare(String(b.productObjectId))
  );

  for (const entry of stockDeductions) {
    const product = productsByObjectId.get(String(entry.productObjectId));
    if (!product) continue;
    const entrySwatch = entry.swatchId
      ? product.swatches.find((s) => s.id === entry.swatchId)
      : undefined;
    const availableStock = entry.swatchId
      ? resolveSwatchStock(product, entrySwatch)
      : resolveProductStock(product);
    const colourSuffix = entry.swatchName ? ` (${entry.swatchName})` : '';
    if (availableStock <= 0) {
      throw new ApiError(
        `${product.name}${colourSuffix} is out of stock and cannot be ordered.`,
        409
      );
    }
    if (entry.qty > availableStock) {
      throw new ApiError(
        `Only ${availableStock} unit${
          availableStock === 1 ? '' : 's'
        } of ${product.name}${colourSuffix} available (requested ${entry.qty}).`,
        409
      );
    }
  }

  // Determine effective promo code and validate strictly on the server (never stack)
  const rawPromo =
    input.promoCode !== undefined ? input.promoCode : cartPromoCode ?? null;
  const trimmedPromo = rawPromo?.trim() || '';

  let appliedPromoCode: string | null = null;
  let discountAmount = 0;
  let requiresPromoUsageIncrement = false;
  let appliedMaxRedemptions: number | null = null;

  if (trimmedPromo.length > 0) {
    const normalized = normalizePromoCode(trimmedPromo);
    const matchedPromo =
      promoRecord && promoRecord.code === normalized ? promoRecord : null;
    const promoEval = evaluatePromotion(matchedPromo, {
      rawCode: trimmedPromo,
      subtotal,
      items: eligiblePromoLines,
      isAuthenticated: owner.type === 'user',
      hasPriorOrder,
      now,
    });

    if (!promoEval.valid || !promoEval.normalizedCode) {
      throw new ApiError(promoEval.message, 400);
    }

    appliedPromoCode = promoEval.normalizedCode;
    discountAmount = promoEval.discountAmount;
    appliedMaxRedemptions = matchedPromo?.maxRedemptions ?? null;
    requiresPromoUsageIncrement = Boolean(matchedPromo);
  } else if (automaticPromotions.length > 0) {
    const autoWinner = selectBestAutomaticPromotion(automaticPromotions, {
      subtotal,
      items: eligiblePromoLines,
      isAuthenticated: owner.type === 'user',
      hasPriorOrder,
      now,
    });
    if (autoWinner && autoWinner.result.valid && autoWinner.result.normalizedCode) {
      appliedPromoCode = autoWinner.result.normalizedCode;
      discountAmount = autoWinner.result.discountAmount;
      appliedMaxRedemptions = autoWinner.promo.maxRedemptions ?? null;
      requiresPromoUsageIncrement = true;
    }
  }
  void appliedMaxRedemptions;

  const shippingOption = SHIPPING_METHODS.find((m) => m.id === input.shippingMethodId);
  if (!shippingOption) {
    throw new ApiError('Select a valid shipping method.', 400);
  }

  const shippingCost = getShippingPrice(input.shippingMethodId, subtotal, true);
  const total = roundCurrency(Math.max(0, subtotal - discountAmount) + shippingCost);

  return {
    items: orderItems,
    pricing: {
      subtotal,
      promoCode: appliedPromoCode,
      discountAmount,
      shippingCost,
      total,
    },
    shippingMethod: {
      id: shippingOption.id,
      label: shippingOption.label,
      eta: shippingOption.eta,
      price: shippingCost,
    },
    paymentSummary: buildPendingPaymentSummary(input.payment),
    billingAddress: buildBillingAddressSnapshot(input),
    stockDeductions,
    appliedPromotionCode: appliedPromoCode,
    requiresPromoUsageIncrement,
    effectivePromoInput: appliedPromoCode,
    placedAt: now,
  };
}

export function assertOrderOwnership(
  order: Pick<IOrder, 'userId' | 'guestSessionId'>,
  owner: CartOwner
): void {
  if (owner.type === 'user') {
    const orderUserId = order.userId ? String(order.userId) : null;
    if (orderUserId !== owner.userId) {
      throw new ApiError('You do not have permission to view this order.', 403);
    }
    return;
  }

  const orderUserId = order.userId ? String(order.userId) : null;
  if (orderUserId !== null || order.guestSessionId !== owner.guestSessionId) {
    throw new ApiError('You do not have permission to view this order.', 403);
  }
}

export function formatOrderRecordToDto(
  order: IOrder & { _id?: Types.ObjectId | string },
  options: OrderDtoOptions = {}
) {
  return toOrderDto(order, options);
}
