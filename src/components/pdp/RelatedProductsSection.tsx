'use client';

import { EyewearProduct, FrameSwatch } from '@/types/eyewear';
import { ProductCard } from '@/components/ui/ProductCard';
import { SectionHeader } from '@/components/ui/SectionHeader';

interface RelatedProductsSectionProps {
  products: EyewearProduct[];
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onOpenQuickView: (product: EyewearProduct, swatch: FrameSwatch, startTryOn?: boolean) => void;
  onAddToCart: (product: EyewearProduct, swatch: FrameSwatch) => void;
  shopAllHref: string;
}

export function RelatedProductsSection({
  products,
  favorites,
  onToggleFavorite,
  onOpenQuickView,
  onAddToCart,
  shopAllHref,
}: RelatedProductsSectionProps) {
  if (products.length === 0) return null;

  return (
    <section className="bg-[#E3F2F6] py-12">
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8">
        <SectionHeader
          title="RELATED PRODUCTS"
          subtitle="Similar silhouettes and customer favorites picked for this frame."
          ctaLabel="View all frames"
          ctaHref={shopAllHref}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              isFavorite={favorites.includes(product.id)}
              onToggleFavorite={onToggleFavorite}
              onOpenQuickView={onOpenQuickView}
              onAddToCart={onAddToCart}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
