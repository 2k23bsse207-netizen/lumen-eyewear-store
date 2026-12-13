'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { MoonStar, ShieldCheck, Sun } from 'lucide-react';
import { DEFENSE_CARDS } from '@/data/catalog';
import { SectionHeader } from '@/components/ui/SectionHeader';

export function DefenseSection() {
  const [activeIndex, setActiveIndex] = useState(0);

  const renderBadgeIcon = (icon?: 'night' | 'uv' | 'bluelight') => {
    switch (icon) {
      case 'night':
        return <MoonStar className="w-5 h-5 text-amber-300" />;
      case 'uv':
        return <Sun className="w-5 h-5 text-amber-300" />;
      default:
        return <ShieldCheck className="w-5 h-5 text-sky-300" />;
    }
  };

  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-8 sm:py-10">
      <SectionHeader
        title="SMARTER DEFENSE STARTS HERE"
        subtitle="Lenses engineered to protect and perform with purpose."
        centered
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {DEFENSE_CARDS.map((card, idx) => (
          <div
            key={card.id}
            style={{ backgroundColor: card.bgColor }}
            className={`relative rounded-xl overflow-hidden min-h-[250px] sm:min-h-[275px] flex flex-col justify-between p-6 text-white group ${
              activeIndex === idx ? 'ring-2 ring-offset-2 ring-[#054A50]/25' : ''
            }`}
          >
            {card.imageUrl ? (
              <>
                {card.imageUrl.startsWith('/') ? (
                  <Image
                    src={card.imageUrl}
                    alt={card.title}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover object-center transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <img
                    src={card.imageUrl}
                    alt={card.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                  />
                )}
                <div
                  className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-black/15"
                  aria-hidden="true"
                />
              </>
            ) : (
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none"
                viewBox="0 0 400 280"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <circle cx="315" cy="175" r="115" fill="#0EA5E9" opacity="0.22" />
                <circle cx="290" cy="145" r="72" fill="#38BDF8" opacity="0.18" />
              </svg>
            )}

            <div className="relative z-10 flex items-start justify-between gap-3">
              <div className="max-w-[230px]">
                <h3 className="font-display font-extrabold text-lg sm:text-xl leading-tight uppercase">
                  {card.title}
                </h3>
                <p className="mt-2 text-xs sm:text-[13px] text-white/90 leading-snug">
                  {card.subtitle}
                </p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center shrink-0">
                {renderBadgeIcon(card.badgeIcon)}
              </div>
            </div>

            <div className="relative z-10 mt-6">
              <Link
                href={`/collections/${card.collectionSlug}`}
                className="inline-flex items-center justify-center px-5 py-1.5 rounded-full bg-gray-950/90 border border-white/20 text-white text-xs font-semibold hover:bg-gray-950 transition-colors cursor-pointer whitespace-nowrap"
              >
                {card.ctaLabel}
              </Link>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-center gap-2 mt-4">
        {DEFENSE_CARDS.map((card, idx) => (
          <button
            key={card.id}
            type="button"
            onClick={() => setActiveIndex(idx)}
            aria-label={`Select ${card.title}`}
            className={`w-2.5 h-2.5 rounded-full transition-all cursor-pointer ${
              activeIndex === idx ? 'bg-gray-950 scale-110' : 'bg-gray-300 hover:bg-gray-400'
            }`}
          />
        ))}
      </div>
    </section>
  );
}
