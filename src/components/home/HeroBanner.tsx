'use client';

import Link from 'next/link';
import { HERO_IMAGE_URL } from '@/data/catalog';
import { ResponsiveCampaignImage } from '@/components/ui/ResponsiveCampaignImage';
import { CampaignProductsShelf } from '@/components/home/CampaignProductsShelf';
import {
  isExternalCampaignUrl,
  resolveCampaignHref,
  type CampaignDto,
  type CampaignResponsiveMedia,
} from '@/types/campaign';
import {
  formatPromotionBenefit,
  type StorefrontPromotionDto,
} from '@/types/promotion';

interface HeroBannerProps {
  campaign?: CampaignDto | null;
  isManaged?: boolean;
  activePromotion?: StorefrontPromotionDto | null;
  onShopNow?: () => void;
}

const DEFAULT_HERO_MEDIA: CampaignResponsiveMedia = {
  desktop: {
    url: HERO_IMAGE_URL,
    alt: 'Two smiling models wearing prescription tortoiseshell round and crystal browline glasses',
    focalX: 78,
    focalY: 10,
  },
  tablet: {
    url: HERO_IMAGE_URL,
    alt: 'Two smiling models wearing prescription tortoiseshell round and crystal browline glasses',
    focalX: 94,
    focalY: 10,
  },
  mobile: {
    url: HERO_IMAGE_URL,
    alt: 'Two smiling models wearing prescription tortoiseshell round and crystal browline glasses',
    focalX: 96,
    focalY: 10,
  },
};

export function HeroBanner({
  campaign = null,
  isManaged = false,
  activePromotion = null,
  onShopNow,
}: HeroBannerProps) {
  if (isManaged && !campaign) return null;

  const linkedPromo = campaign?.linkedPromotion ?? null;
  const effectivePromoCode =
    linkedPromo?.code ?? activePromotion?.code ?? null;
  const benefitLabel = linkedPromo
    ? formatPromotionBenefit(linkedPromo.discountType, linkedPromo.discountValue).toUpperCase()
    : activePromotion
    ? formatPromotionBenefit(activePromotion.discountType, activePromotion.discountValue).toUpperCase()
    : null;

  const eyebrow =
    campaign?.eyebrow ||
    campaign?.badgeText ||
    linkedPromo?.title ||
    activePromotion?.title ||
    'LUMEN EYEWEAR';

  const headline = campaign?.title || benefitLabel || 'CLEAR VISION';
  const subheadline =
    campaign?.subtitle ||
    (benefitLabel && !campaign?.title ? 'SITEWIDE' : 'CRAFTED FOR EVERY DAY');
  const description =
    campaign?.description ||
    activePromotion?.description ||
    'Optical & sun frames designed for comfort, clarity, and daily wear.';
  const ctaLabel = campaign?.ctaLabel || activePromotion?.ctaLabel || 'Shop now';
  const ctaHref = campaign
    ? resolveCampaignHref(campaign)
    : effectivePromoCode || benefitLabel
    ? '/collections/friends-and-family-sale'
    : '/collections/all-frames';
  const media = campaign?.media ?? DEFAULT_HERO_MEDIA;

  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 pt-4">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#CBE6EE] via-[#DCEFF5] to-[#CFE9F1] md:min-h-[340px] lg:min-h-[420px] grid grid-cols-1 md:grid-cols-12 items-stretch">
        {/* Background Editorial Graphic Swooshes */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 1200 420"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M 380,420 C 440,220 620,120 790,0 L 1200,0 L 1200,420 Z"
            fill="#B7DCE8"
            opacity="0.45"
          />
          <circle cx="430" cy="365" r="90" fill="#FFFFFF" opacity="0.32" />
        </svg>

        {/* Left Promotional Typography */}
        <div className="relative z-10 md:col-span-5 flex flex-col justify-center px-6 py-7 sm:px-8 sm:py-9 lg:px-12 lg:py-12">
          <p className="font-display font-bold text-xs sm:text-sm tracking-[0.12em] uppercase text-gray-900 mb-2">
            {eyebrow}
          </p>
          <h1 className="font-display font-extrabold text-[34px] sm:text-[44px] md:text-[32px] lg:text-[52px] xl:text-[62px] leading-[0.98] tracking-tight text-gray-950 text-balance break-words">
            {headline}
          </h1>
          <p className="font-display font-extrabold text-base sm:text-xl md:text-lg lg:text-2xl tracking-wide text-gray-950 mt-1.5">
            {subheadline}
          </p>
          <div className="mt-3 text-xs sm:text-sm text-gray-800 space-y-0.5 font-medium">
            {effectivePromoCode ? (
              <p>
                Code:{' '}
                <span className="font-bold tracking-wide">{effectivePromoCode}</span>
              </p>
            ) : benefitLabel ? (
              <p className="font-semibold text-[#054A50]">
                Applied automatically at checkout
              </p>
            ) : null}
            <p className="text-gray-700 max-w-[38ch]">{description}</p>
          </div>

          <div className="mt-5 lg:mt-6">
            <Link
              href={ctaHref}
              onClick={onShopNow}
              rel={isExternalCampaignUrl(ctaHref) ? 'noopener noreferrer' : undefined}
              className="inline-flex items-center justify-center px-7 py-2.5 rounded-full bg-gray-950 text-white text-sm font-semibold hover:bg-gray-800 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              {ctaLabel}
            </Link>
          </div>
        </div>

        {/* Right Campaign Portrait Photography */}
        <Link
          href={ctaHref}
          onClick={onShopNow}
          rel={isExternalCampaignUrl(ctaHref) ? 'noopener noreferrer' : undefined}
          aria-label={`${headline} — ${ctaLabel}`}
          className="block relative md:col-span-7 aspect-[4/3] sm:aspect-[16/10] md:aspect-auto md:min-h-full overflow-hidden bg-[#CFE6EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#054A50]"
        >
          <ResponsiveCampaignImage
            media={media}
            altFallback={headline}
            priority
            sizes="(max-width: 767px) 100vw, 58vw"
            imgClassName="transition-transform duration-700 hover:scale-[1.02]"
          />
          <div
            className="hidden md:block absolute inset-y-0 left-0 w-16 lg:w-24 bg-gradient-to-r from-[#D9EEF4] to-transparent pointer-events-none"
            aria-hidden="true"
          />

          <svg
            className="absolute left-6 sm:left-8 bottom-6 sm:bottom-8 w-7 h-7 sm:w-8 sm:h-8 text-[#F7D426] pointer-events-none"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
          </svg>
          <svg
            className="hidden sm:block absolute left-16 bottom-3 w-5 h-5 text-white pointer-events-none"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
          </svg>
          <svg
            className="hidden lg:block absolute right-6 bottom-12 w-7 h-7 text-[#F7D426] pointer-events-none"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
          </svg>
        </Link>
      </div>
      {campaign && campaign.displayMode === 'banner_and_products' && (
        <CampaignProductsShelf campaign={campaign} compact />
      )}
    </section>
  );
}
