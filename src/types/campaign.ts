import { z } from 'zod';
import type { EyewearProduct } from '@/types/eyewear';

export const CAMPAIGN_PLACEMENTS = [
  'hero',
  'promo_row',
  'defense_row',
  'dual_feature',
] as const;
export type CampaignPlacement = (typeof CAMPAIGN_PLACEMENTS)[number];

export const CAMPAIGN_DISPLAY_MODES = ['banner_only', 'banner_and_products'] as const;
export type CampaignDisplayMode = (typeof CAMPAIGN_DISPLAY_MODES)[number];

export const CAMPAIGN_PRODUCT_SELECTION_METHODS = [
  'manual',
  'collection',
  'automatic',
] as const;
export type CampaignProductSelectionMethod =
  (typeof CAMPAIGN_PRODUCT_SELECTION_METHODS)[number];

export const CAMPAIGN_AUTO_RULES = [
  'new_arrivals',
  'best_sellers',
  'featured',
] as const;
export type CampaignAutoRule = (typeof CAMPAIGN_AUTO_RULES)[number];

export const CAMPAIGN_AUTO_SORTS = [
  'default',
  'newest',
  'price_asc',
  'price_desc',
  'rating',
] as const;
export type CampaignAutoSort = (typeof CAMPAIGN_AUTO_SORTS)[number];

export const CAMPAIGN_AUTO_RULE_META: Record<
  CampaignAutoRule,
  { label: string; description: string }
> = {
  new_arrivals: {
    label: 'New Arrivals',
    description: 'Active frames tagged as new arrivals.',
  },
  best_sellers: {
    label: 'Best Sellers',
    description:
      'Ranked by real non-cancelled order sales when orders exist; otherwise active frames tagged best-sellers.',
  },
  featured: {
    label: 'Featured Products',
    description: 'Active frames with a merchandising badge or tagged premium / best-sellers.',
  },
};

export const CAMPAIGN_AUTO_SORT_LABELS: Record<CampaignAutoSort, string> = {
  default: 'Rule default order',
  newest: 'Newest first',
  price_asc: 'Price: Low to High',
  price_desc: 'Price: High to Low',
  rating: 'Highest Rated',
};

export const CAMPAIGN_MIN_PRODUCTS = 1;
export const CAMPAIGN_MAX_PRODUCTS = 24;
export const CAMPAIGN_DEFAULT_MAX_PRODUCTS = 8;

export const CAMPAIGN_LINK_TYPES = [
  'none',
  'campaign',
  'promotion',
  'collection',
  'products',
  'custom_url',
] as const;
export type CampaignLinkType = (typeof CAMPAIGN_LINK_TYPES)[number];

export const CAMPAIGN_THEME_VARIANTS = [
  'light',
  'teal',
  'ice',
  'dark',
  'amber',
  'accent',
] as const;
export type CampaignThemeVariant = (typeof CAMPAIGN_THEME_VARIANTS)[number];

export const CAMPAIGN_IMAGE_ASPECTS = [
  'auto',
  '16/9',
  '16/10',
  '4/3',
  '3/2',
  '1/1',
  '4/5',
] as const;
export type CampaignImageAspect = (typeof CAMPAIGN_IMAGE_ASPECTS)[number];

export const CAMPAIGN_SCHEDULE_STATUSES = [
  'active',
  'scheduled',
  'expired',
  'paused',
  'archived',
] as const;
export type CampaignScheduleStatus = (typeof CAMPAIGN_SCHEDULE_STATUSES)[number];

export const CAMPAIGN_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/;

export const CAMPAIGN_PLACEMENT_META: Record<
  CampaignPlacement,
  {
    label: string;
    description: string;
    recommendedDesktop: string;
    recommendedTablet: string;
    recommendedMobile: string;
  }
> = {
  hero: {
    label: 'Homepage Hero',
    description: 'Primary full-width hero banner at the top of the storefront.',
    recommendedDesktop: '16:9 (1600×900)',
    recommendedTablet: '16:10 (1200×750)',
    recommendedMobile: '4:3 or 4:5 (900×720)',
  },
  promo_row: {
    label: 'Seasonal Promo Cards',
    description: 'Three-column promotional editorial row below Best Sellers.',
    recommendedDesktop: '4:3 (1200×900)',
    recommendedTablet: '4:3 (960×720)',
    recommendedMobile: '4:3 (800×600)',
  },
  defense_row: {
    label: 'Lens Defense Cards',
    description: 'Feature cards for Night Driving, All-In-One Protection, and Blue Light.',
    recommendedDesktop: '4:3 (1200×900)',
    recommendedTablet: '4:3 (960×720)',
    recommendedMobile: '4:3 (800×600)',
  },
  dual_feature: {
    label: 'Dual Feature Split',
    description: 'Two side-by-side lifestyle and mission feature blocks.',
    recommendedDesktop: '4:3 or 1:1 (1000×900)',
    recommendedTablet: '4:3 (900×675)',
    recommendedMobile: '4:3 (800×600)',
  },
};

export interface CampaignDeviceImage {
  url: string;
  alt: string;
  focalX: number;
  focalY: number;
  aspectRatio?: CampaignImageAspect;
  width?: number | null;
  height?: number | null;
  mimeType?: string;
  fileSize?: number;
  storageKey?: string;
}

export interface CampaignResponsiveMedia {
  desktop: CampaignDeviceImage;
  tablet?: CampaignDeviceImage | null;
  mobile?: CampaignDeviceImage | null;
}

export interface CampaignLinkedPromotionSummary {
  id: string;
  code: string | null;
  title: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  promotionType: 'coupon' | 'automatic';
  visibility: 'public' | 'private';
  badgeText: string;
  announcementText: string;
  endsAt: string;
}

export interface CampaignDto {
  id: string;
  slug: string;
  placement: CampaignPlacement;
  title: string;
  subtitle: string;
  eyebrow: string;
  description: string;
  badgeText: string;
  ctaLabel: string;
  ctaHref: string;
  themeVariant: CampaignThemeVariant;
  linkType: CampaignLinkType;
  promotionId: string | null;
  collectionSlug: string;
  featuredProductIds: string[];
  displayMode: CampaignDisplayMode;
  productSelectionMethod: CampaignProductSelectionMethod;
  productCollectionSlug: string;
  automaticRule: CampaignAutoRule;
  automaticSort: CampaignAutoSort;
  maxProducts: number;
  resolvedProducts?: EyewearProduct[];
  media: CampaignResponsiveMedia;
  displayOrder: number;
  isActive: boolean;
  isArchived?: boolean;
  archivedAt?: string | null;
  showOnStorefront: boolean;
  startsAt: string | null;
  endsAt: string | null;
  scheduleStatus: CampaignScheduleStatus;
  linkedPromotion?: CampaignLinkedPromotionSummary | null;
  createdAt?: string;
  updatedAt?: string;
}

export function isSafeCampaignUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return true;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeCampaignImageUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function clampFocal(value: number | undefined | null, fallback = 50): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function formatFocalPoint(
  image: Pick<CampaignDeviceImage, 'focalX' | 'focalY'> | null | undefined
): string {
  return `${clampFocal(image?.focalX)}% ${clampFocal(image?.focalY)}%`;
}

export function resolveCampaignImageForDevice(
  media: CampaignResponsiveMedia,
  device: 'desktop' | 'tablet' | 'mobile'
): CampaignDeviceImage {
  if (device === 'mobile' && media.mobile?.url) return media.mobile;
  if (device === 'tablet' && media.tablet?.url) return media.tablet;
  return media.desktop;
}

const SAFE_COLLECTION_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,118}[a-z0-9]?$/;

export function getCampaignLandingPath(slug: string | undefined | null): string | null {
  const safeSlug = slug?.trim().toLowerCase() ?? '';
  if (!safeSlug || !CAMPAIGN_SLUG_REGEX.test(safeSlug)) return null;
  return `/campaigns/${safeSlug}`;
}

export function isExternalCampaignUrl(href: string): boolean {
  const value = href.trim();
  return value.startsWith('http://') || value.startsWith('https://');
}

export function resolveCampaignHref(campaign: Pick<
  CampaignDto,
  'linkType' | 'ctaHref' | 'collectionSlug' | 'featuredProductIds'
> & {
  slug?: string;
  displayMode?: CampaignDisplayMode;
}): string {
  const safeSlug = campaign.collectionSlug?.trim().toLowerCase() ?? '';
  const landingPath = getCampaignLandingPath(campaign.slug);

  if (campaign.linkType === 'campaign') {
    if (landingPath) return landingPath;
    if (campaign.ctaHref && isSafeCampaignUrl(campaign.ctaHref)) {
      return campaign.ctaHref;
    }
    if (safeSlug && SAFE_COLLECTION_SLUG_REGEX.test(safeSlug)) {
      return `/collections/${safeSlug}`;
    }
    return '/collections/all-frames';
  }
  if (campaign.linkType === 'collection' && safeSlug && SAFE_COLLECTION_SLUG_REGEX.test(safeSlug)) {
    return `/collections/${safeSlug}`;
  }
  if (campaign.linkType === 'promotion') {
    if (campaign.ctaHref && isSafeCampaignUrl(campaign.ctaHref)) {
      return campaign.ctaHref;
    }
    if (safeSlug && SAFE_COLLECTION_SLUG_REGEX.test(safeSlug)) {
      return `/collections/${safeSlug}`;
    }
    return '/collections/friends-and-family-sale';
  }
  if (campaign.linkType === 'products') {
    if (campaign.featuredProductIds.length === 1) {
      const target = campaign.featuredProductIds[0].trim();
      if (target && /^[a-zA-Z0-9_-]{1,120}$/.test(target)) {
        return `/products/${encodeURIComponent(target)}`;
      }
    }
    if (campaign.ctaHref && isSafeCampaignUrl(campaign.ctaHref)) {
      return campaign.ctaHref;
    }
    if (safeSlug && SAFE_COLLECTION_SLUG_REGEX.test(safeSlug)) {
      return `/collections/${safeSlug}`;
    }
    if (landingPath) return landingPath;
    return '/collections/all-frames';
  }
  if (campaign.linkType === 'custom_url' && campaign.ctaHref && isSafeCampaignUrl(campaign.ctaHref)) {
    return campaign.ctaHref;
  }
  if (campaign.ctaHref && isSafeCampaignUrl(campaign.ctaHref)) {
    return campaign.ctaHref;
  }
  if (safeSlug && SAFE_COLLECTION_SLUG_REGEX.test(safeSlug)) {
    return `/collections/${safeSlug}`;
  }
  if (campaign.displayMode === 'banner_and_products' && landingPath) {
    return landingPath;
  }
  return '/collections/all-frames';
}

export function getCampaignScheduleStatus(
  campaign: {
    isActive: boolean;
    isArchived?: boolean;
    startsAt?: Date | string | null;
    endsAt?: Date | string | null;
  },
  now: Date = new Date()
): CampaignScheduleStatus {
  if (campaign.isArchived) return 'archived';
  if (!campaign.isActive) return 'paused';
  const nowMs = now.getTime();
  if (campaign.startsAt) {
    const start =
      campaign.startsAt instanceof Date ? campaign.startsAt : new Date(campaign.startsAt);
    if (!Number.isNaN(start.getTime()) && nowMs < start.getTime()) return 'scheduled';
  }
  if (campaign.endsAt) {
    const end =
      campaign.endsAt instanceof Date ? campaign.endsAt : new Date(campaign.endsAt);
    if (!Number.isNaN(end.getTime()) && nowMs > end.getTime()) return 'expired';
  }
  return 'active';
}

export const campaignDeviceImageSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Image URL is required.')
    .max(1000)
    .refine(isSafeCampaignImageUrl, {
      message: 'Image URL must be a relative path or an http(s) URL.',
    }),
  alt: z.string().trim().max(240, 'Alt text must be 240 characters or fewer.').default(''),
  focalX: z.number().finite().min(0).max(100).default(50),
  focalY: z.number().finite().min(0).max(100).default(50),
  aspectRatio: z.enum(CAMPAIGN_IMAGE_ASPECTS).optional(),
  width: z.number().int().positive().max(20_000).nullable().optional(),
  height: z.number().int().positive().max(20_000).nullable().optional(),
  mimeType: z.string().trim().max(80).optional(),
  fileSize: z.number().int().nonnegative().max(50_000_000).optional(),
  storageKey: z.string().trim().max(300).optional(),
});

export const campaignResponsiveMediaSchema = z.object({
  desktop: campaignDeviceImageSchema,
  tablet: campaignDeviceImageSchema.nullable().optional(),
  mobile: campaignDeviceImageSchema.nullable().optional(),
});

const nullableIsoDateSchema = z
  .string()
  .trim()
  .nullable()
  .optional()
  .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
    message: 'Must be a valid date/time.',
  });

const campaignBaseSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      CAMPAIGN_SLUG_REGEX,
      'Slug must be 3–80 lowercase letters, numbers, or hyphens.'
    ),
  placement: z.enum(CAMPAIGN_PLACEMENTS),
  title: z.string().trim().min(1, 'Title is required.').max(140),
  subtitle: z.string().trim().max(200).default(''),
  eyebrow: z.string().trim().max(60).default(''),
  description: z.string().trim().max(500).default(''),
  badgeText: z.string().trim().max(50).default(''),
  ctaLabel: z.string().trim().max(40).default('Shop Now'),
  ctaHref: z
    .string()
    .trim()
    .max(500)
    .default('')
    .refine(isSafeCampaignUrl, {
      message: 'Link URL must be a relative path or an http(s) URL.',
    }),
  themeVariant: z.enum(CAMPAIGN_THEME_VARIANTS).default('light'),
  linkType: z.enum(CAMPAIGN_LINK_TYPES).default('none'),
  promotionId: z.string().trim().max(64).nullable().optional(),
  collectionSlug: z.string().trim().max(120).default(''),
  featuredProductIds: z.array(z.string().trim().min(1).max(120)).max(24).default([]),
  displayMode: z.enum(CAMPAIGN_DISPLAY_MODES).default('banner_only'),
  productSelectionMethod: z.enum(CAMPAIGN_PRODUCT_SELECTION_METHODS).default('manual'),
  productCollectionSlug: z.string().trim().toLowerCase().max(120).default(''),
  automaticRule: z.enum(CAMPAIGN_AUTO_RULES).default('new_arrivals'),
  automaticSort: z.enum(CAMPAIGN_AUTO_SORTS).default('default'),
  maxProducts: z
    .number()
    .int()
    .min(CAMPAIGN_MIN_PRODUCTS)
    .max(CAMPAIGN_MAX_PRODUCTS)
    .default(CAMPAIGN_DEFAULT_MAX_PRODUCTS),
  media: campaignResponsiveMediaSchema,
  displayOrder: z.number().int().min(0).max(1000).default(0),
  isActive: z.boolean().default(true),
  showOnStorefront: z.boolean().default(true),
  startsAt: nullableIsoDateSchema,
  endsAt: nullableIsoDateSchema,
});

export const createCampaignSchema = campaignBaseSchema.superRefine((data, ctx) => {
  if (data.startsAt && data.endsAt && Date.parse(data.endsAt) <= Date.parse(data.startsAt)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endsAt'],
      message: 'End date must be strictly after start date.',
    });
  }
  if (data.linkType === 'collection' && !data.collectionSlug.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['collectionSlug'],
      message: 'Select a collection slug when link type is Collection.',
    });
  }
  if (data.linkType === 'promotion' && !data.promotionId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['promotionId'],
      message: 'Select a promotion when link type is Promotion.',
    });
  }
  if (data.linkType === 'custom_url' && !data.ctaHref.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['ctaHref'],
      message: 'Provide a destination URL when link type is Custom URL.',
    });
  }
  if (
    (data.displayMode === 'banner_and_products' || data.linkType === 'campaign') &&
    data.productSelectionMethod === 'collection' &&
    !data.productCollectionSlug.trim()
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['productCollectionSlug'],
      message: 'Select a collection when product selection method is Collection.',
    });
  }
});

export const updateCampaignSchema = z
  .object({
    placement: z.enum(CAMPAIGN_PLACEMENTS).optional(),
    title: z.string().trim().min(1, 'Title is required.').max(140).optional(),
    subtitle: z.string().trim().max(200).optional(),
    eyebrow: z.string().trim().max(60).optional(),
    description: z.string().trim().max(500).optional(),
    badgeText: z.string().trim().max(50).optional(),
    ctaLabel: z.string().trim().max(40).optional(),
    ctaHref: z
      .string()
      .trim()
      .max(500)
      .refine(isSafeCampaignUrl, {
        message: 'Link URL must be a relative path or an http(s) URL.',
      })
      .optional(),
    themeVariant: z.enum(CAMPAIGN_THEME_VARIANTS).optional(),
    linkType: z.enum(CAMPAIGN_LINK_TYPES).optional(),
    promotionId: z.string().trim().max(64).nullable().optional(),
    collectionSlug: z.string().trim().max(120).optional(),
    featuredProductIds: z.array(z.string().trim().min(1).max(120)).max(24).optional(),
    displayMode: z.enum(CAMPAIGN_DISPLAY_MODES).optional(),
    productSelectionMethod: z.enum(CAMPAIGN_PRODUCT_SELECTION_METHODS).optional(),
    productCollectionSlug: z.string().trim().toLowerCase().max(120).optional(),
    automaticRule: z.enum(CAMPAIGN_AUTO_RULES).optional(),
    automaticSort: z.enum(CAMPAIGN_AUTO_SORTS).optional(),
    maxProducts: z
      .number()
      .int()
      .min(CAMPAIGN_MIN_PRODUCTS)
      .max(CAMPAIGN_MAX_PRODUCTS)
      .optional(),
    media: campaignResponsiveMediaSchema.optional(),
    displayOrder: z.number().int().min(0).max(1000).optional(),
    isActive: z.boolean().optional(),
    isArchived: z.boolean().optional(),
    showOnStorefront: z.boolean().optional(),
    startsAt: nullableIsoDateSchema,
    endsAt: nullableIsoDateSchema,
  })
  .superRefine((data, ctx) => {
    if (data.startsAt && data.endsAt && Date.parse(data.endsAt) <= Date.parse(data.startsAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'End date must be strictly after start date.',
      });
    }
  });

export const reorderCampaignsSchema = z.object({
  placement: z.enum(CAMPAIGN_PLACEMENTS),
  orderedIds: z.array(z.string().trim().min(1).max(64)).min(1).max(100),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;
export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;
export type ReorderCampaignsInput = z.infer<typeof reorderCampaignsSchema>;
