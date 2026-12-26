import { Schema } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';
import {
  CAMPAIGN_AUTO_RULES,
  CAMPAIGN_AUTO_SORTS,
  CAMPAIGN_DEFAULT_MAX_PRODUCTS,
  CAMPAIGN_DISPLAY_MODES,
  CAMPAIGN_IMAGE_ASPECTS,
  CAMPAIGN_LINK_TYPES,
  CAMPAIGN_MAX_PRODUCTS,
  CAMPAIGN_MIN_PRODUCTS,
  CAMPAIGN_PLACEMENTS,
  CAMPAIGN_PRODUCT_SELECTION_METHODS,
  CAMPAIGN_SLUG_REGEX,
  CAMPAIGN_THEME_VARIANTS,
  clampFocal,
  isSafeCampaignImageUrl,
  isSafeCampaignUrl,
  type CampaignAutoRule,
  type CampaignAutoSort,
  type CampaignDeviceImage,
  type CampaignDisplayMode,
  type CampaignLinkType,
  type CampaignPlacement,
  type CampaignProductSelectionMethod,
  type CampaignResponsiveMedia,
  type CampaignThemeVariant,
} from '@/types/campaign';

export interface ICampaign {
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
  promotionId?: string | null;
  collectionSlug: string;
  featuredProductIds: string[];
  displayMode?: CampaignDisplayMode;
  productSelectionMethod?: CampaignProductSelectionMethod;
  productCollectionSlug?: string;
  automaticRule?: CampaignAutoRule;
  automaticSort?: CampaignAutoSort;
  maxProducts?: number;
  media: CampaignResponsiveMedia;
  displayOrder: number;
  isActive: boolean;
  isArchived?: boolean;
  archivedAt?: Date | null;
  showOnStorefront: boolean;
  startsAt?: Date | null;
  endsAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const deviceImageSchema = new Schema<CampaignDeviceImage>(
  {
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
      validate: {
        validator: isSafeCampaignImageUrl,
        message: 'Campaign image URL must be a relative path or http(s) URL.',
      },
    },
    alt: {
      type: String,
      trim: true,
      default: '',
      maxlength: 240,
    },
    focalX: {
      type: Number,
      default: 50,
      min: 0,
      max: 100,
    },
    focalY: {
      type: Number,
      default: 50,
      min: 0,
      max: 100,
    },
    aspectRatio: {
      type: String,
      enum: CAMPAIGN_IMAGE_ASPECTS,
      default: undefined,
    },
    width: { type: Number, default: null, min: 1, max: 20_000 },
    height: { type: Number, default: null, min: 1, max: 20_000 },
    mimeType: { type: String, trim: true, maxlength: 80, default: undefined },
    fileSize: { type: Number, min: 0, max: 50_000_000, default: undefined },
    storageKey: { type: String, trim: true, maxlength: 300, default: undefined },
  },
  { _id: false }
);

const responsiveMediaSchema = new Schema<CampaignResponsiveMedia>(
  {
    desktop: { type: deviceImageSchema, required: true },
    tablet: { type: deviceImageSchema, default: null },
    mobile: { type: deviceImageSchema, default: null },
  },
  { _id: false }
);

const campaignSchema = new Schema<ICampaign>(
  {
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      match: [
        CAMPAIGN_SLUG_REGEX,
        'Campaign slug must be 3–80 lowercase alphanumeric or hyphen characters.',
      ],
    },
    placement: {
      type: String,
      required: true,
      enum: CAMPAIGN_PLACEMENTS,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: [140, 'Campaign title must be 140 characters or fewer.'],
    },
    subtitle: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Campaign subtitle must be 200 characters or fewer.'],
    },
    eyebrow: {
      type: String,
      trim: true,
      default: '',
      maxlength: [60, 'Campaign eyebrow must be 60 characters or fewer.'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Campaign description must be 500 characters or fewer.'],
    },
    badgeText: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Campaign badge must be 50 characters or fewer.'],
    },
    ctaLabel: {
      type: String,
      trim: true,
      default: 'Shop Now',
      maxlength: [40, 'Campaign CTA label must be 40 characters or fewer.'],
    },
    ctaHref: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
      validate: {
        validator: isSafeCampaignUrl,
        message: 'Campaign CTA URL must be a relative path or http(s) URL.',
      },
    },
    themeVariant: {
      type: String,
      enum: CAMPAIGN_THEME_VARIANTS,
      default: 'light',
    },
    linkType: {
      type: String,
      enum: CAMPAIGN_LINK_TYPES,
      default: 'none',
    },
    promotionId: {
      type: String,
      trim: true,
      default: null,
      maxlength: 64,
    },
    collectionSlug: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: 120,
    },
    featuredProductIds: {
      type: [{ type: String, trim: true, maxlength: 120 }],
      default: [],
    },
    displayMode: {
      type: String,
      enum: CAMPAIGN_DISPLAY_MODES,
      default: 'banner_only',
    },
    productSelectionMethod: {
      type: String,
      enum: CAMPAIGN_PRODUCT_SELECTION_METHODS,
      default: 'manual',
    },
    productCollectionSlug: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: 120,
    },
    automaticRule: {
      type: String,
      enum: CAMPAIGN_AUTO_RULES,
      default: 'new_arrivals',
    },
    automaticSort: {
      type: String,
      enum: CAMPAIGN_AUTO_SORTS,
      default: 'default',
    },
    maxProducts: {
      type: Number,
      default: CAMPAIGN_DEFAULT_MAX_PRODUCTS,
      min: CAMPAIGN_MIN_PRODUCTS,
      max: CAMPAIGN_MAX_PRODUCTS,
      validate: {
        validator: Number.isInteger,
        message: 'Campaign maxProducts must be a whole integer.',
      },
    },
    media: {
      type: responsiveMediaSchema,
      required: true,
    },
    displayOrder: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: 1000,
      validate: {
        validator: Number.isInteger,
        message: 'Campaign displayOrder must be a whole integer.',
      },
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    showOnStorefront: {
      type: Boolean,
      required: true,
      default: true,
    },
    startsAt: {
      type: Date,
      default: null,
    },
    endsAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

campaignSchema.pre('validate', function () {
  if (this.startsAt && this.endsAt && this.endsAt <= this.startsAt) {
    throw new Error('Campaign endsAt must be strictly after startsAt.');
  }

  if (this.media?.desktop) {
    this.media.desktop.focalX = clampFocal(this.media.desktop.focalX);
    this.media.desktop.focalY = clampFocal(this.media.desktop.focalY);
  }
  if (this.media?.tablet) {
    this.media.tablet.focalX = clampFocal(this.media.tablet.focalX);
    this.media.tablet.focalY = clampFocal(this.media.tablet.focalY);
  }
  if (this.media?.mobile) {
    this.media.mobile.focalX = clampFocal(this.media.mobile.focalX);
    this.media.mobile.focalY = clampFocal(this.media.mobile.focalY);
  }

  this.featuredProductIds = Array.from(
    new Set((this.featuredProductIds ?? []).map((id) => id.trim()).filter(Boolean))
  );
});

campaignSchema.index({ slug: 1 }, { unique: true });
campaignSchema.index({ placement: 1, isActive: 1, displayOrder: 1 });
campaignSchema.index({ promotionId: 1 });

export const CampaignModel = getOrCreateModel<ICampaign>('Campaign', campaignSchema);
export { campaignSchema };
