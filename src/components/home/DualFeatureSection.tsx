'use client';

import Image from 'next/image';
import Link from 'next/link';
import { EYEWEAR_EVERYONE_IMAGE_URL, GIFT_OF_SIGHT_IMAGE_URL } from '@/data/catalog';
import { ResponsiveCampaignImage } from '@/components/ui/ResponsiveCampaignImage';
import { CampaignProductsShelf } from '@/components/home/CampaignProductsShelf';
import {
  isExternalCampaignUrl,
  resolveCampaignHref,
  type CampaignDto,
} from '@/types/campaign';

interface DualFeatureSectionProps {
  campaigns?: CampaignDto[];
  isManaged?: boolean;
  onLearnMoreGift: () => void;
}

export function DualFeatureSection({
  campaigns = [],
  isManaged = false,
  onLearnMoreGift,
}: DualFeatureSectionProps) {
  if (isManaged && campaigns.length === 0) return null;
  if (campaigns.length > 0) {
    return (
      <section className="max-w-[1400px] mx-auto px-4 lg:px-8 pb-12 sm:pb-16 pt-4">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {campaigns.slice(0, 2).map((campaign) => {
            const isDark = campaign.themeVariant === 'teal' || campaign.themeVariant === 'dark';
            const isActionButton =
              campaign.linkType === 'none' &&
              (campaign.slug.includes('gift') ||
                campaign.title.toLowerCase().includes('gift of sight'));
            const campaignHref = resolveCampaignHref(campaign);
            const externalRel = isExternalCampaignUrl(campaignHref)
              ? 'noopener noreferrer'
              : undefined;
            return (
              <div
                key={campaign.id}
                className={`${
                  isDark ? 'bg-[#054A50] text-white' : 'bg-[#E3F2F6] text-gray-950'
                } rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-stretch xl:min-h-[280px]`}
              >
                <div className="sm:col-span-6 p-6 sm:p-8 flex flex-col justify-center">
                  <p
                    className={`text-[11px] font-semibold tracking-[0.12em] uppercase mb-2 ${
                      isDark ? 'text-teal-100' : 'text-[#054A50]'
                    }`}
                  >
                    {campaign.eyebrow || campaign.badgeText || 'Lumen Eyewear'}
                  </p>
                  <h3 className="font-display font-bold text-2xl leading-tight uppercase text-balance">
                    {campaign.title}
                  </h3>
                  {(campaign.subtitle || campaign.description) && (
                    <p
                      className={`mt-2.5 text-sm leading-relaxed ${
                        isDark ? 'text-teal-50/90' : 'text-gray-700'
                      }`}
                    >
                      {campaign.subtitle || campaign.description}
                    </p>
                  )}
                  <div className="mt-5">
                    {isActionButton ? (
                      <button
                        type="button"
                        onClick={onLearnMoreGift}
                        className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-gray-950 text-white text-xs font-semibold hover:bg-gray-800 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {campaign.ctaLabel || 'Learn more'}
                      </button>
                    ) : (
                      <Link
                        href={campaignHref}
                        rel={externalRel}
                        className={`inline-flex items-center justify-center px-5 py-2.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                          isDark
                            ? 'bg-white text-gray-950 hover:bg-[#E3F2F6]'
                            : 'bg-gray-950 text-white hover:bg-gray-800'
                        }`}
                      >
                        {campaign.ctaLabel || 'Shop now'}
                      </Link>
                    )}
                  </div>
                </div>
                {isActionButton ? (
                  <div
                    className={`relative sm:col-span-6 aspect-[4/3] xl:aspect-auto xl:min-h-full overflow-hidden ${
                      isDark ? 'bg-[#033A3F]' : 'bg-[#D2E7ED]'
                    }`}
                  >
                    <ResponsiveCampaignImage
                      media={campaign.media}
                      altFallback={campaign.title}
                      sizes="(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 25vw"
                      imgClassName="transition-transform duration-500 hover:scale-[1.03]"
                    />
                  </div>
                ) : (
                  <Link
                    href={campaignHref}
                    rel={externalRel}
                    aria-label={`${campaign.title} — ${campaign.ctaLabel || 'Shop now'}`}
                    className={`block relative sm:col-span-6 aspect-[4/3] xl:aspect-auto xl:min-h-full overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#054A50] ${
                      isDark ? 'bg-[#033A3F]' : 'bg-[#D2E7ED]'
                    }`}
                  >
                    <ResponsiveCampaignImage
                      media={campaign.media}
                      altFallback={campaign.title}
                      sizes="(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 25vw"
                      imgClassName="transition-transform duration-500 hover:scale-[1.03]"
                    />
                  </Link>
                )}
              </div>
            );
          })}
        </div>

        {campaigns
          .slice(0, 2)
          .filter((c) => c.displayMode === 'banner_and_products')
          .map((c) => (
            <CampaignProductsShelf key={`products-${c.id}`} campaign={c} compact />
          ))}
      </section>
    );
  }

  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 pb-12 sm:pb-16 pt-4">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-[#E3F2F6] rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-stretch xl:min-h-[280px]">
          <div className="sm:col-span-6 p-6 sm:p-8 flex flex-col justify-center">
            <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[#054A50] mb-2">
              Lumen Gives
            </p>
            <h3 className="font-display font-bold text-2xl leading-tight text-gray-950 uppercase text-balance">
              The Gift of Sight
            </h3>
            <p className="mt-2.5 text-sm text-gray-700 leading-relaxed">
              Every frame purchased helps fund free vision screenings and glasses for communities in need.
            </p>
            <div className="mt-5">
              <button
                type="button"
                onClick={onLearnMoreGift}
                className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-gray-950 text-white text-xs font-semibold hover:bg-gray-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                Learn more
              </button>
            </div>
          </div>
          <div className="relative sm:col-span-6 aspect-[4/3] xl:aspect-auto xl:min-h-full overflow-hidden bg-[#D2E7ED]">
            <Image
              src={GIFT_OF_SIGHT_IMAGE_URL}
              alt="Hands placing classic dark acetate glasses into a matte teal eyewear case on pale stone"
              fill
              sizes="(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 25vw"
              className="object-cover object-[78%_52%] transition-transform duration-500 hover:scale-[1.03]"
            />
          </div>
        </div>

        <div className="bg-[#054A50] rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-stretch xl:min-h-[280px]">
          <div className="sm:col-span-6 p-6 sm:p-8 flex flex-col justify-center text-white">
            <div className="flex items-center gap-2 mb-2.5">
              <span
                className="w-6 h-6 rounded bg-white text-[#054A50] font-display font-extrabold text-xs flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                L
              </span>
              <span className="text-[11px] font-semibold tracking-[0.12em] uppercase text-teal-100">
                Lumen Eyewear
              </span>
            </div>
            <h3 className="font-display font-bold text-2xl leading-tight uppercase text-balance">
              Eyewear for Everyone<sup className="text-xs ml-0.5">®</sup>
            </h3>
            <p className="mt-2.5 text-sm text-teal-50/90 leading-relaxed">
              Prescription frames crafted for every style, face shape, and everyday budget.
            </p>
            <div className="mt-5">
              <Link
                href="/collections/eyewear-for-everyone"
                className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-white text-gray-950 text-xs font-semibold hover:bg-[#E3F2F6] transition-colors whitespace-nowrap"
              >
                Shop now
              </Link>
            </div>
          </div>
          <div className="relative sm:col-span-6 aspect-[4/3] xl:aspect-auto xl:min-h-full overflow-hidden bg-[#033A3F]">
            <Image
              src={EYEWEAR_EVERYONE_IMAGE_URL}
              alt="Three smiling friends wearing aviator, cat-eye, and classic square tinted eyeglasses"
              fill
              sizes="(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 25vw"
              className="object-cover object-[58%_22%] transition-transform duration-500 hover:scale-[1.03]"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
