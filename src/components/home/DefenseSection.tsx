'use client';

import Link from 'next/link';
import { DEFENSE_CARDS } from '@/data/catalog';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { ResponsiveCampaignImage } from '@/components/ui/ResponsiveCampaignImage';
import { CampaignProductsShelf } from '@/components/home/CampaignProductsShelf';
import {
  isExternalCampaignUrl,
  resolveCampaignHref,
  type CampaignDto,
  type CampaignResponsiveMedia,
} from '@/types/campaign';

interface DefenseSectionProps {
  campaigns?: CampaignDto[];
  isManaged?: boolean;
}

interface RenderCardItem {
  key: string;
  href: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  bgColor: string;
  media: CampaignResponsiveMedia | null;
}

export function DefenseSection({
  campaigns = [],
  isManaged = false,
}: DefenseSectionProps) {
  if (isManaged && campaigns.length === 0) return null;

  const items: RenderCardItem[] =
    campaigns.length > 0
      ? campaigns.map((campaign) => ({
          key: campaign.id,
          href: resolveCampaignHref(campaign),
          title: campaign.title,
          subtitle: campaign.subtitle || '',
          ctaLabel: campaign.ctaLabel || 'Explore',
          bgColor: '#0B2D33',
          media: campaign.media,
        }))
      : DEFENSE_CARDS.map((card) => ({
          key: card.id,
          href: `/collections/${card.collectionSlug}`,
          title: card.title,
          subtitle: card.subtitle,
          ctaLabel: card.ctaLabel,
          bgColor: card.bgColor,
          media: card.imageUrl
            ? {
                desktop: {
                  url: card.imageUrl,
                  alt: card.title,
                  focalX: 50,
                  focalY: 15,
                },
              }
            : null,
        }));

  const isOddThree = items.length === 3;

  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-12 sm:py-14">
      <SectionHeader
        title="SMARTER DEFENSE STARTS HERE"
        subtitle="Lenses engineered to protect and perform with purpose."
        centered
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {items.map((item, idx) => {
          const isTabletSplit = isOddThree && idx === 2;

          if (isTabletSplit) {
            return (
              <Link
                key={item.key}
                href={item.href}
                rel={isExternalCampaignUrl(item.href) ? 'noopener noreferrer' : undefined}
                style={{ backgroundColor: item.bgColor }}
                className="relative rounded-2xl overflow-hidden text-white group transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50] aspect-[4/3] sm:aspect-auto lg:aspect-[4/3] flex flex-col justify-end p-5 sm:p-0 sm:col-span-2 sm:grid sm:grid-cols-2 lg:col-span-1 lg:flex lg:flex-col lg:justify-end lg:p-6"
              >
                {item.media && (
                  <div className="absolute inset-0 sm:relative sm:order-2 sm:aspect-[4/3] lg:absolute lg:inset-0 lg:order-none lg:aspect-auto overflow-hidden">
                    <ResponsiveCampaignImage
                      media={item.media}
                      altFallback={item.title}
                      sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                      imgClassName="transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  </div>
                )}
                {item.media && (
                  <div
                    className="absolute inset-0 sm:hidden lg:block bg-gradient-to-t from-[#06181C]/92 via-[#06181C]/48 via-[46%] to-transparent pointer-events-none"
                    aria-hidden="true"
                  />
                )}

                <div className="relative z-10 sm:order-1 sm:flex sm:flex-col sm:justify-center sm:p-7 lg:order-none lg:p-0 max-w-[300px] lg:max-w-full">
                  <h3 className="font-display font-bold text-lg sm:text-xl lg:text-[21px] leading-[1.12] tracking-tight uppercase text-balance">
                    {item.title}
                  </h3>
                  {item.subtitle && (
                    <p className="mt-1.5 text-xs sm:text-sm text-white/90 leading-snug line-clamp-2">
                      {item.subtitle}
                    </p>
                  )}
                  <div className="mt-3.5">
                    <span className="inline-flex items-center justify-center px-4 py-1.5 sm:px-5 sm:py-2 rounded-full bg-white text-gray-950 text-xs font-semibold group-hover:bg-[#E3F2F6] transition-colors whitespace-nowrap">
                      {item.ctaLabel}
                    </span>
                  </div>
                </div>
              </Link>
            );
          }

          return (
            <Link
              key={item.key}
              href={item.href}
              rel={isExternalCampaignUrl(item.href) ? 'noopener noreferrer' : undefined}
              style={{ backgroundColor: item.bgColor }}
              className="relative rounded-2xl overflow-hidden aspect-[4/3] flex flex-col justify-end p-5 sm:p-6 text-white group transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50]"
            >
              {item.media && (
                <>
                  <div className="absolute inset-0">
                    <ResponsiveCampaignImage
                      media={item.media}
                      altFallback={item.title}
                      sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                      imgClassName="transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  </div>
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-[#06181C]/92 via-[#06181C]/48 via-[46%] to-transparent pointer-events-none"
                    aria-hidden="true"
                  />
                </>
              )}

              <div className="relative z-10">
                <h3 className="font-display font-bold text-lg sm:text-xl lg:text-[21px] leading-[1.12] tracking-tight uppercase text-balance">
                  {item.title}
                </h3>
                {item.subtitle && (
                  <p className="mt-1.5 text-xs sm:text-sm text-white/90 leading-snug line-clamp-2">
                    {item.subtitle}
                  </p>
                )}
                <div className="mt-3.5">
                  <span className="inline-flex items-center justify-center px-4 py-1.5 sm:px-5 sm:py-2 rounded-full bg-white text-gray-950 text-xs font-semibold group-hover:bg-[#E3F2F6] transition-colors whitespace-nowrap">
                    {item.ctaLabel}
                  </span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {campaigns
        .filter((c) => c.displayMode === 'banner_and_products')
        .map((c) => (
          <CampaignProductsShelf key={`products-${c.id}`} campaign={c} compact />
        ))}
    </section>
  );
}
