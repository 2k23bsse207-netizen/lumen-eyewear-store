'use client';

import { memo } from 'react';
import Link from 'next/link';
import { FRAME_SHAPES } from '@/data/catalog';
import { FrameShape } from '@/types/eyewear';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import { SectionHeader } from '@/components/ui/SectionHeader';

interface FrameShapeGridProps {
  activeShape: FrameShape | null;
}

export const FrameShapeGrid = memo(function FrameShapeGrid({ activeShape }: FrameShapeGridProps) {
  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-10 sm:py-12">
      <SectionHeader
        title="SHOP BY FRAME SHAPE"
        subtitle="Find a frame shape that complements your look."
        ctaLabel="Shop all"
        ctaHref="/collections/all-frames"
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {FRAME_SHAPES.map((item) => {
          const isSelected = activeShape === item.id;
          return (
            <Link
              key={item.id}
              href={`/collections/${item.id}`}
              className="group flex flex-col items-center text-center cursor-pointer focus:outline-none"
            >
              <div
                className={`w-full aspect-square rounded-xl flex items-center justify-center p-4 transition-all duration-200 ${
                  isSelected
                    ? 'bg-[#BCE0EC] ring-2 ring-[#054A50]'
                    : 'bg-[#D8EEF4] group-hover:bg-[#C6E6F0] group-hover:-translate-y-0.5'
                }`}
              >
                <EyewearFrameSVG
                  shape={item.id}
                  swatch={item.defaultSwatch}
                  variant="angled"
                  className="w-full max-w-[165px] h-auto transition-transform duration-200 group-hover:scale-105"
                />
              </div>
              <span className="mt-2.5 font-display font-bold text-xs tracking-wider uppercase text-gray-900 group-hover:text-[#054A50]">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
});
