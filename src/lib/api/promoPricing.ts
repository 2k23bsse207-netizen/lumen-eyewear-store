import { z } from 'zod';
import type { DiscountType } from '@/models/Promotion';
import type { EyewearProduct, ShippingMethodId } from '@/types/eyewear';
import {
  FREE_SHIPPING_THRESHOLD,
  formatPromoDiscountTag,
  getShippingPrice,
} from '@/lib/checkout';
import { hasVariantStock, resolveProductStock, resolveSwatchStock } from '@/lib/cartStock';
import {
  QUICK_VIEW_LENS_OPTIONS,
  calculateQuickViewUnitPrice,
  roundCurrency,
} from '@/lib/quickViewPricing';
import { resolveSwatchFramePrice } from '@/lib/productVariants';
import {
  EXTRA_ADD_ONS,
  LENS_TYPE_OPTIONS,
  USAGE_OPTIONS,
  getCompatibleCoatings,
  getCompatibleIndexes,
} from '@/lib/lensConfig';
import {
  type OrderPreviewLineItem,
  type OrderPreviewResult,
  type PreviewItemInput,
  type PromoValidationResult,
  serializeCartItemsForPreview,
} from '@/lib/promoShared';
import { ApiError } from '@/lib/api/response';

export { serializeCartItemsForPreview };
export type { OrderPreviewLineItem, OrderPreviewResult, PreviewItemInput, PromoValidationResult };

export const PROMO_ERROR_MESSAGES = {
  EMPTY_CODE: 'Enter a promo code to apply.',
  INVALID_OR_EXPIRED: 'This promo code is invalid or has expired.',
  FIRST_ORDER_SIGN_IN: 'Sign in to verify first-order eligibility for this promo code.',
  FIRST_ORDER_INELIGIBLE: 'This promo code is valid on your first order only.',
  REDEMPTION_CAP_REACHED: 'This promo code has reached its redemption limit.',
} as const;

export function minSubtotalRequiredMessage(minSubtotal: number): string {
  return `Minimum order subtotal of $${minSubtotal.toFixed(2)} is required for this promo code.`;
}

export function promoAppliedMessage(
  code: string,
  discountType: DiscountType,
  discountValue: number
): string {
  return `Promo code ${code} applied (${formatPromoDiscountTag(
    discountType,
    discountValue
  )} items).`;
}

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export interface PromotionRecord {
  code: string;
  discountType: DiscountType;
  discountValue: number;
  minSubtotal: number;
  firstOrderOnly: boolean;
  startsAt: Date;
  endsAt: Date;
  isActive: boolean;
  maxRedemptions?: number | null;
  usageCount: number;
}

export interface PromotionPricingStore {
  findPromotionByCode(normalizedCode: string): Promise<PromotionRecord | null>;
  findProductsByIds(ids: string[]): Promise<Map<string, EyewearProduct>>;
  hasUserPriorOrder(userId: string): Promise<boolean>;
}

const previewCustomizationSchema = z.object({
  usageId: z.string().trim().min(1).max(60),
  lensTypeId: z.string().trim().min(1).max(60).optional(),
  lensTypeLabel: z.string().trim().max(160).optional(),
  lensIndexId: z.string().trim().min(1).max(60).optional(),
  lensIndexLabel: z.string().trim().max(160).optional(),
  coatingId: z.string().trim().min(1).max(60).optional(),
  coatingLabel: z.string().trim().max(160).optional(),
  isPolarized: z.boolean().optional(),
  insideEngraving: z.boolean().optional(),
  outsideEngraving: z.boolean().optional(),
  extraAddOnIds: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  enhancementsSummary: z.array(z.string().trim().max(160)).max(20).optional(),
  configKey: z.string().max(1000).optional(),
});

export const previewItemSchema = z.object({
  productId: z.string().trim().min(1, 'Product identifier is required.').max(120),
  swatchId: z.string().trim().min(1, 'Frame finish is required.').max(120),
  quantity: z
    .number({ message: 'Item quantity must be a whole number.' })
    .int('Item quantity must be a whole number.')
    .min(1, 'Item quantity must be at least 1.')
    .max(50, 'Item quantity exceeds per-line maximum.'),
  entrySource: z.enum(['direct', 'quick-view', 'customizer']).default('direct'),
  quickViewOptionId: z.string().trim().max(80).optional(),
  lensOption: z.string().trim().max(200).optional(),
  customization: previewCustomizationSchema.optional(),
});

export const promoValidateSchema = z.object({
  code: z
    .string({ message: 'Promo code must be a string.' })
    .max(64, 'Promo code is too long.'),
  subtotal: z
    .number({ message: 'Subtotal must be a valid number.' })
    .finite('Subtotal must be a finite number.')
    .min(0, 'Subtotal cannot be negative.')
    .max(1_000_000, 'Subtotal exceeds maximum allowed.')
    .optional(),
  items: z.array(previewItemSchema).max(100).optional(),
});

export const orderPreviewSchema = z.object({
  items: z
    .array(previewItemSchema, { message: 'Items must be a valid list.' })
    .max(100, 'Too many items in bag.'),
  promoCode: z.string().max(64, 'Promo code is too long.').nullable().optional(),
  shippingMethodId: z
    .enum(['standard', 'express'], { message: 'Invalid shipping method.' })
    .default('standard'),
});

function resolveLensTypeOption(custom: NonNullable<PreviewItemInput['customization']>) {
  if (custom.lensTypeId) {
    return LENS_TYPE_OPTIONS.find((t) => t.id === custom.lensTypeId) ?? null;
  }
  const label = custom.lensTypeLabel?.trim() || '';
  if (!label) return null;
  return (
    LENS_TYPE_OPTIONS.find(
      (t) =>
        label === t.title ||
        label.startsWith(`${t.title} (`) ||
        label.startsWith(`${t.title} ·`)
    ) ?? null
  );
}

function resolveLensIndexOption(
  custom: NonNullable<PreviewItemInput['customization']>,
  lensTypeId: (typeof LENS_TYPE_OPTIONS)[number]['id'],
  usageId: (typeof USAGE_OPTIONS)[number]['id']
) {
  const compatible = getCompatibleIndexes(lensTypeId, usageId);
  if (custom.lensIndexId) {
    return compatible.find((i) => i.id === custom.lensIndexId) ?? null;
  }
  const label = custom.lensIndexLabel?.trim() || '';
  if (label) {
    return compatible.find((i) => i.title === label) ?? null;
  }
  return null;
}

function resolveCoatingOption(
  custom: NonNullable<PreviewItemInput['customization']>,
  lensTypeId: (typeof LENS_TYPE_OPTIONS)[number]['id']
) {
  const compatible = getCompatibleCoatings(lensTypeId);
  if (custom.coatingId) {
    return compatible.find((c) => c.id === custom.coatingId) ?? null;
  }
  const label = custom.coatingLabel?.trim() || '';
  if (label) {
    return compatible.find((c) => c.title === label) ?? null;
  }
  return null;
}

export function computeServerItemUnitPrice(
  product: EyewearProduct,
  input: PreviewItemInput
): number {
  const swatch = product.swatches.find((s) => s.id === input.swatchId);
  if (!swatch) {
    throw new ApiError(`Selected frame finish is unavailable for ${product.name}.`, 400);
  }
  const baseFramePrice = resolveSwatchFramePrice(product.price, swatch);

  if (input.entrySource === 'customizer') {
    const custom = input.customization;
    if (!custom) {
      throw new ApiError('Customization details are required for custom lenses.', 400);
    }

    const usage = USAGE_OPTIONS.find((u) => u.id === custom.usageId);
    if (!usage) {
      throw new ApiError('Invalid lens usage selection.', 400);
    }

    const lensType = resolveLensTypeOption(custom);
    if (!lensType) {
      throw new ApiError('Invalid lens type selection.', 400);
    }

    const index = resolveLensIndexOption(custom, lensType.id, usage.id);
    if (!index) {
      throw new ApiError('Selected lens index is invalid or incompatible.', 400);
    }

    const coating = resolveCoatingOption(custom, lensType.id);
    if (!coating) {
      throw new ApiError('Selected lens coating is invalid or incompatible.', 400);
    }

    const summary = custom.enhancementsSummary ?? [];
    const wantsPolarized =
      typeof custom.isPolarized === 'boolean'
        ? custom.isPolarized
        : summary.some((s) => s.includes('Polarized')) ||
          Boolean(custom.lensTypeLabel?.includes('Polarized'));

    const polarizedCost =
      lensType.allowsPolarized && wantsPolarized
        ? lensType.polarizedUpcharge ?? 8
        : 0;

    const hasInsideEngraving =
      typeof custom.insideEngraving === 'boolean'
        ? custom.insideEngraving
        : summary.some((s) => s.startsWith('Inside engraving'));
    const hasOutsideEngraving =
      typeof custom.outsideEngraving === 'boolean'
        ? custom.outsideEngraving
        : summary.some((s) => s.startsWith('Outside engraving'));

    const insideCost = hasInsideEngraving ? 1.95 : 0;
    const outsideCost = hasOutsideEngraving ? 3.95 : 0;

    const extraIds = custom.extraAddOnIds
      ? Array.from(new Set(custom.extraAddOnIds))
      : EXTRA_ADD_ONS.filter((a) => summary.includes(a.title)).map((a) => a.id);

    let extraAddOnsCost = 0;
    for (const id of extraIds) {
      const addon = EXTRA_ADD_ONS.find((a) => a.id === id);
      if (!addon) {
        throw new ApiError('Invalid extra add-on selection.', 400);
      }
      if (addon.compatibleWith === 'non-sunglass' && lensType.id === 'sunglasses') {
        throw new ApiError('Selected add-on is incompatible with sunglasses lenses.', 400);
      }
      extraAddOnsCost += addon.priceAdd;
    }

    return roundCurrency(
      baseFramePrice +
        usage.priceAdd +
        lensType.priceAdd +
        polarizedCost +
        index.priceAdd +
        coating.priceAdd +
        insideCost +
        outsideCost +
        extraAddOnsCost
    );
  }

  if (input.entrySource === 'quick-view') {
    const rawOpt = input.quickViewOptionId || input.lensOption || '';
    const matched = QUICK_VIEW_LENS_OPTIONS.find(
      (o) => o.id === rawOpt || o.label === rawOpt
    );
    if (!matched && rawOpt && rawOpt !== 'Standard Clear (Included)') {
      throw new ApiError('Invalid quick-view lens option.', 400);
    }
    return calculateQuickViewUnitPrice(baseFramePrice, matched?.id ?? 'single-vision');
  }

  return roundCurrency(baseFramePrice);
}

export function evaluatePromotion(
  promo: PromotionRecord | null,
  params: {
    rawCode: string;
    subtotal: number;
    isAuthenticated: boolean;
    hasPriorOrder: boolean;
    now?: Date;
  }
): PromoValidationResult {
  const { rawCode, isAuthenticated, hasPriorOrder, now = new Date() } = params;
  const subtotal = roundCurrency(Math.max(0, params.subtotal));
  const normalizedCode = normalizePromoCode(rawCode);

  if (!normalizedCode) {
    return {
      valid: false,
      normalizedCode: null,
      discountType: null,
      discountValue: 0,
      discountRate: 0,
      discountAmount: 0,
      minSubtotal: null,
      firstOrderOnly: false,
      message: PROMO_ERROR_MESSAGES.EMPTY_CODE,
    };
  }

  if (
    !promo ||
    !promo.isActive ||
    now.getTime() < promo.startsAt.getTime() ||
    now.getTime() > promo.endsAt.getTime()
  ) {
    return {
      valid: false,
      normalizedCode: null,
      discountType: null,
      discountValue: 0,
      discountRate: 0,
      discountAmount: 0,
      minSubtotal: null,
      firstOrderOnly: false,
      message: PROMO_ERROR_MESSAGES.INVALID_OR_EXPIRED,
    };
  }

  if (
    typeof promo.maxRedemptions === 'number' &&
    promo.usageCount >= promo.maxRedemptions
  ) {
    return {
      valid: false,
      normalizedCode: null,
      discountType: null,
      discountValue: 0,
      discountRate: 0,
      discountAmount: 0,
      minSubtotal: promo.minSubtotal,
      firstOrderOnly: promo.firstOrderOnly,
      message: PROMO_ERROR_MESSAGES.REDEMPTION_CAP_REACHED,
    };
  }

  if (subtotal < promo.minSubtotal) {
    return {
      valid: false,
      normalizedCode: null,
      discountType: null,
      discountValue: 0,
      discountRate: 0,
      discountAmount: 0,
      minSubtotal: promo.minSubtotal,
      firstOrderOnly: promo.firstOrderOnly,
      message: minSubtotalRequiredMessage(promo.minSubtotal),
    };
  }

  if (promo.firstOrderOnly) {
    if (!isAuthenticated) {
      return {
        valid: false,
        normalizedCode: null,
        discountType: null,
        discountValue: 0,
        discountRate: 0,
        discountAmount: 0,
        minSubtotal: promo.minSubtotal,
        firstOrderOnly: true,
        message: PROMO_ERROR_MESSAGES.FIRST_ORDER_SIGN_IN,
      };
    }
    if (hasPriorOrder) {
      return {
        valid: false,
        normalizedCode: null,
        discountType: null,
        discountValue: 0,
        discountRate: 0,
        discountAmount: 0,
        minSubtotal: promo.minSubtotal,
        firstOrderOnly: true,
        message: PROMO_ERROR_MESSAGES.FIRST_ORDER_INELIGIBLE,
      };
    }
  }

  let discountAmount = 0;
  let discountRate = 0;
  if (promo.discountType === 'percentage') {
    const pct = Math.max(0, Math.min(100, promo.discountValue));
    discountRate = roundCurrency(pct / 100);
    discountAmount =
      subtotal > 0 ? roundCurrency(Math.min(subtotal, subtotal * (pct / 100))) : 0;
  } else {
    const fixed = Math.max(0, promo.discountValue);
    discountAmount = roundCurrency(Math.min(subtotal, fixed));
    discountRate = subtotal > 0 ? roundCurrency(discountAmount / subtotal) : 0;
  }

  return {
    valid: true,
    normalizedCode: promo.code,
    discountType: promo.discountType,
    discountValue: promo.discountValue,
    discountRate,
    discountAmount,
    minSubtotal: promo.minSubtotal,
    firstOrderOnly: promo.firstOrderOnly,
    message: promoAppliedMessage(promo.code, promo.discountType, promo.discountValue),
  };
}

function validateServerItemsAndStock(
  items: PreviewItemInput[],
  productMap: Map<string, EyewearProduct>
): {
  lineItems: OrderPreviewLineItem[];
  subtotal: number;
  stockErrors: string[];
} {
  if (items.length === 0) {
    return {
      lineItems: [],
      subtotal: 0,
      stockErrors: ['Your shopping bag is empty.'],
    };
  }

  const lineItems: OrderPreviewLineItem[] = [];
  const requestedByScope = new Map<
    string,
    { product: EyewearProduct; swatchId: string; perColour: boolean; qty: number }
  >();
  const stockErrors: string[] = [];

  for (const item of items) {
    const product = productMap.get(item.productId);
    if (!product || product.status === 'inactive') {
      stockErrors.push('One or more frames in your bag are no longer available.');
      continue;
    }

    const swatch = product.swatches.find((s) => s.id === item.swatchId);
    if (!swatch) {
      stockErrors.push(`Selected frame finish is unavailable for ${product.name}.`);
      continue;
    }

    const unitPrice = computeServerItemUnitPrice(product, item);
    const lineTotal = roundCurrency(unitPrice * item.quantity);

    lineItems.push({
      productId: product.id,
      swatchId: item.swatchId,
      quantity: item.quantity,
      entrySource: item.entrySource,
      unitPrice,
      lineTotal,
      ...(item.customization?.configKey
        ? { configKey: item.customization.configKey }
        : {}),
      ...(item.lensOption ? { lensOption: item.lensOption } : {}),
    });

    const perColour = hasVariantStock(product);
    const scopeKey = perColour ? `${product.id}::${item.swatchId}` : product.id;
    const existing = requestedByScope.get(scopeKey);
    if (existing) {
      existing.qty += item.quantity;
    } else {
      requestedByScope.set(scopeKey, {
        product,
        swatchId: item.swatchId,
        perColour,
        qty: item.quantity,
      });
    }
  }

  for (const { product, swatchId, perColour, qty } of requestedByScope.values()) {
    const swatch = product.swatches.find((s) => s.id === swatchId);
    const availableStock = perColour
      ? resolveSwatchStock(product, swatch)
      : resolveProductStock(product);
    const colourSuffix = perColour && swatch ? ` (${swatch.name})` : '';
    if (availableStock <= 0) {
      stockErrors.push(`${product.name}${colourSuffix} is out of stock and cannot be ordered.`);
    } else if (qty > availableStock) {
      stockErrors.push(
        `Only ${availableStock} unit${
          availableStock === 1 ? '' : 's'
        } of ${product.name}${colourSuffix} available (requested ${qty}).`
      );
    }
  }

  const subtotal = roundCurrency(lineItems.reduce((sum, li) => sum + li.lineTotal, 0));
  return { lineItems, subtotal, stockErrors };
}

export async function validatePromoWithStore(
  input: z.infer<typeof promoValidateSchema>,
  userId: string | null,
  store: PromotionPricingStore,
  now: Date = new Date()
): Promise<PromoValidationResult> {
  const normalized = normalizePromoCode(input.code);
  if (!normalized) {
    return evaluatePromotion(null, {
      rawCode: input.code,
      subtotal: 0,
      isAuthenticated: Boolean(userId),
      hasPriorOrder: false,
      now,
    });
  }

  let effectiveSubtotal = input.subtotal ?? 0;
  if (input.items && input.items.length > 0) {
    const ids = Array.from(new Set(input.items.map((i) => i.productId)));
    const productMap = await store.findProductsByIds(ids);
    const computed = validateServerItemsAndStock(input.items, productMap);
    effectiveSubtotal = computed.subtotal;
  }

  const promo = await store.findPromotionByCode(normalized);
  const hasPriorOrder =
    promo?.firstOrderOnly && userId ? await store.hasUserPriorOrder(userId) : false;

  return evaluatePromotion(promo, {
    rawCode: input.code,
    subtotal: effectiveSubtotal,
    isAuthenticated: Boolean(userId),
    hasPriorOrder,
    now,
  });
}

export async function previewOrderWithStore(
  input: {
    items: PreviewItemInput[];
    promoCode?: string | null;
    shippingMethodId: ShippingMethodId;
  },
  userId: string | null,
  store: PromotionPricingStore,
  now: Date = new Date()
): Promise<OrderPreviewResult> {
  const uniqueIds = Array.from(new Set(input.items.map((i) => i.productId)));
  const productMap =
    uniqueIds.length > 0 ? await store.findProductsByIds(uniqueIds) : new Map();

  const { lineItems, subtotal, stockErrors } = validateServerItemsAndStock(
    input.items,
    productMap
  );

  let promoResult: PromoValidationResult | null = null;
  const trimmedPromo = input.promoCode?.trim() || '';
  if (trimmedPromo.length > 0) {
    const normalized = normalizePromoCode(trimmedPromo);
    const promo = await store.findPromotionByCode(normalized);
    const hasPriorOrder =
      promo?.firstOrderOnly && userId ? await store.hasUserPriorOrder(userId) : false;
    promoResult = evaluatePromotion(promo, {
      rawCode: trimmedPromo,
      subtotal,
      isAuthenticated: Boolean(userId),
      hasPriorOrder,
      now,
    });
  }

  const appliedPromoCode = promoResult?.valid ? promoResult.normalizedCode : null;
  const discountType = promoResult?.valid ? promoResult.discountType : null;
  const discountValue = promoResult?.valid ? promoResult.discountValue : 0;
  const discountRate = promoResult?.valid ? promoResult.discountRate : 0;
  const discountAmount = promoResult?.valid ? promoResult.discountAmount : 0;

  const hasItems = lineItems.length > 0;
  const shippingCost = getShippingPrice(input.shippingMethodId, subtotal, hasItems);
  const total = roundCurrency(Math.max(0, subtotal - discountAmount) + shippingCost);
  const remainingForFreeShipping = roundCurrency(
    Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal)
  );

  return {
    items: lineItems,
    subtotal,
    appliedPromoCode,
    discountType,
    discountValue,
    discountRate,
    discountAmount,
    shippingCost,
    total,
    remainingForFreeShipping,
    promoValid: promoResult ? promoResult.valid : null,
    promoMessage: promoResult ? promoResult.message : null,
    stockValidation: {
      valid: stockErrors.length === 0,
      errors: stockErrors,
    },
  };
}
