'use client';

interface HolidayDeliveryBannerProps {
  onLearnMore: () => void;
}

export function HolidayDeliveryBanner({ onLearnMore }: HolidayDeliveryBannerProps) {
  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 mt-4">
      <div className="bg-[#F7D426] rounded-xl py-5 px-6 text-center">
        <h2 className="font-display font-extrabold text-xl sm:text-2xl tracking-tight text-gray-950 uppercase">
          GET YOUR ORDER BY DEC. 24
        </h2>
        <p className="text-xs sm:text-sm text-gray-900 font-medium mt-1">
          Order by Dec. 12 with Express Delivery
        </p>
        <button
          type="button"
          onClick={onLearnMore}
          className="mt-1.5 text-xs font-bold text-gray-950 underline underline-offset-4 hover:text-gray-700 cursor-pointer"
        >
          Learn more
        </button>
      </div>
    </section>
  );
}
