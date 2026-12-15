'use client';

import { memo, useCallback, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { EyewearProduct, FrameSwatch } from '@/types/eyewear';
import { ProductCard } from '@/components/ui/ProductCard';
import { SectionHeader } from '@/components/ui/SectionHeader';

interface ProductCarouselSectionProps {
  id?: string;
  title: string;
  products: EyewearProduct[];
  theme: 'ice' | 'teal';
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onOpenQuickView: (product: EyewearProduct, swatch: FrameSwatch, startTryOn?: boolean) => void;
  onAddToCart: (product: EyewearProduct, swatch: FrameSwatch) => void;
  onNavigateToProduct?: (slug: string, swatchId?: string) => void;
  shopAllHref?: string;
  onShopAll?: () => void;
}

export const ProductCarouselSection = memo(function ProductCarouselSection({
  id,
  title,
  products,
  theme,
  favorites,
  onToggleFavorite,
  onOpenQuickView,
  onAddToCart,
  onNavigateToProduct,
  shopAllHref,
  onShopAll,
}: ProductCarouselSectionProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isTeal = theme === 'teal';

  const scrollByCards = useCallback((direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const offset = direction === 'left' ? -300 : 300;
    scrollRef.current.scrollBy({ left: offset, behavior: 'smooth' });
  }, []);

  return (
    <section
      id={id}
      className={`py-10 sm:py-12 ${
        isTeal ? 'bg-[#054A50]' : 'bg-[#E3F2F6]'
      }`}
    >
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8 relative">
        <SectionHeader
          title={title}
          ctaLabel="Shop all"
          ctaHref={shopAllHref}
          onCtaClick={onShopAll}
          theme={isTeal ? 'dark' : 'light'}
        />

        <div className="relative group">
          <button
            type="button"
            onClick={() => scrollByCards('left')}
            aria-label={`Scroll ${title} left`}
            className="hidden md:flex items-center justify-center w-9 h-9 rounded-full bg-white/95 text-gray-900 shadow-md border border-gray-200 absolute -left-3 top-1/2 -translate-y-1/2 z-10 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-white cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div
            ref={scrollRef}
            className="flex gap-4 overflow-x-auto no-scrollbar pb-2 scroll-smooth"
          >
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isFavorite={favorites.includes(product.id)}
                onToggleFavorite={onToggleFavorite}
                onOpenQuickView={onOpenQuickView}
                onAddToCart={onAddToCart}
                onNavigateToProduct={onNavigateToProduct}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => scrollByCards('right')}
            aria-label={`Scroll ${title} right`}
            className="hidden md:flex items-center justify-center w-9 h-9 rounded-full bg-white/95 text-gray-900 shadow-md border border-gray-200 absolute -right-3 top-1/2 -translate-y-1/2 z-10 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-white cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </section>
  );
});
