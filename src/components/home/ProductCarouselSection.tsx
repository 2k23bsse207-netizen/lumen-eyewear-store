'use client';

import {
  KeyboardEvent,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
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

const SCROLL_EDGE_EPSILON_PX = 2;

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
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > SCROLL_EDGE_EPSILON_PX);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > SCROLL_EDGE_EPSILON_PX);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollRef.current;
    if (!el) return;

    const handleScroll = () => updateScrollState();
    el.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll);

    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleScroll);
      resizeObserver.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      resizeObserver?.disconnect();
    };
  }, [updateScrollState, products.length]);

  const scrollByViewport = useCallback((direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.8));
    const offset = direction === 'left' ? -step : step;
    el.scrollBy({ left: offset, behavior: 'smooth' });
  }, []);

  const handleTrackKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        scrollByViewport('right');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        scrollByViewport('left');
      }
    },
    [scrollByViewport]
  );

  const isScrollable = canScrollLeft || canScrollRight;
  const headingId = id ? `${id}-heading` : undefined;

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={`py-12 sm:py-14 ${isTeal ? 'bg-[#054A50]' : 'bg-[#E3F2F6]'}`}
    >
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8 relative">
        <SectionHeader
          title={title}
          headingId={headingId}
          ctaLabel="Shop all"
          ctaHref={shopAllHref}
          onCtaClick={onShopAll}
          theme={isTeal ? 'dark' : 'light'}
        />

        <div
          role="region"
          aria-roledescription="carousel"
          aria-label={title}
          className="relative"
        >
          {isScrollable && (
            <button
              type="button"
              onClick={() => scrollByViewport('left')}
              disabled={!canScrollLeft}
              aria-disabled={!canScrollLeft}
              aria-label={`Scroll ${title} left`}
              className={`hidden md:flex items-center justify-center w-10 h-10 rounded-full bg-white text-gray-900 shadow-md border border-gray-200 absolute -left-3 top-1/2 -translate-y-1/2 z-10 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50] ${
                canScrollLeft
                  ? 'opacity-95 hover:opacity-100 hover:bg-[#F4F9FB] cursor-pointer'
                  : 'opacity-35 cursor-not-allowed'
              }`}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          <div
            ref={scrollRef}
            tabIndex={0}
            onKeyDown={handleTrackKeyDown}
            className="flex gap-4 sm:gap-5 overflow-x-auto no-scrollbar pb-2 scroll-smooth snap-x snap-mandatory touch-pan-x focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50] rounded-2xl"
          >
            {products.map((product) => (
              <div
                key={product.id}
                className="w-[268px] sm:w-[278px] shrink-0 snap-start flex"
              >
                <ProductCard
                  product={product}
                  isFavorite={favorites.includes(product.id)}
                  onToggleFavorite={onToggleFavorite}
                  onOpenQuickView={onOpenQuickView}
                  onAddToCart={onAddToCart}
                  onNavigateToProduct={onNavigateToProduct}
                  className="w-full"
                />
              </div>
            ))}
          </div>

          {isScrollable && (
            <button
              type="button"
              onClick={() => scrollByViewport('right')}
              disabled={!canScrollRight}
              aria-disabled={!canScrollRight}
              aria-label={`Scroll ${title} right`}
              className={`hidden md:flex items-center justify-center w-10 h-10 rounded-full bg-white text-gray-900 shadow-md border border-gray-200 absolute -right-3 top-1/2 -translate-y-1/2 z-10 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50] ${
                canScrollRight
                  ? 'opacity-95 hover:opacity-100 hover:bg-[#F4F9FB] cursor-pointer'
                  : 'opacity-35 cursor-not-allowed'
              }`}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
});
