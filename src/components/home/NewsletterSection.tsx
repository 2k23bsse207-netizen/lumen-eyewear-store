import Link from 'next/link';
import { Sparkles, Tag } from 'lucide-react';
import {
  formatPromotionBenefit,
  type StorefrontPromotionDto,
} from '@/types/promotion';

interface NewsletterSectionProps {
  promotion?: StorefrontPromotionDto | null;
}

export function NewsletterSection({ promotion = null }: NewsletterSectionProps) {
  const hasPromo = Boolean(promotion);
  const benefit = promotion
    ? formatPromotionBenefit(promotion.discountType, promotion.discountValue)
    : null;
  const isPublicCoupon =
    promotion?.promotionType === 'coupon' && Boolean(promotion.code);

  const badgeLabel = promotion
    ? promotion.badgeText || (promotion.promotionType === 'automatic' ? 'Automatic Offer' : 'Active Offer')
    : 'Lumen Eyewear';

  const heading = promotion
    ? promotion.title || (benefit ? `Save ${benefit.replace(/\s*off$/i, '')} on Eligible Frames` : 'Featured Offer')
    : 'Find Your Next Everyday Pair';

  const ctaLabel = promotion?.ctaLabel || (hasPromo ? 'Shop the offer' : 'Explore all frames');
  const ctaHref = hasPromo ? '/collections/friends-and-family-sale' : '/collections/all-frames';

  return (
    <section className="bg-[#F5F7F8] py-10 sm:py-12 border-t border-gray-100 mt-6">
      <div className="max-w-[640px] mx-auto px-4 text-center">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E3F2F6] text-[#054A50] text-[11px] font-bold tracking-wider uppercase mb-3">
          {hasPromo ? <Tag className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span>{badgeLabel}</span>
        </div>
        <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
          {heading}
        </h2>
        <p className="text-xs sm:text-sm text-gray-600 mt-1.5">
          {promotion ? (
            <>
              {promotion.description ||
                `${benefit} ${promotion.scope === 'store' ? 'sitewide' : 'on select frames and variants'}.`}{' '}
              {isPublicCoupon && promotion.code ? (
                <>
                  Apply code{' '}
                  <span className="inline-block px-2 py-0.5 rounded bg-white border border-gray-300 font-bold text-[#054A50] tracking-wide">
                    {promotion.code}
                  </span>{' '}
                  at checkout.
                </>
              ) : (
                <span>Applied automatically at checkout when eligible.</span>
              )}
            </>
          ) : (
            'Prescription optical frames, sunglasses, and lens upgrades crafted for daily clarity.'
          )}
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={ctaHref}
            className="inline-flex items-center justify-center px-6 py-2.5 rounded-full bg-gray-950 text-white text-xs font-bold tracking-wider uppercase hover:bg-gray-800 transition-colors whitespace-nowrap"
          >
            {ctaLabel}
          </Link>
        </div>

        <p className="mt-4 text-[11px] text-gray-500">
          Email newsletter signups are coming soon.
        </p>
      </div>
    </section>
  );
}

