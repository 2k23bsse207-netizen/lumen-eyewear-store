import { PRICE_TIERS } from '../../data/catalog';

interface ShopByPriceSectionProps {
  activeMaxPrice: number | null;
  onSelectPriceTier: (maxPrice: number | null) => void;
}

export function ShopByPriceSection({
  activeMaxPrice,
  onSelectPriceTier,
}: ShopByPriceSectionProps) {
  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-10 text-center">
      <h2 className="font-display font-extrabold text-2xl sm:text-[28px] tracking-tight text-gray-950 uppercase mb-5">
        SHOP BY PRICE
      </h2>

      <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
        {PRICE_TIERS.map((tier) => {
          const isActive =
            tier.id === 'all-frames'
              ? activeMaxPrice === null
              : activeMaxPrice === tier.maxPrice;

          return (
            <button
              key={tier.id}
              type="button"
              onClick={() =>
                onSelectPriceTier(tier.id === 'all-frames' ? null : tier.maxPrice)
              }
              className={`px-6 py-2 rounded-full text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#054A50] text-white shadow-sm'
                  : 'bg-gray-950 text-white hover:bg-gray-800'
              }`}
            >
              {tier.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
