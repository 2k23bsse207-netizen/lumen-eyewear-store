import { z } from 'zod';

export const PROMOTION_TYPES = ['coupon', 'automatic'] as const;
export type PromotionType = (typeof PROMOTION_TYPES)[number];

export const PROMOTION_VISIBILITIES = ['public', 'private'] as const;
export type PromotionVisibility = (typeof PROMOTION_VISIBILITIES)[number];

export const PROMOTION_SCOPES = ['store', 'products', 'variants'] as const;
export type PromotionScope = (typeof PROMOTION_SCOPES)[number];

export const DISCOUNT_TYPES = ['percentage', 'fixed'] as const;
export type PromotionDiscountType = (typeof DISCOUNT_TYPES)[number];

export const PROMOTION_SCHEDULE_STATUSES = [
  'active',
  'scheduled',
  'expired',
  'paused',
  'exhausted',
  'archived',
] as const;
export type PromotionScheduleStatus = (typeof PROMOTION_SCHEDULE_STATUSES)[number];

export const PROMO_CODE_REGEX = /^[A-Z0-9_-]{2,32}$/;

export interface PromotionTargetVariant {
  productId: string;
  swatchId: string;
}

export interface PromotionSummaryCopy {
  title: string;
  description: string;
  badgeText: string;
  announcementText: string;
  ctaLabel: string;
}

export interface PromotionDto extends PromotionSummaryCopy {
  id: string;
  code: string;
  promotionType: PromotionType;
  visibility: PromotionVisibility;
  discountType: PromotionDiscountType;
  discountValue: number;
  minSubtotal: number;
  firstOrderOnly: boolean;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  isArchived?: boolean;
  archivedAt?: string | null;
  maxRedemptions: number | null;
  usageCount: number;
  scope: PromotionScope;
  targetProductIds: string[];
  targetVariants: PromotionTargetVariant[];
  priority: number;
  showInAnnouncementBar: boolean;
  stackable: false;
  scheduleStatus: PromotionScheduleStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface StorefrontPromotionDto {
  id: string;
  code: string | null;
  promotionType: PromotionType;
  discountType: PromotionDiscountType;
  discountValue: number;
  minSubtotal: number;
  firstOrderOnly: boolean;
  startsAt: string;
  endsAt: string;
  scope: PromotionScope;
  targetProductIds: string[];
  targetVariants: PromotionTargetVariant[];
  priority: number;
  title: string;
  description: string;
  badgeText: string;
  announcementText: string;
  ctaLabel: string;
  showInAnnouncementBar: boolean;
}

export interface PromotionConflictWarning {
  severity: 'error' | 'warning';
  code:
    | 'AUTO_OVERLAP_STOREWIDE'
    | 'AUTO_OVERLAP_PRODUCT'
    | 'AUTO_OVERLAP_VARIANT'
    | 'PRIORITY_TIE';
  otherPromotionId: string;
  otherPromotionCode: string;
  otherPromotionTitle: string;
  message: string;
}

export interface PromotionPreviewAffectedItem {
  productId: string;
  productSlug: string;
  productName: string;
  swatchId: string;
  swatchName: string;
  basePrice: number;
  discountAmount: number;
  discountedPrice: number;
  savingsPercent: number;
  matchedBy: 'store' | 'product' | 'variant';
}

export interface PromotionPreviewResult {
  scope: PromotionScope;
  discountType: PromotionDiscountType;
  discountValue: number;
  eligibleProductCount: number;
  eligibleVariantCount: number;
  sampleOrderSubtotal: number;
  sampleDiscountAmount: number;
  sampleTotalAfterDiscount: number;
  affectedItems: PromotionPreviewAffectedItem[];
  conflicts: PromotionConflictWarning[];
}

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function dedupeProductIds(ids: readonly string[] | undefined | null): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function dedupeTargetVariants(
  variants: readonly PromotionTargetVariant[] | undefined | null
): PromotionTargetVariant[] {
  if (!Array.isArray(variants)) return [];
  const seen = new Set<string>();
  const out: PromotionTargetVariant[] = [];
  for (const entry of variants) {
    const productId = String(entry?.productId ?? '').trim();
    const swatchId = String(entry?.swatchId ?? '').trim();
    if (!productId || !swatchId) continue;
    const key = `${productId}::${swatchId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ productId, swatchId });
  }
  return out;
}

export function generateAutomaticPromoCode(seed?: string): string {
  const cleaned = (seed ?? 'OFFER')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const base = cleaned ? `AUTO_${cleaned}_${rand}` : `AUTO_${rand}`;
  return base.slice(0, 32);
}

export function getPromotionScheduleStatus(
  promo: {
    isActive: boolean;
    isArchived?: boolean;
    startsAt: Date | string;
    endsAt: Date | string;
    maxRedemptions?: number | null;
    usageCount?: number;
  },
  now: Date = new Date()
): PromotionScheduleStatus {
  if (promo.isArchived) return 'archived';
  if (!promo.isActive) return 'paused';
  const start = promo.startsAt instanceof Date ? promo.startsAt : new Date(promo.startsAt);
  const end = promo.endsAt instanceof Date ? promo.endsAt : new Date(promo.endsAt);
  const nowMs = now.getTime();
  if (
    typeof promo.maxRedemptions === 'number' &&
    (promo.usageCount ?? 0) >= promo.maxRedemptions
  ) {
    return 'exhausted';
  }
  if (nowMs < start.getTime()) return 'scheduled';
  if (nowMs > end.getTime()) return 'expired';
  return 'active';
}

export function isPromotionWindowActive(
  promo: {
    isActive: boolean;
    isArchived?: boolean;
    startsAt: Date | string;
    endsAt: Date | string;
    maxRedemptions?: number | null;
    usageCount?: number;
  },
  now: Date = new Date()
): boolean {
  return getPromotionScheduleStatus(promo, now) === 'active';
}

export function matchesPromotionTarget(
  promo: {
    scope?: PromotionScope | null;
    targetProductIds?: readonly string[];
    targetVariants?: readonly PromotionTargetVariant[];
  },
  item: {
    productId: string;
    productAliases?: readonly string[];
    swatchId: string;
  }
): 'store' | 'product' | 'variant' | null {
  const scope = promo.scope ?? 'store';
  if (scope === 'store') return 'store';

  const candidates = new Set<string>([item.productId]);
  if (item.productAliases) {
    for (const alias of item.productAliases) {
      if (alias) candidates.add(alias);
    }
  }

  if (scope === 'products') {
    const targets = promo.targetProductIds ?? [];
    return targets.some((id) => candidates.has(id)) ? 'product' : null;
  }

  const targetVariants = promo.targetVariants ?? [];
  return targetVariants.some(
    (v) => candidates.has(v.productId) && v.swatchId === item.swatchId
  )
    ? 'variant'
    : null;
}

export function formatPromotionBenefit(
  discountType: PromotionDiscountType,
  discountValue: number
): string {
  if (discountType === 'percentage') {
    const formatted = Number.isInteger(discountValue)
      ? String(discountValue)
      : discountValue.toFixed(2);
    return `${formatted}% off`;
  }
  return `$${discountValue.toFixed(2)} off`;
}

export const targetVariantSchema = z.object({
  productId: z.string().trim().min(1, 'Product ID is required.').max(120),
  swatchId: z.string().trim().min(1, 'Variant swatch ID is required.').max(120),
});

const isoDateField = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Must be a valid date/time.',
  });

const promotionBaseSchema = z.object({
  code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
  promotionType: z.enum(PROMOTION_TYPES).default('coupon'),
  visibility: z.enum(PROMOTION_VISIBILITIES).default('public'),
  title: z.string().trim().max(120, 'Title must be 120 characters or fewer.').default(''),
  description: z
    .string()
    .trim()
    .max(400, 'Description must be 400 characters or fewer.')
    .default(''),
  badgeText: z.string().trim().max(40, 'Badge must be 40 characters or fewer.').default(''),
  announcementText: z
    .string()
    .trim()
    .max(180, 'Announcement text must be 180 characters or fewer.')
    .default(''),
  ctaLabel: z.string().trim().max(40, 'CTA label must be 40 characters or fewer.').default(''),
  discountType: z.enum(DISCOUNT_TYPES),
  discountValue: z
    .number({ message: 'Discount value must be a number.' })
    .finite('Discount value must be finite.')
    .min(0.01, 'Discount value must be greater than 0.')
    .max(10_000, 'Discount value is too large.'),
  minSubtotal: z
    .number({ message: 'Minimum subtotal must be a number.' })
    .finite()
    .min(0, 'Minimum subtotal cannot be negative.')
    .max(100_000)
    .default(0),
  firstOrderOnly: z.boolean().default(false),
  startsAt: isoDateField,
  endsAt: isoDateField,
  isActive: z.boolean().default(true),
  maxRedemptions: z
    .number()
    .int('Usage limit must be a whole number.')
    .min(1, 'Usage limit must be at least 1.')
    .max(1_000_000)
    .nullable()
    .optional(),
  scope: z.enum(PROMOTION_SCOPES).default('store'),
  targetProductIds: z.array(z.string().trim().min(1).max(120)).max(500).default([]),
  targetVariants: z.array(targetVariantSchema).max(1000).default([]),
  priority: z.number().int().min(0).max(1000).default(0),
  showInAnnouncementBar: z.boolean().default(false),
});

function refinePromotionRules(
  data: {
    code?: string;
    promotionType: PromotionType;
    discountType: PromotionDiscountType;
    discountValue: number;
    startsAt?: string;
    endsAt?: string;
    scope: PromotionScope;
    targetProductIds: string[];
    targetVariants: PromotionTargetVariant[];
  },
  ctx: z.RefinementCtx,
  requireCodeForCoupon: boolean
) {
  if (requireCodeForCoupon && data.promotionType === 'coupon') {
    if (!data.code || !PROMO_CODE_REGEX.test(data.code)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['code'],
        message: 'Coupon code must be 2–32 uppercase letters, numbers, hyphens, or underscores.',
      });
    }
  } else if (data.code && data.code.length > 0 && !PROMO_CODE_REGEX.test(data.code)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['code'],
      message: 'Code must be 2–32 uppercase letters, numbers, hyphens, or underscores.',
    });
  }

  if (data.discountType === 'percentage' && data.discountValue > 100) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['discountValue'],
      message: 'Percentage discount cannot exceed 100%.',
    });
  }

  if (data.startsAt && data.endsAt) {
    if (Date.parse(data.endsAt) <= Date.parse(data.startsAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'End date must be strictly after start date.',
      });
    }
  }

  if (data.scope === 'products' && data.targetProductIds.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['targetProductIds'],
      message: 'Select at least one product when targeting selected products.',
    });
  }

  if (data.scope === 'variants' && data.targetVariants.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['targetVariants'],
      message: 'Select at least one product variant when targeting individual variants.',
    });
  }
}

export const createPromotionSchema = promotionBaseSchema.superRefine((data, ctx) => {
  refinePromotionRules(data, ctx, true);
});

export const updatePromotionSchema = z
  .object({
    code: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .optional(),
    promotionType: z.enum(PROMOTION_TYPES).optional(),
    visibility: z.enum(PROMOTION_VISIBILITIES).optional(),
    title: z.string().trim().max(120, 'Title must be 120 characters or fewer.').optional(),
    description: z
      .string()
      .trim()
      .max(400, 'Description must be 400 characters or fewer.')
      .optional(),
    badgeText: z.string().trim().max(40, 'Badge must be 40 characters or fewer.').optional(),
    announcementText: z
      .string()
      .trim()
      .max(180, 'Announcement text must be 180 characters or fewer.')
      .optional(),
    ctaLabel: z.string().trim().max(40, 'CTA label must be 40 characters or fewer.').optional(),
    discountType: z.enum(DISCOUNT_TYPES).optional(),
    discountValue: z
      .number({ message: 'Discount value must be a number.' })
      .finite('Discount value must be finite.')
      .min(0.01, 'Discount value must be greater than 0.')
      .max(10_000, 'Discount value is too large.')
      .optional(),
    minSubtotal: z
      .number({ message: 'Minimum subtotal must be a number.' })
      .finite()
      .min(0, 'Minimum subtotal cannot be negative.')
      .max(100_000)
      .optional(),
    firstOrderOnly: z.boolean().optional(),
    startsAt: isoDateField.optional(),
    endsAt: isoDateField.optional(),
    isActive: z.boolean().optional(),
    isArchived: z.boolean().optional(),
    maxRedemptions: z
      .number()
      .int('Usage limit must be a whole number.')
      .min(1, 'Usage limit must be at least 1.')
      .max(1_000_000)
      .nullable()
      .optional(),
    scope: z.enum(PROMOTION_SCOPES).optional(),
    targetProductIds: z.array(z.string().trim().min(1).max(120)).max(500).optional(),
    targetVariants: z.array(targetVariantSchema).max(1000).optional(),
    priority: z.number().int().min(0).max(1000).optional(),
    showInAnnouncementBar: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.code && data.code.length > 0 && !PROMO_CODE_REGEX.test(data.code)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['code'],
        message: 'Code must be 2–32 uppercase letters, numbers, hyphens, or underscores.',
      });
    }
    if (
      data.discountType === 'percentage' &&
      typeof data.discountValue === 'number' &&
      data.discountValue > 100
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discountValue'],
        message: 'Percentage discount cannot exceed 100%.',
      });
    }
    if (data.startsAt && data.endsAt && Date.parse(data.endsAt) <= Date.parse(data.startsAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'End date must be strictly after start date.',
      });
    }
  });

export const previewPromotionSchema = z.object({
  excludeId: z.string().trim().max(64).optional(),
  promotionType: z.enum(PROMOTION_TYPES).default('coupon'),
  visibility: z.enum(PROMOTION_VISIBILITIES).default('public'),
  discountType: z.enum(DISCOUNT_TYPES),
  discountValue: z.number().finite().min(0.01).max(10_000),
  minSubtotal: z.number().finite().min(0).max(100_000).default(0),
  scope: z.enum(PROMOTION_SCOPES).default('store'),
  targetProductIds: z.array(z.string().trim().min(1).max(120)).max(500).default([]),
  targetVariants: z.array(targetVariantSchema).max(1000).default([]),
  startsAt: isoDateField.optional(),
  endsAt: isoDateField.optional(),
  isActive: z.boolean().default(true),
  priority: z.number().int().min(0).max(1000).default(0),
});

export type CreatePromotionInput = z.infer<typeof createPromotionSchema>;
export type UpdatePromotionInput = z.infer<typeof updatePromotionSchema>;
export type PreviewPromotionInput = z.infer<typeof previewPromotionSchema>;
