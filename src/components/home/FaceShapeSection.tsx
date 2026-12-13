import Link from 'next/link';
import { FACE_SHAPES } from '@/data/catalog';
import { FaceShapeAvatar } from '@/components/ui/FaceShapeAvatar';
import { SectionHeader } from '@/components/ui/SectionHeader';

export function FaceShapeSection() {
  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-8 sm:py-10">
      <SectionHeader
        title="SHOP BY FACE SHAPE"
        subtitle="Pair your features with a frame made for your proportions."
        ctaLabel="Shop all"
        ctaHref="/collections/square"
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6 pt-2">
        {FACE_SHAPES.map((item) => (
          <Link
            key={item.id}
            href={`/collections/${item.frameShape}`}
            className="group flex flex-col items-center text-center cursor-pointer focus:outline-none"
          >
            <div className="transition-transform duration-200 group-hover:scale-105">
              <FaceShapeAvatar item={item} />
            </div>
            <span className="mt-2 font-display font-bold text-xs tracking-wider uppercase text-gray-950 group-hover:text-[#054A50]">
              {item.label}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
