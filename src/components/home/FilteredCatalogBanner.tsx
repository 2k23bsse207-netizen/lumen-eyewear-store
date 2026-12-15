'use client';

import { memo } from 'react';
import { X } from 'lucide-react';
import { EyewearProduct, FrameShape, FrameSwatch } from '@/types/eyewear';
import { ProductCard } from '@/components/ui/ProductCard';

interface FilteredCatalogBannerProps {
  products: EyewearProduct[];
  searchQuery: string;
  activeFilter: string | null;
  activeShape: FrameShape | null;
  maxPrice: number | null;
  favoritesOnly: boolean;
  favorites: string[];
  onClearAll: () => void;
  onToggleFavorite: (id: string) => void;
  onOpenQuickView: (product: EyewearProduct, swatch: FrameSwatch, startTryOn?: boolean) => void;
  onAddToCart: (product: EyewearProduct, swatch: FrameSwatch) => void;
  onNavigateToProduct?: (slug: string, swatchId?: string) => void;
}

export const FilteredCatalogBanner = memo(function FilteredCatalogBanner({
  products,
  searchQuery,
  activeFilter,
  activeShape,
  maxPrice,
  favoritesOnly,
  favorites,
  onClearAll,
  onToggleFavorite,
  onOpenQuickView,
  onAddToCart,
  onNavigateToProduct,
}: FilteredCatalogBannerProps) {
  const hasActiveFilter =
    Boolean(searchQuery.trim()) ||
    Boolean(activeFilter) ||
    Boolean(activeShape) ||
    maxPrice !== null ||
    favoritesOnly;

  if (!hasActiveFilter) return null;

  const activeLabels: string[] = [];
  if (favoritesOnly) activeLabels.push('Saved Favorites');
  if (searchQuery.trim()) activeLabels.push(`"${searchQuery.trim()}"`);
  if (activeFilter) activeLabels.push(activeFilter.replace(/-/g, ' '));
  if (activeShape) activeLabels.push(`${activeShape} shape`);
  if (maxPrice !== null) activeLabels.push(`Under $${maxPrice}`);

  return (
    <section
      id="filtered-results"
      className="max-w-[1400px] mx-auto px-4 lg:px-8 pt-6 pb-2"
    >
      <div className="bg-[#F6F9FA] border border-gray-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="font-display font-bold text-lg sm:text-xl text-gray-950 capitalize">
              Showing {products.length} Frame{products.length === 1 ? '' : 's'}
            </h2>
            <p className="text-xs text-gray-600 mt-0.5 capitalize">
              Filtered by: {activeLabels.join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-gray-300 text-xs font-semibold text-gray-800 hover:bg-gray-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Clear filters</span>
          </button>
        </div>

        {products.length === 0 ? (
          <div className="text-center py-10">
            <p className="text-sm font-semibold text-gray-800">
              No matching frames found for the current filter.
            </p>
            <button
              type="button"
              onClick={onClearAll}
              className="mt-3 px-5 py-2 rounded-full bg-[#054A50] text-white text-xs font-semibold hover:bg-[#03373C] cursor-pointer"
            >
              View all frames
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
        )}
      </div>
    </section>
  );
});
