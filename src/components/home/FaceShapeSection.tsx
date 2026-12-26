import Link from 'next/link';
import { FACE_SHAPES } from '@/data/catalog';
import { FaceShapeAvatar } from '@/components/ui/FaceShapeAvatar';
import { SectionHeader } from '@/components/ui/SectionHeader';

const SHAPE_LABELS: Record<string, string> = {
  square: 'Square frames',
  round: 'Round frames',
  'cat-eye': 'Cat-eye frames',
  aviator: 'Aviator frames',
  oval: 'Oval frames',
};

export function FaceShapeSection() {
  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 pb-12 sm:pb-14">
      <SectionHeader
        title="SHOP BY FACE SHAPE"
        subtitle="Pair your features with a frame made for your proportions."
        ctaLabel="Shop all"
        ctaHref="/collections/all-frames"
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5">
        {FACE_SHAPES.map((item) => (
          <Link
            key={item.id}
            href={`/collections/${item.frameShape}`}
            className="group flex flex-col items-center text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#054A50] rounded-2xl"
          >
            <div className="w-full aspect-square rounded-2xl bg-[#F4F9FB] border border-[#DCEBF0] flex items-center justify-center p-4 sm:p-5 transition-all duration-200 group-hover:bg-[#E3F2F6] group-hover:border-[#B6DCE8] group-hover:-translate-y-0.5">
              <div className="transition-transform duration-200 group-hover:scale-105">
                <FaceShapeAvatar item={item} />
              </div>
            </div>
            <span className="mt-3 font-display font-bold text-xs tracking-wider uppercase text-gray-950 group-hover:text-[#054A50] transition-colors">
              {item.label}
            </span>
            <span className="mt-0.5 text-[11px] text-gray-500">
              Best with {SHAPE_LABELS[item.frameShape] ?? item.frameShape}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
