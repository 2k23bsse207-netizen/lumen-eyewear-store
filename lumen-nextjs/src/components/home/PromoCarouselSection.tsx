'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { PromoCardItem } from '@/types/eyewear';

interface PromoCarouselSectionProps {
  cards: PromoCardItem[];
}

export function PromoCarouselSection({ cards }: PromoCarouselSectionProps) {
  const [activeDot, setActiveDot] = useState(0);

  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-8 sm:py-10">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {cards.map((card, index) => (
          <div
            key={card.id}
            style={{ backgroundColor: card.bgColor }}
            className={`relative rounded-xl overflow-hidden min-h-[235px] sm:min-h-[260px] flex flex-col justify-between p-6 text-white group transition-transform duration-200 hover:-translate-y-0.5 ${
              index === activeDot ? 'ring-2 ring-offset-2 ring-[#054A50]/30' : ''
            }`}
          >
            {card.imageUrl && (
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
                  className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/40 to-transparent"
                  aria-hidden="true"
                />
              </>
            )}

            {!card.imageUrl && card.graphicTheme === 'holiday-sparkle' && (
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none"
                viewBox="0 0 400 260"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <radialGradient id="tisGlow" cx="75%" cy="35%" r="60%">
                    <stop offset="0%" stopColor="#F7D426" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#5D1A22" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <rect width="400" height="260" fill="url(#tisGlow)" />
                <path
                  d="M 180,260 Q 250,150 400,110"
                  stroke="#F7D426"
                  strokeWidth="1.5"
                  strokeOpacity="0.45"
                  fill="none"
                />
                <path
                  d="M 325,36 L 330,52 L 346,57 L 330,62 L 325,78 L 320,62 L 304,57 L 320,52 Z"
                  fill="#F7D426"
                  opacity="0.85"
                />
                <path
                  d="M 275,92 L 278,102 L 288,105 L 278,108 L 275,118 L 272,108 L 262,105 L 272,102 Z"
                  fill="#FDE68A"
                  opacity="0.7"
                />
              </svg>
            )}

            {!card.imageUrl && card.graphicTheme === 'crimson-drop' && (
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none"
                viewBox="0 0 400 260"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <circle cx="330" cy="180" r="110" fill="#B91C1C" opacity="0.55" />
                <circle cx="350" cy="60" r="65" fill="#F87171" opacity="0.2" />
              </svg>
            )}

            {!card.imageUrl && card.graphicTheme === 'sage-classic' && (
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none"
                viewBox="0 0 400 260"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <circle cx="325" cy="140" r="95" fill="#637059" opacity="0.45" />
                <rect x="260" y="95" width="90" height="44" rx="22" stroke="#D1D5DB" strokeWidth="2" opacity="0.4" fill="none" />
              </svg>
            )}

            <div className="relative z-10 max-w-[230px]">
              <h3 className="font-display font-extrabold text-xl sm:text-2xl leading-[1.08] tracking-tight uppercase text-balance">
                {card.title}
              </h3>
              <p className="mt-2 text-xs sm:text-[13px] text-white/90 leading-snug">
                {card.subtitle}
              </p>
            </div>

            <div className="relative z-10 mt-5">
              <Link
                href={`/collections/${card.collectionSlug}`}
                className="inline-flex items-center justify-center px-4 py-1.5 rounded-full bg-white text-gray-950 text-xs font-bold hover:bg-gray-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                {card.ctaLabel}
              </Link>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-center gap-2 mt-4" role="tablist" aria-label="Collection slides">
        {cards.map((c, idx) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setActiveDot(idx)}
            aria-label={`Highlight ${c.title}`}
            className={`w-2.5 h-2.5 rounded-full transition-all cursor-pointer ${
              activeDot === idx ? 'bg-gray-950 scale-110' : 'bg-gray-300 hover:bg-gray-400'
            }`}
          />
        ))}
      </div>
    </section>
  );
}
