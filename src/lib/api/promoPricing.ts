import { z } from 'zod';
import type { DiscountType } from '@/models/Promotion';
import {
  matchesPromotionTarget,
  type PreviewPromotionInput,
  type PromotionConflictWarning,
  type PromotionPreviewAffectedItem,
  type PromotionPreviewResult,
  type PromotionScope,
  type PromotionTargetVariant,
  type PromotionType,
  type PromotionVisibility,
} from '@/types/promotion';
import type { EyewearProduct, ShippingMethodId } from '@/types/eyewear';
import {
  FREE_SHIPPING_THRESHOLD,
  formatPromoDiscountTag,
  getShippingPrice,
} from '@/lib/checkout';
import { hasVariantStock, resolveProductStock, resolveSwatchStock } from '@/lib/cartStock';
import {
  resolveQuickSelectLensOption,
  calculateQuickViewUnitPrice,
  roundCurrency,
} from '@/lib/quickViewPricing';
import { resolveSwatchFramePrice } from '@/lib/productVariants';
import {
  ENGRAVING_FONTS,
  ENGRAVING_INSIDE_PRICE,
  ENGRAVING_MAX_CHARS,
  ENGRAVING_OUTSIDE_PRICE,
  EXTRA_ADD_ONS,
  LENS_TYPE_OPTIONS,
  USAGE_OPTIONS,
  getCompatibleCoatings,
  getCompatibleIndexes,
  getLensPolarizedUpcharge,
  normalizeEngravingConfig,
} from '@/lib/lensConfig';
import {
  type OrderPreviewLineItem,
  type OrderPreviewResult,
  type PreviewItemInput,
  type PromoValidationResult,
  serializeCartItemsForPreview,
} from '@/lib/promoShared';
import {
  CustomizationConfigError,
  loadCustomizationCatalog,
  resolveCustomizationConfiguration,
  resolveQuickSelectPackage,
  type CustomizationCatalog,
} from '@/lib/api/customizationResolver';
import { ApiError } from '@/lib/api/response';

export { serializeCartItemsForPreview };
export type { OrderPreviewLineItem, OrderPreviewResult, PreviewItemInput, PromoValidationResult };

export const PROMO_ERROR_MESSAGES = {
  EMPTY_CODE: 'Enter a promo code to apply.',
  INVALID_OR_EXPIRED: 'This promo code is invalid or has expired.',
  FIRST_ORDER_SIGN_IN: 'Sign in to verify first-order eligibility for this promo code.',
  FIRST_ORDER_INELIGIBLE: 'This promo code is valid on your first order only.',
  REDEMPTION_CAP_REACHED: 'This promo code has reached its redemption limit.',
  NO_ELIGIBLE_ITEMS: 'No items in your bag are eligible for this promotion.',
} as const;

export function minSubtotalRequiredMessage(minSubtotal: number): string {
  return `Minimum order subtotal of $${minSubtotal.toFixed(2)} is required for this promo code.`;
}

export function promoAppliedMessage(
  code: string,
  discountType: DiscountType,
  discountValue: number,
  isAutomatic = false,
  title?: string
): string {
  const tag = formatPromoDiscountTag(discountType, discountValue);
  if (isAutomatic) {
    const label = title?.trim() || 'Automatic offer';
    return `${label} applied (${tag} eligible items).`;
  }
  return `Promo code ${code} applied (${tag} items).`;
}

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export interface EligiblePromoLine {
  productId: string;
  productAliases?: string[];
  swatchId: string;
  lineTotal: number;
}

export interface PromotionRecord {
  id?: string;
  code: string;
  promotionType?: PromotionType;
  visibility?: PromotionVisibility;
  title?: string;
  description?: string;
  badgeText?: string;
  announcementText?: string;
  ctaLabel?: string;
  discountType: DiscountType;
  discountValue: number;
  minSubtotal: number;
  firstOrderOnly: boolean;
  startsAt: Date;
  endsAt: Date;
  isActive: boolean;
  isArchived?: boolean;
  maxRedemptions?: number | null;
  usageCount: number;
  scope?: PromotionScope;
  targetProductIds?: string[];
  targetVariants?: PromotionTargetVariant[];
  priority?: number;
  showInAnnouncementBar?: boolean;
}

export interface PromotionPricingStore {
  findPromotionByCode(normalizedCode: string): Promise<PromotionRecord | null>;
  findActiveAutomaticPromotions?(now: Date): Promise<PromotionRecord[]>;
  findProductsByIds(ids: string[]): Promise<Map<string, EyewearProduct>>;
  hasUserPriorOrder(userId: string): Promise<boolean>;
  loadCustomizationCatalog?(): Promise<CustomizationCatalog>;
}

const previewEngravingSchema = z.object({
  insideEnabled: z.boolean(),
  insideText: z.string().trim().max(ENGRAVING_MAX_CHARS).default(''),
  outsideEnabled: z.boolean(),
  outsideText: z.string().trim().max(ENGRAVING_MAX_CHARS).default(''),
  outsideColor: z.string().trim().max(20).default('#7E22CE'),
  outsideFont: z.enum(ENGRAVING_FONTS).default('Arial'),
});

const previewCustomizationSchema = z.object({
  usageId: z.string().trim().min(1).max(60),
  lensTypeId: z.string().trim().min(1).max(60).optional(),
  lensTypeLabel: z.string().trim().max(160).optional(),
  tintColor: z.string().trim().max(120).optional(),
  lensIndexId: z.string().trim().min(1).max(60).optional(),
  lensIndexLabel: z.string().trim().max(160).optional(),
  coatingId: z.string().trim().min(1).max(60).optional(),
  coatingLabel: z.string().trim().max(160).optional(),
  isPolarized: z.boolean().optional(),
  insideEngraving: z.boolean().optional(),
  outsideEngraving: z.boolean().optional(),
  engraving: previewEngravingSchema.optional(),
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

export interface ServerCustomizationPricingResult {
  unitPrice: number;
  usageId: string;
  usageLabel: string;
  lensTypeId: string;
  lensTypeLabel: string;
  tintColor?: string;
  isPolarized: boolean;
  lensIndexId: string;
  lensIndexLabel: string;
  coatingId: string;
  coatingLabel: string;
  insideEngraving: boolean;
  outsideEngraving: boolean;
  engraving?: ReturnType<typeof normalizeEngravingConfig>;
  extraAddOnIds: string[];
  enhancementsSummary: string[];
  breakdown: Array<{ label: string; price: number }>;
  catalogVersion?: number;
}

function resolveValidatedTintColor(
  lensType: (typeof LENS_TYPE_OPTIONS)[number],
  rawTint?: string,
  lensTypeLabel?: string
): string | undefined {
  if (!lensType.tintChoices || lensType.tintChoices.length === 0) return undefined;
  const candidate = rawTint?.trim();
  if (candidate) {
    const matched = lensType.tintChoices.find(
      (t) => t.label === candidate || t.id === candidate
    );
    if (matched) return matched.label;
  }
  if (lensTypeLabel) {
    const matchedFromLabel = lensType.tintChoices.find((t) =>
      lensTypeLabel.includes(`(${t.label})`)
    );
    if (matchedFromLabel) return matchedFromLabel.label;
  }
  return lensType.tintChoices[0].label;
}

export function resolveServerCustomizationPricing(
  product: EyewearProduct,
  input: PreviewItemInput
): ServerCustomizationPricingResult {
  const swatch = product.swatches.find((s) => s.id === input.swatchId);
  if (!swatch) {
    throw new ApiError(`Selected frame finish is unavailable for ${product.name}.`, 400);
  }
  const baseFramePrice = resolveSwatchFramePrice(product.price, swatch);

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
  const isPolarized = Boolean(lensType.allowsPolarized && wantsPolarized);
  const polarizedCost = isPolarized ? getLensPolarizedUpcharge(lensType) : 0;

  const tintColor = resolveValidatedTintColor(
    lensType,
    custom.tintColor,
    custom.lensTypeLabel
  );

  const normalizedEngraving = normalizeEngravingConfig(custom.engraving);
  const hasInsideEngraving = normalizedEngraving
    ? normalizedEngraving.insideEnabled
    : typeof custom.insideEngraving === 'boolean'
    ? custom.insideEngraving
    : summary.some((s) => s.startsWith('Inside engraving'));
  const hasOutsideEngraving = normalizedEngraving
    ? normalizedEngraving.outsideEnabled
    : typeof custom.outsideEngraving === 'boolean'
    ? custom.outsideEngraving
    : summary.some((s) => s.startsWith('Outside engraving'));

  const insideCost = hasInsideEngraving ? ENGRAVING_INSIDE_PRICE : 0;
  const outsideCost = hasOutsideEngraving ? ENGRAVING_OUTSIDE_PRICE : 0;

  const rawExtraIds = custom.extraAddOnIds
    ? Array.from(new Set(custom.extraAddOnIds))
    : EXTRA_ADD_ONS.filter((a) => summary.includes(a.title)).map((a) => a.id);

  const extraAddOnIds: Array<'clip-on-sun' | 'premium-care-kit'> = [];
  const matchedAddOns: Array<(typeof EXTRA_ADD_ONS)[number]> = [];
  let extraAddOnsCost = 0;
  for (const id of rawExtraIds) {
    const addon = EXTRA_ADD_ONS.find((a) => a.id === id);
    if (!addon) {
      throw new ApiError('Invalid extra add-on selection.', 400);
    }
    if (addon.compatibleWith === 'non-sunglass' && lensType.id === 'sunglasses') {
      throw new ApiError('Selected add-on is incompatible with sunglasses lenses.', 400);
    }
    extraAddOnIds.push(addon.id);
    matchedAddOns.push(addon);
    extraAddOnsCost += addon.priceAdd;
  }

  const lensTypeLabel = `${lensType.title}${tintColor ? ` (${tintColor})` : ''}${
    isPolarized ? ' · Polarized' : ''
  }`;

  const breakdown: Array<{ label: string; price: number }> = [
    {
      label: `${product.name} Frame (${swatch.name})`,
      price: roundCurrency(baseFramePrice),
    },
    { label: `Usage: ${usage.shortTitle}`, price: roundCurrency(usage.priceAdd) },
    {
      label: `Lens: ${lensTypeLabel}`,
      price: roundCurrency(lensType.priceAdd + polarizedCost),
    },
    { label: `Index: ${index.title}`, price: roundCurrency(index.priceAdd) },
    { label: `Coating: ${coating.title}`, price: roundCurrency(coating.priceAdd) },
  ];

  const enhancementsSummary: string[] = [];
  if (isPolarized) {
    enhancementsSummary.push('Polarized UV400');
  }
  if (hasInsideEngraving) {
    const insideText = normalizedEngraving?.insideText || '';
    breakdown.push({
      label: `Inside Engraving${insideText ? `: "${insideText}"` : ''}`,
      price: ENGRAVING_INSIDE_PRICE,
    });
    enhancementsSummary.push(
      `Inside engraving${insideText ? ` ("${insideText}")` : ''}`
    );
  }
  if (hasOutsideEngraving) {
    const outsideText = normalizedEngraving?.outsideText || '';
    const outsideFont = normalizedEngraving?.outsideFont || 'Arial';
    breakdown.push({
      label: `Outside Engraving${outsideText ? `: "${outsideText}"` : ''}`,
      price: ENGRAVING_OUTSIDE_PRICE,
    });
    enhancementsSummary.push(
      `Outside engraving (${outsideFont}${outsideText ? `, "${outsideText}"` : ''})`
    );
  }
  for (const addon of matchedAddOns) {
    breakdown.push({ label: addon.title, price: roundCurrency(addon.priceAdd) });
    enhancementsSummary.push(addon.title);
  }

  const unitPrice = roundCurrency(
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

  const resolvedEngraving =
    normalizedEngraving ??
    (hasInsideEngraving || hasOutsideEngraving
      ? normalizeEngravingConfig({
          insideEnabled: hasInsideEngraving,
          insideText: '',
          outsideEnabled: hasOutsideEngraving,
          outsideText: '',
          outsideColor: '#7E22CE',
          outsideFont: 'Arial',
        })
      : undefined);

  return {
    unitPrice,
    usageId: usage.id,
    usageLabel: usage.shortTitle,
    lensTypeId: lensType.id,
    lensTypeLabel,
    ...(tintColor ? { tintColor } : {}),
    isPolarized,
    lensIndexId: index.id,
    lensIndexLabel: index.title,
    coatingId: coating.id,
    coatingLabel: coating.title,
    insideEngraving: hasInsideEngraving,
    outsideEngraving: hasOutsideEngraving,
    ...(resolvedEngraving ? { engraving: resolvedEngraving } : {}),
    extraAddOnIds,
    enhancementsSummary,
    breakdown,
  };
}

function resolveLegacyLensTypeCode(custom: NonNullable<PreviewItemInput['customization']>): string {
  if (custom.lensTypeId?.trim()) return custom.lensTypeId.trim();
  const label = custom.lensTypeLabel?.trim() || '';
  if (!label) return '';
  const matched = LENS_TYPE_OPTIONS.find(
    (t) =>
      label === t.title ||
      label.startsWith(`${t.title} (`) ||
      label.startsWith(`${t.title} ·`)
  );
  return matched?.id ?? '';
}

function resolveLegacyIndexCode(
  custom: NonNullable<PreviewItemInput['customization']>
): string {
  if (custom.lensIndexId?.trim()) return custom.lensIndexId.trim();
  const label = custom.lensIndexLabel?.trim() || '';
  if (!label) return '';
  const allMatched = LENS_TYPE_OPTIONS.flatMap((t) =>
    getCompatibleIndexes(t.id, custom.usageId as (typeof USAGE_OPTIONS)[number]['id'])
  );
  return allMatched.find((i) => i.title === label)?.id ?? '';
}

function resolveLegacyCoatingCode(
  custom: NonNullable<PreviewItemInput['customization']>,
  lensTypeCode: string
): string {
  if (custom.coatingId?.trim()) return custom.coatingId.trim();
  const label = custom.coatingLabel?.trim() || '';
  if (!label) return '';
  const matched = getCompatibleCoatings(lensTypeCode as (typeof LENS_TYPE_OPTIONS)[number]['id']).find(
    (c) => c.title === label
  );
  return matched?.id ?? '';
}

function resolveLegacyCodeFromCatalogByName(
  catalog: CustomizationCatalog,
  group: 'lens-type' | 'lens-index' | 'coating',
  label?: string
): string {
  const trimmed = label?.trim();
  if (!trimmed) return '';
  const list = catalog.byGroup.get(group) ?? [];
  const exact = list.find(
    (o) =>
      o.name === trimmed ||
      trimmed.startsWith(`${o.name} (`) ||
      trimmed.startsWith(`${o.name} ·`)
  );
  return exact?.code ?? '';
}

/**
 * Authoritative DB-backed customizer pricing & compatibility resolution.
 */
export function resolveServerCustomizationPricingWithCatalog(
  catalog: CustomizationCatalog,
  product: EyewearProduct & { sourceId?: string },
  input: PreviewItemInput
): ServerCustomizationPricingResult {
  const custom = input.customization;
  if (!custom) {
    throw new CustomizationConfigError(
      'INVALID_SELECTION',
      'Customization details are required for custom lenses.',
      400
    );
  }

  const lensTypeCode =
    custom.lensTypeId?.trim() ||
    resolveLegacyCodeFromCatalogByName(catalog, 'lens-type', custom.lensTypeLabel) ||
    resolveLegacyLensTypeCode(custom);
  const lensIndexCode =
    custom.lensIndexId?.trim() ||
    resolveLegacyCodeFromCatalogByName(catalog, 'lens-index', custom.lensIndexLabel) ||
    resolveLegacyIndexCode(custom);
  const coatingCode =
    custom.coatingId?.trim() ||
    resolveLegacyCodeFromCatalogByName(catalog, 'coating', custom.coatingLabel) ||
    resolveLegacyCoatingCode(custom, lensTypeCode);

  const summary = custom.enhancementsSummary ?? [];
  const wantsPolarized =
    typeof custom.isPolarized === 'boolean'
      ? custom.isPolarized
      : summary.some((s) => s.includes('Polarized')) ||
        Boolean(custom.lensTypeLabel?.includes('Polarized'));

  const normalizedEngraving = normalizeEngravingConfig(custom.engraving);
  const hasInside = normalizedEngraving
    ? normalizedEngraving.insideEnabled
    : typeof custom.insideEngraving === 'boolean'
    ? custom.insideEngraving
    : summary.some((s) => s.startsWith('Inside engraving'));
  const hasOutside = normalizedEngraving
    ? normalizedEngraving.outsideEnabled
    : typeof custom.outsideEngraving === 'boolean'
    ? custom.outsideEngraving
    : summary.some((s) => s.startsWith('Outside engraving'));

  const extraAddOnCodes = custom.extraAddOnIds
    ? Array.from(new Set(custom.extraAddOnIds))
    : (catalog.byGroup.get('addon') ?? [])
        .filter((a) => summary.includes(a.name))
        .map((a) => a.code);

  const resolved = resolveCustomizationConfiguration(catalog, product, {
    swatchId: input.swatchId,
    usageCode: custom.usageId,
    lensTypeCode,
    lensIndexCode,
    coatingCode,
    tintColor: custom.tintColor,
    isPolarized: wantsPolarized,
    engraving: normalizedEngraving,
    insideEngraving: hasInside,
    outsideEngraving: hasOutside,
    extraAddOnCodes,
  });

  return {
    unitPrice: resolved.unitPrice,
    usageId: resolved.usageCode,
    usageLabel: resolved.usageLabel,
    lensTypeId: resolved.lensTypeCode,
    lensTypeLabel: resolved.lensTypeLabel,
    ...(resolved.tintColor ? { tintColor: resolved.tintColor } : {}),
    isPolarized: resolved.isPolarized,
    lensIndexId: resolved.lensIndexCode,
    lensIndexLabel: resolved.lensIndexLabel,
    coatingId: resolved.coatingCode,
    coatingLabel: resolved.coatingLabel,
    insideEngraving: resolved.insideEngraving,
    outsideEngraving: resolved.outsideEngraving,
    ...(resolved.engraving ? { engraving: resolved.engraving } : {}),
    extraAddOnIds: resolved.extraAddOnCodes,
    enhancementsSummary: resolved.enhancementsSummary,
    breakdown: resolved.breakdown,
    catalogVersion: resolved.catalogVersion,
  };
}

/**
 * Authoritative DB-backed unit price resolution for direct, quick-view, and customizer lines.
 */
export function computeServerItemUnitPriceWithCatalog(
  catalog: CustomizationCatalog,
  product: EyewearProduct & { sourceId?: string },
  input: PreviewItemInput
): number {
  const swatch = product.swatches.find((s) => s.id === input.swatchId);
  if (!swatch) {
    throw new ApiError(`Selected frame finish is unavailable for ${product.name}.`, 400);
  }
  const baseFramePrice = resolveSwatchFramePrice(product.price, swatch);

  if (input.entrySource === 'customizer') {
    return resolveServerCustomizationPricingWithCatalog(catalog, product, input).unitPrice;
  }

  if (input.entrySource === 'quick-view') {
    const rawOpt = input.quickViewOptionId || input.lensOption || '';
    const productScope = {
      id: product.id,
      sourceId: product.sourceId,
      slug: product.slug,
      categoryTags: product.categoryTags,
      ...(product.customizationSettings
        ? { customizationSettings: product.customizationSettings }
        : {}),
    };
    const matched = resolveQuickSelectPackage(catalog, rawOpt, productScope);
    if (!matched && rawOpt && rawOpt !== 'Standard Clear (Included)') {
      throw new CustomizationConfigError(
        'OPTION_NOT_FOUND',
        `Lens package "${rawOpt}" was not found or has been discontinued.`,
        400,
        { group: 'quick-select', optionCode: rawOpt }
      );
    }
    return roundCurrency(baseFramePrice + (matched?.priceAdd ?? 0));
  }

  return roundCurrency(baseFramePrice);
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
    return resolveServerCustomizationPricing(product, input).unitPrice;
  }

  if (input.entrySource === 'quick-view') {
    const rawOpt = input.quickViewOptionId || input.lensOption || '';
    const matched = resolveQuickSelectLensOption(rawOpt);
    if (!matched && rawOpt && rawOpt !== 'Standard Clear (Included)') {
      throw new ApiError('Invalid quick-view lens option.', 400);
    }
    return calculateQuickViewUnitPrice(baseFramePrice, matched?.id ?? 'single-vision');
  }

  return roundCurrency(baseFramePrice);
}

export function computeEligibleSubtotal(
  promo: Pick<PromotionRecord, 'scope' | 'targetProductIds' | 'targetVariants'>,
  fullSubtotal: number,
  items?: readonly EligiblePromoLine[]
): { eligibleSubtotal: number; hasTargetFilter: boolean; matchedCount: number } {
  const scope = promo.scope ?? 'store';
  if (scope === 'store') {
    return {
      eligibleSubtotal: roundCurrency(Math.max(0, fullSubtotal)),
      hasTargetFilter: false,
      matchedCount: items?.length ?? 0,
    };
  }
  if (!items || items.length === 0) {
    return {
      eligibleSubtotal: 0,
      hasTargetFilter: true,
      matchedCount: 0,
    };
  }

  let eligible = 0;
  let matchedCount = 0;
  for (const item of items) {
    if (matchesPromotionTarget(promo, item)) {
      eligible += Math.max(0, item.lineTotal);
      matchedCount += 1;
    }
  }
  return {
    eligibleSubtotal: roundCurrency(Math.min(Math.max(0, fullSubtotal), eligible)),
    hasTargetFilter: true,
    matchedCount,
  };
}

export function evaluatePromotion(
  promo: PromotionRecord | null,
  params: {
    rawCode: string;
    subtotal: number;
    items?: readonly EligiblePromoLine[];
    isAuthenticated: boolean;
    hasPriorOrder: boolean;
    allowAutomatic?: boolean;
    now?: Date;
  }
): PromoValidationResult {
  const {
    rawCode,
    isAuthenticated,
    hasPriorOrder,
    allowAutomatic = false,
    now = new Date(),
  } = params;
  const subtotal = roundCurrency(Math.max(0, params.subtotal));
  const normalizedCode = normalizePromoCode(rawCode);
  const isAutomatic = promo?.promotionType === 'automatic';

  if (!normalizedCode && !allowAutomatic) {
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
    promo.isArchived ||
    !promo.isActive ||
    now.getTime() < promo.startsAt.getTime() ||
    now.getTime() > promo.endsAt.getTime() ||
    (!allowAutomatic && isAutomatic)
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

  const scope: PromotionScope = promo.scope ?? 'store';
  const { eligibleSubtotal, hasTargetFilter, matchedCount } = computeEligibleSubtotal(
    promo,
    subtotal,
    params.items
  );

  if (hasTargetFilter && (matchedCount === 0 || eligibleSubtotal <= 0)) {
    return {
      valid: false,
      normalizedCode: null,
      discountType: null,
      discountValue: 0,
      discountRate: 0,
      discountAmount: 0,
      minSubtotal: promo.minSubtotal,
      firstOrderOnly: promo.firstOrderOnly,
      scope,
      eligibleSubtotal: 0,
      message: PROMO_ERROR_MESSAGES.NO_ELIGIBLE_ITEMS,
    };
  }

  let discountAmount = 0;
  let discountRate = 0;
  if (promo.discountType === 'percentage') {
    const pct = Math.max(0, Math.min(100, promo.discountValue));
    discountRate = roundCurrency(pct / 100);
    discountAmount =
      eligibleSubtotal > 0
        ? roundCurrency(Math.min(eligibleSubtotal, eligibleSubtotal * (pct / 100)))
        : 0;
  } else {
    const fixed = Math.max(0, promo.discountValue);
    discountAmount = roundCurrency(Math.min(eligibleSubtotal, fixed));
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
    promotionType: promo.promotionType ?? 'coupon',
    scope,
    eligibleSubtotal,
    isAutomatic,
    title: promo.title || promo.code,
    message: promoAppliedMessage(
      promo.code,
      promo.discountType,
      promo.discountValue,
      isAutomatic,
      promo.title
    ),
  };
}

export function selectBestAutomaticPromotion(
  automaticPromotions: readonly PromotionRecord[],
  params: {
    subtotal: number;
    items: readonly EligiblePromoLine[];
    isAuthenticated: boolean;
    hasPriorOrder: boolean;
    now?: Date;
  }
): { promo: PromotionRecord; result: PromoValidationResult } | null {
  if (!automaticPromotions.length || params.subtotal <= 0 || params.items.length === 0) {
    return null;
  }

  let winner: { promo: PromotionRecord; result: PromoValidationResult } | null = null;
  for (const promo of automaticPromotions) {
    if ((promo.promotionType ?? 'coupon') !== 'automatic') continue;
    const result = evaluatePromotion(promo, {
      rawCode: promo.code,
      subtotal: params.subtotal,
      items: params.items,
      isAuthenticated: params.isAuthenticated,
      hasPriorOrder: params.hasPriorOrder,
      allowAutomatic: true,
      now: params.now,
    });
    if (!result.valid || result.discountAmount <= 0) continue;

    if (!winner) {
      winner = { promo, result };
      continue;
    }

    const currPriority = promo.priority ?? 0;
    const winPriority = winner.promo.priority ?? 0;
    if (
      currPriority > winPriority ||
      (currPriority === winPriority && result.discountAmount > winner.result.discountAmount) ||
      (currPriority === winPriority &&
        result.discountAmount === winner.result.discountAmount &&
        promo.code.localeCompare(winner.promo.code) < 0)
    ) {
      winner = { promo, result };
    }
  }

  return winner;
}

function datesOverlap(
  aStart?: Date | string | null,
  aEnd?: Date | string | null,
  bStart?: Date | string | null,
  bEnd?: Date | string | null
): boolean {
  if (!aStart || !aEnd || !bStart || !bEnd) return true;
  const s1 = aStart instanceof Date ? aStart.getTime() : Date.parse(aStart);
  const e1 = aEnd instanceof Date ? aEnd.getTime() : Date.parse(aEnd);
  const s2 = bStart instanceof Date ? bStart.getTime() : Date.parse(bStart);
  const e2 = bEnd instanceof Date ? bEnd.getTime() : Date.parse(bEnd);
  if ([s1, e1, s2, e2].some((v) => Number.isNaN(v))) return true;
  return s1 <= e2 && s2 <= e1;
}

export function detectPromotionConflicts(
  candidate: {
    excludeId?: string;
    promotionType: PromotionType;
    scope: PromotionScope;
    targetProductIds: string[];
    targetVariants: PromotionTargetVariant[];
    startsAt?: Date | string | null;
    endsAt?: Date | string | null;
    isActive: boolean;
    priority: number;
  },
  existingPromotions: readonly PromotionRecord[]
): PromotionConflictWarning[] {
  if (!candidate.isActive || candidate.promotionType !== 'automatic') return [];

  const warnings: PromotionConflictWarning[] = [];
  const candProducts = new Set(candidate.targetProductIds);
  const candVariants = new Set(
    candidate.targetVariants.map((v) => `${v.productId}::${v.swatchId}`)
  );

  for (const other of existingPromotions) {
    if (candidate.excludeId && other.id === candidate.excludeId) continue;
    if (other.isArchived || !other.isActive || (other.promotionType ?? 'coupon') !== 'automatic') continue;
    if (!datesOverlap(candidate.startsAt, candidate.endsAt, other.startsAt, other.endsAt)) {
      continue;
    }

    const otherScope = other.scope ?? 'store';
    const otherProducts = new Set(other.targetProductIds ?? []);
    const otherVariants = new Set(
      (other.targetVariants ?? []).map((v) => `${v.productId}::${v.swatchId}`)
    );
    const otherTitle = other.title || other.code;
    const isTie = (other.priority ?? 0) === candidate.priority;

    if (candidate.scope === 'store' || otherScope === 'store') {
      warnings.push({
        severity: isTie ? 'error' : 'warning',
        code: isTie ? 'PRIORITY_TIE' : 'AUTO_OVERLAP_STOREWIDE',
        otherPromotionId: other.id ?? other.code,
        otherPromotionCode: other.code,
        otherPromotionTitle: otherTitle,
        message: isTie
          ? `Overlaps with automatic offer "${otherTitle}" at the same priority (${candidate.priority}). Only one will apply (never stacked).`
          : `Overlaps with automatic offer "${otherTitle}". Higher priority wins; discounts never stack.`,
      });
      continue;
    }

    if (candidate.scope === 'products' && otherScope === 'products') {
      const hasOverlap = Array.from(candProducts).some((id) => otherProducts.has(id));
      if (hasOverlap) {
        warnings.push({
          severity: isTie ? 'error' : 'warning',
          code: isTie ? 'PRIORITY_TIE' : 'AUTO_OVERLAP_PRODUCT',
          otherPromotionId: other.id ?? other.code,
          otherPromotionCode: other.code,
          otherPromotionTitle: otherTitle,
          message: `Targets overlapping products with automatic offer "${otherTitle}". Only one discount can apply per order.`,
        });
      }
      continue;
    }

    const hasVariantOverlap =
      (candidate.scope === 'variants' &&
        otherScope === 'variants' &&
        Array.from(candVariants).some((k) => otherVariants.has(k))) ||
      (candidate.scope === 'variants' &&
        otherScope === 'products' &&
        candidate.targetVariants.some((v) => otherProducts.has(v.productId))) ||
      (candidate.scope === 'products' &&
        otherScope === 'variants' &&
        (other.targetVariants ?? []).some((v) => candProducts.has(v.productId)));

    if (hasVariantOverlap) {
      warnings.push({
        severity: isTie ? 'error' : 'warning',
        code: isTie ? 'PRIORITY_TIE' : 'AUTO_OVERLAP_VARIANT',
        otherPromotionId: other.id ?? other.code,
        otherPromotionCode: other.code,
        otherPromotionTitle: otherTitle,
        message: `Overlaps with automatic offer "${otherTitle}" on one or more frame variants. Discounts never stack.`,
      });
    }
  }

  return warnings;
}

export function buildPromotionPreview(
  input: PreviewPromotionInput,
  products: ReadonlyArray<EyewearProduct & { mongoId?: string; sourceId?: string }>,
  existingPromotions: readonly PromotionRecord[]
): PromotionPreviewResult {
  const affectedItems: PromotionPreviewAffectedItem[] = [];
  const matchedProductIds = new Set<string>();

  for (const product of products) {
    const aliases = [product.id, product.slug, product.mongoId, product.sourceId].filter(
      (v): v is string => Boolean(v)
    );
    for (const swatch of product.swatches) {
      const matchedBy = matchesPromotionTarget(
        {
          scope: input.scope,
          targetProductIds: input.targetProductIds,
          targetVariants: input.targetVariants,
        },
        {
          productId: product.id,
          productAliases: aliases,
          swatchId: swatch.id,
        }
      );
      if (!matchedBy) continue;

      const basePrice = roundCurrency(resolveSwatchFramePrice(product.price, swatch));
      const discountAmount =
        input.discountType === 'percentage'
          ? roundCurrency(Math.min(basePrice, basePrice * (Math.min(100, input.discountValue) / 100)))
          : roundCurrency(Math.min(basePrice, input.discountValue));
      const discountedPrice = roundCurrency(Math.max(0, basePrice - discountAmount));
      const savingsPercent =
        basePrice > 0 ? Math.round((discountAmount / basePrice) * 100) : 0;

      matchedProductIds.add(product.id);
      affectedItems.push({
        productId: product.id,
        productSlug: product.slug,
        productName: product.name,
        swatchId: swatch.id,
        swatchName: swatch.name,
        basePrice,
        discountAmount,
        discountedPrice,
        savingsPercent,
        matchedBy,
      });
    }
  }

  const sampleBasis = affectedItems.length > 0 ? affectedItems[0].basePrice : 0;
  const sampleOrderSubtotal = roundCurrency(Math.max(sampleBasis, input.minSubtotal || 0));
  const sampleEligible = input.scope === 'store' ? sampleOrderSubtotal : sampleBasis;
  const sampleDiscountAmount =
    sampleOrderSubtotal < (input.minSubtotal || 0) || sampleEligible <= 0
      ? 0
      : input.discountType === 'percentage'
      ? roundCurrency(
          Math.min(sampleEligible, sampleEligible * (Math.min(100, input.discountValue) / 100))
        )
      : roundCurrency(Math.min(sampleEligible, input.discountValue));

  const conflicts = detectPromotionConflicts(
    {
      excludeId: input.excludeId,
      promotionType: input.promotionType,
      scope: input.scope,
      targetProductIds: input.targetProductIds,
      targetVariants: input.targetVariants,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      isActive: input.isActive,
      priority: input.priority,
    },
    existingPromotions
  );

  return {
    scope: input.scope,
    discountType: input.discountType,
    discountValue: input.discountValue,
    eligibleProductCount: matchedProductIds.size,
    eligibleVariantCount: affectedItems.length,
    sampleOrderSubtotal,
    sampleDiscountAmount,
    sampleTotalAfterDiscount: roundCurrency(
      Math.max(0, sampleOrderSubtotal - sampleDiscountAmount)
    ),
    affectedItems: affectedItems.slice(0, 120),
    conflicts,
  };
}

function validateServerItemsAndStock(
  items: PreviewItemInput[],
  productMap: Map<string, EyewearProduct>,
  catalog: CustomizationCatalog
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
    if (!product || (product.status && product.status !== 'active')) {
      stockErrors.push('One or more frames in your bag are no longer available.');
      continue;
    }

    const swatch = product.swatches.find((s) => s.id === item.swatchId);
    if (!swatch) {
      stockErrors.push(`Selected frame finish is unavailable for ${product.name}.`);
      continue;
    }

    let unitPrice: number;
    try {
      unitPrice = computeServerItemUnitPriceWithCatalog(catalog, product, item);
    } catch (err) {
      if (err instanceof CustomizationConfigError) {
        // Never swallow DB outages — fail closed with 503.
        if (err.code === 'CONFIG_UNAVAILABLE') throw err;
        stockErrors.push(`${product.name}: ${err.message}`);
        continue;
      }
      throw err;
    }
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

function buildAliasesByProductId(
  productMap: Map<string, EyewearProduct>
): Map<string, string[]> {
  const aliasesById = new Map<string, Set<string>>();
  for (const [key, product] of productMap.entries()) {
    let set = aliasesById.get(product.id);
    if (!set) {
      set = new Set<string>([product.id, product.slug]);
      aliasesById.set(product.id, set);
    }
    set.add(key);
  }
  const result = new Map<string, string[]>();
  for (const [id, set] of aliasesById.entries()) {
    result.set(id, Array.from(set));
  }
  return result;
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
  let eligibleLines: EligiblePromoLine[] | undefined;
  if (input.items && input.items.length > 0) {
    const ids = Array.from(new Set(input.items.map((i) => i.productId)));
    const [productMap, catalog] = await Promise.all([
      store.findProductsByIds(ids),
      store.loadCustomizationCatalog
        ? store.loadCustomizationCatalog()
        : loadCustomizationCatalog(),
    ]);
    const computed = validateServerItemsAndStock(input.items, productMap, catalog);
    effectiveSubtotal = computed.subtotal;
    const aliases = buildAliasesByProductId(productMap);
    eligibleLines = computed.lineItems.map((li) => ({
      productId: li.productId,
      productAliases: aliases.get(li.productId),
      swatchId: li.swatchId,
      lineTotal: li.lineTotal,
    }));
  }

  const promo = await store.findPromotionByCode(normalized);
  const hasPriorOrder =
    promo?.firstOrderOnly && userId ? await store.hasUserPriorOrder(userId) : false;

  return evaluatePromotion(promo, {
    rawCode: input.code,
    subtotal: effectiveSubtotal,
    items: eligibleLines,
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
  const [productMap, catalog] = await Promise.all([
    uniqueIds.length > 0 ? store.findProductsByIds(uniqueIds) : Promise.resolve(new Map()),
    store.loadCustomizationCatalog
      ? store.loadCustomizationCatalog()
      : loadCustomizationCatalog(),
  ]);

  const { lineItems, subtotal, stockErrors } = validateServerItemsAndStock(
    input.items,
    productMap,
    catalog
  );

  const aliases = buildAliasesByProductId(productMap);
  const eligibleLines: EligiblePromoLine[] = lineItems.map((li) => ({
    productId: li.productId,
    productAliases: aliases.get(li.productId),
    swatchId: li.swatchId,
    lineTotal: li.lineTotal,
  }));

  let promoResult: PromoValidationResult | null = null;
  let promotionSource: 'coupon' | 'automatic' | null = null;
  let autoPromoSuppressed = false;

  const trimmedPromo = input.promoCode?.trim() || '';
  if (trimmedPromo.length > 0) {
    const normalized = normalizePromoCode(trimmedPromo);
    const promo = await store.findPromotionByCode(normalized);
    const hasPriorOrder =
      promo?.firstOrderOnly && userId ? await store.hasUserPriorOrder(userId) : false;
    promoResult = evaluatePromotion(promo, {
      rawCode: trimmedPromo,
      subtotal,
      items: eligibleLines,
      isAuthenticated: Boolean(userId),
      hasPriorOrder,
      now,
    });
    if (promoResult.valid) {
      promotionSource = 'coupon';
      if (store.findActiveAutomaticPromotions) {
        const autoCandidates = await store.findActiveAutomaticPromotions(now);
        autoPromoSuppressed = autoCandidates.length > 0;
      }
    }
  } else if (store.findActiveAutomaticPromotions && lineItems.length > 0) {
    const autoCandidates = await store.findActiveAutomaticPromotions(now);
    const needsFirstOrderCheck = autoCandidates.some((p) => p.firstOrderOnly);
    const hasPriorOrder =
      needsFirstOrderCheck && userId ? await store.hasUserPriorOrder(userId) : false;
    const autoWinner = selectBestAutomaticPromotion(autoCandidates, {
      subtotal,
      items: eligibleLines,
      isAuthenticated: Boolean(userId),
      hasPriorOrder,
      now,
    });
    if (autoWinner) {
      promoResult = autoWinner.result;
      promotionSource = 'automatic';
    }
  }

  const appliedPromoCode =
    promoResult?.valid && promotionSource !== 'automatic'
      ? promoResult.normalizedCode
      : null;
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
    promotionSource,
    appliedPromotionTitle: promoResult?.valid ? promoResult.title ?? null : null,
    appliedPromotionScope: promoResult?.valid ? promoResult.scope ?? 'store' : null,
    eligibleSubtotal: promoResult?.valid ? promoResult.eligibleSubtotal ?? subtotal : 0,
    autoPromoSuppressed,
    stockValidation: {
      valid: stockErrors.length === 0,
      errors: stockErrors,
    },
  };
}
