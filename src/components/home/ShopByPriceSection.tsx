import { memo } from 'react';
import Link from 'next/link';
import { PRICE_TIERS } from '@/data/catalog';

interface ShopByPriceSectionProps {
  activeMaxPrice: number | null;
}

export const ShopByPriceSection = memo(function ShopByPriceSection({ activeMaxPrice }: ShopByPriceSectionProps) {
  return (
    <section className="bg-[#F5F8FA] border-b border-gray-100 py-10 sm:py-12 text-center">
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8">
        <h2 className="font-display font-extrabold text-xl sm:text-2xl tracking-tight text-gray-950 uppercase mb-5">
          SHOP BY PRICE
        </h2>

        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          {PRICE_TIERS.map((tier) => {
            const isActive =
              tier.id === 'all-frames'
                ? activeMaxPrice === null
                : activeMaxPrice === tier.maxPrice;

            return (
              <Link
                key={tier.id}
                href={`/collections/${tier.id}`}
                className={`px-6 py-2.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#054A50] text-white shadow-sm'
                    : 'bg-white border border-gray-300 text-gray-900 hover:bg-[#054A50] hover:text-white hover:border-[#054A50]'
                }`}
              >
                {tier.label}
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
});
