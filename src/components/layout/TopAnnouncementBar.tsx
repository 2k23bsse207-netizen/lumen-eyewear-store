'use client';

import { X } from 'lucide-react';
import {
  formatPromotionBenefit,
  type StorefrontPromotionDto,
} from '@/types/promotion';

interface TopAnnouncementBarProps {
  visible: boolean;
  promotion?: StorefrontPromotionDto | null;
  onDismiss: () => void;
  onLearnMore: () => void;
}

export function buildAnnouncementText(
  promotion?: StorefrontPromotionDto | null
): string {
  const shippingPrefix = 'Free standard shipping on orders $65+';
  if (!promotion) {
    return `${shippingPrefix}.`;
  }
  const customText = promotion.announcementText?.trim();
  if (customText) {
    return customText;
  }
  const benefit = formatPromotionBenefit(
    promotion.discountType,
    promotion.discountValue
  );
  const scopeLabel = promotion.scope === 'store' ? 'sitewide' : 'on select frames';
  if (promotion.promotionType === 'coupon' && promotion.code) {
    return `${shippingPrefix} · ${benefit} ${scopeLabel} with code ${promotion.code}.`;
  }
  if (promotion.promotionType === 'automatic') {
    return `${shippingPrefix} · ${benefit} ${scopeLabel} — applied automatically at checkout.`;
  }
  return `${shippingPrefix} · ${promotion.title || `${benefit} ${scopeLabel}`}.`;
}

export function TopAnnouncementBar({
  visible,
  promotion = null,
  onDismiss,
  onLearnMore,
}: TopAnnouncementBarProps) {
  if (!visible) return null;

  const message = buildAnnouncementText(promotion);

  return (
    <div className="bg-[#F7D426] text-gray-950 h-9 px-4 flex items-center justify-center relative text-xs sm:text-[13px] font-medium">
      <div className="flex items-center gap-2 truncate pr-6">
        <span className="truncate">{message}</span>
        <button
          type="button"
          onClick={onLearnMore}
          className="underline underline-offset-2 font-semibold hover:text-gray-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Learn more
        </button>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss announcement"
        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-900 hover:bg-black/10 rounded transition-colors cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

