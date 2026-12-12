import { LIFE_CATEGORIES } from '../../data/catalog';
import { EyewearFrameSVG } from '../ui/EyewearFrameSVG';
import { SectionHeader } from '../ui/SectionHeader';

interface FramesForLifeSectionProps {
  onSelectLifeCategory: (filterTag: string) => void;
}

export function FramesForLifeSection({ onSelectLifeCategory }: FramesForLifeSectionProps) {
  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-8 sm:py-10">
      <SectionHeader
        title="FRAMES FOR YOUR LIFE"
        subtitle="From reading to sports, find the lenses built for your routine."
        ctaLabel="Shop all"
        onCtaClick={() => onSelectLifeCategory('all-frames')}
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {LIFE_CATEGORIES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectLifeCategory(item.collectionSlug)}
            className="group flex flex-col items-center text-center cursor-pointer focus:outline-none"
          >
            <div className="relative w-full aspect-square rounded-xl bg-gray-50 flex items-center justify-center p-4 overflow-hidden transition-colors group-hover:bg-gray-100">
              {/* Warm yellow circular spotlight accent matching reference */}
              <div
                className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#F8DC5B] transition-transform duration-200 group-hover:scale-105"
                aria-hidden="true"
              />
              <div className="absolute inset-0 flex items-center justify-center p-3">
                <EyewearFrameSVG
                  shape={item.shape}
                  swatch={{ id: item.id, name: item.label, hex: item.frameColor, pattern: 'solid' }}
                  lensType={item.lensType}
                  variant="angled"
                  className="w-full max-w-[160px] h-auto transition-transform duration-200 group-hover:scale-105"
                />
              </div>
            </div>
            <span className="mt-2.5 font-display font-bold text-xs tracking-wider uppercase text-gray-900 group-hover:text-[#054A50]">
              {item.label}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
