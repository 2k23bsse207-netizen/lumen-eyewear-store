import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { HERO_IMAGE_URL } from '../../data/catalog';

interface HeroBannerProps {
  onShopNow: () => void;
}

export function HeroBanner({ onShopNow }: HeroBannerProps) {
  const [paused, setPaused] = useState(false);

  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 pt-4">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#CBE6EE] via-[#DCEFF5] to-[#CFE9F1] min-h-[340px] sm:min-h-[380px] lg:min-h-[420px] grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Background Editorial Graphic Swooshes & Sparkles */}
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
        <div className="relative z-10 lg:col-span-5 flex flex-col justify-center px-7 py-10 sm:px-12 lg:py-12">
          <p className="font-display font-bold text-xs sm:text-sm tracking-[0.12em] uppercase text-gray-900 mb-2">
            FRIENDS &amp; FAMILY SALE
          </p>
          <h1 className="font-display font-extrabold text-[44px] sm:text-[54px] lg:text-[62px] leading-[0.95] tracking-tight text-gray-950 text-balance">
            20% OFF
          </h1>
          <p className="font-display font-extrabold text-xl sm:text-2xl tracking-wide text-gray-950 mt-1.5">
            SITEWIDE
          </p>
          <div className="mt-3 text-xs sm:text-sm text-gray-800 space-y-0.5 font-medium">
            <p>
              Code: <span className="font-bold tracking-wide">FF20</span>
            </p>
            <p className="text-gray-700">Ends Saturday, Dec. 12</p>
          </div>

          <div className="mt-6">
            <button
              type="button"
              onClick={onShopNow}
              className="inline-flex items-center justify-center px-7 py-2.5 rounded-full bg-gray-950 text-white text-sm font-semibold hover:bg-gray-800 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              Shop now
            </button>
          </div>
        </div>

        {/* Right Campaign Portrait Photography */}
        <div className="relative lg:col-span-7 min-h-[240px] lg:min-h-full overflow-hidden">
          <img
            src={HERO_IMAGE_URL}
            alt="Two smiling models wearing prescription tortoiseshell round and crystal browline glasses"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover object-center lg:object-right transition-transform duration-700 ${
              paused ? 'scale-100' : 'hover:scale-[1.02]'
            }`}
          />
          {/* Soft left fade blend into pastel background on desktop */}
          <div
            className="hidden lg:block absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-[#D9EEF4] to-transparent pointer-events-none"
            aria-hidden="true"
          />

          {/* Decorative 4-Point Sparkles matching reference */}
          <svg
            className={`absolute left-8 bottom-8 w-8 h-8 text-[#F7D426] pointer-events-none ${
              paused ? '' : 'animate-pulse'
            }`}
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
            className="absolute right-6 bottom-12 w-7 h-7 text-[#F7D426] pointer-events-none"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
          </svg>

          {/* Pause Animation Toggle */}
          <button
            type="button"
            onClick={() => setPaused(!paused)}
            aria-label={paused ? 'Play campaign motion' : 'Pause campaign motion'}
            className="absolute bottom-3.5 right-3.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-950/75 text-white text-[11px] font-medium hover:bg-gray-950 transition-colors cursor-pointer"
          >
            {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span>{paused ? 'Play' : 'Pause'}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
