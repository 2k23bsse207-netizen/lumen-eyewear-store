import { connectToDatabase } from '@/lib/db/mongoose';
import { CampaignModel, type ICampaign } from '@/models/Campaign';
import {
  DEFENSE_CARDS,
  EYEWEAR_EVERYONE_IMAGE_URL,
  GIFT_OF_SIGHT_IMAGE_URL,
  HERO_IMAGE_URL,
  SEASONAL_PROMO_CARDS,
} from '@/data/catalog';

/**
 * Pure builder for default homepage campaigns matching the Stage B/C storefront.
 * Opt-in storefront banner initialization only: never auto-runs on server boot
 * and does NOT write to MongoDB automatically — invoke
 * seedDefaultCampaignsIfMissing() explicitly only when initializing an empty
 * campaigns collection.
 */
export function buildDefaultCampaignPayloads(): Array<
  Omit<ICampaign, 'createdAt' | 'updatedAt'>
> {
  const hero: Omit<ICampaign, 'createdAt' | 'updatedAt'> = {
    slug: 'homepage-hero-primary',
    placement: 'hero',
    title: 'Everyday Eyewear, Thoughtfully Crafted',
    eyebrow: 'LUMEN EYEWEAR',
    subtitle: 'Optical & sun frames designed for clarity, comfort, and daily wear.',
    description: '',
    badgeText: '',
    ctaLabel: 'Shop now',
    ctaHref: '/collections/all-frames',
    themeVariant: 'ice',
    linkType: 'collection',
    promotionId: null,
    collectionSlug: 'all-frames',
    featuredProductIds: [],
    media: {
      desktop: {
        url: HERO_IMAGE_URL,
        alt: 'Two smiling models wearing prescription tortoiseshell round and crystal browline glasses',
        focalX: 78,
        focalY: 10,
        aspectRatio: '16/9',
      },
      tablet: {
        url: HERO_IMAGE_URL,
        alt: 'Two smiling models wearing prescription tortoiseshell round and crystal browline glasses',
        focalX: 94,
        focalY: 10,
        aspectRatio: '4/3',
      },
      mobile: {
        url: HERO_IMAGE_URL,
        alt: 'Two smiling models wearing prescription tortoiseshell round and crystal browline glasses',
        focalX: 96,
        focalY: 10,
        aspectRatio: '4/3',
      },
    },
    displayOrder: 0,
    isActive: true,
    showOnStorefront: true,
    startsAt: null,
    endsAt: null,
  };

  const promoRow = SEASONAL_PROMO_CARDS.map((card, idx) => ({
    slug: `seasonal-${card.id}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
    placement: 'promo_row' as const,
    title: card.title,
    eyebrow: '',
    subtitle: card.subtitle,
    description: '',
    badgeText: '',
    ctaLabel: card.ctaLabel,
    ctaHref: `/collections/${card.collectionSlug}`,
    themeVariant: 'dark' as const,
    linkType: 'collection' as const,
    promotionId: null,
    collectionSlug: card.collectionSlug,
    featuredProductIds: [],
    media: {
      desktop: {
        url: card.imageUrl || HERO_IMAGE_URL,
        alt: card.title,
        focalX: 50,
        focalY: 15,
        aspectRatio: '4/3' as const,
      },
    },
    displayOrder: idx,
    isActive: true,
    showOnStorefront: true,
    startsAt: null,
    endsAt: null,
  }));

  const defenseRow = DEFENSE_CARDS.map((card, idx) => ({
    slug: `defense-${card.id}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
    placement: 'defense_row' as const,
    title: card.title,
    eyebrow: '',
    subtitle: card.subtitle,
    description: '',
    badgeText: '',
    ctaLabel: card.ctaLabel,
    ctaHref: `/collections/${card.collectionSlug}`,
    themeVariant: 'dark' as const,
    linkType: 'collection' as const,
    promotionId: null,
    collectionSlug: card.collectionSlug,
    featuredProductIds: [],
    media: {
      desktop: {
        url: card.imageUrl || HERO_IMAGE_URL,
        alt: card.title,
        focalX: 50,
        focalY: 15,
        aspectRatio: '4/3' as const,
      },
    },
    displayOrder: idx,
    isActive: true,
    showOnStorefront: true,
    startsAt: null,
    endsAt: null,
  }));

  const dualFeature: Array<Omit<ICampaign, 'createdAt' | 'updatedAt'>> = [
    {
      slug: 'dual-gift-of-sight',
      placement: 'dual_feature',
      title: 'The Gift of Sight',
      eyebrow: 'Lumen Gives',
      subtitle:
        'Every frame purchased helps fund free vision screenings and glasses for communities in need.',
      description: '',
      badgeText: '',
      ctaLabel: 'Learn more',
      ctaHref: '',
      themeVariant: 'ice',
      linkType: 'none',
      promotionId: null,
      collectionSlug: '',
      featuredProductIds: [],
      media: {
        desktop: {
          url: GIFT_OF_SIGHT_IMAGE_URL,
          alt: 'Hands placing classic dark acetate glasses into a matte teal eyewear case on pale stone',
          focalX: 78,
          focalY: 52,
          aspectRatio: '4/3',
        },
      },
      displayOrder: 0,
      isActive: true,
      showOnStorefront: true,
      startsAt: null,
      endsAt: null,
    },
    {
      slug: 'dual-eyewear-for-everyone',
      placement: 'dual_feature',
      title: 'Eyewear for Everyone®',
      eyebrow: 'Lumen Eyewear',
      subtitle:
        'Prescription frames crafted for every style, face shape, and everyday budget.',
      description: '',
      badgeText: '',
      ctaLabel: 'Shop now',
      ctaHref: '/collections/eyewear-for-everyone',
      themeVariant: 'teal',
      linkType: 'collection',
      promotionId: null,
      collectionSlug: 'eyewear-for-everyone',
      featuredProductIds: [],
      media: {
        desktop: {
          url: EYEWEAR_EVERYONE_IMAGE_URL,
          alt: 'Three smiling friends wearing aviator, cat-eye, and classic square tinted eyeglasses',
          focalX: 58,
          focalY: 22,
          aspectRatio: '4/3',
        },
      },
      displayOrder: 1,
      isActive: true,
      showOnStorefront: true,
      startsAt: null,
      endsAt: null,
    },
  ];

  return [hero, ...promoRow, ...defenseRow, ...dualFeature];
}

/**
 * Explicit, opt-in idempotent initializer. Never called during app boot or SSR.
 */
export async function seedDefaultCampaignsIfMissing(): Promise<{
  inserted: number;
  skipped: number;
}> {
  await connectToDatabase();
  const payloads = buildDefaultCampaignPayloads();
  let inserted = 0;
  let skipped = 0;
  for (const item of payloads) {
    const res = await CampaignModel.updateOne(
      { slug: item.slug },
      { $setOnInsert: item },
      { upsert: true }
    );
    if (res.upsertedCount > 0) inserted += 1;
    else skipped += 1;
  }
  return { inserted, skipped };
}
