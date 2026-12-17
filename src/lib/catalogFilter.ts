import type { EyewearProduct, FrameShape } from '@/types/eyewear';

/**
 * Storefront client-side catalog filtering (Phase 2): the exact logic the
 * home search/filters and collection sidebar use, extracted so parity tests
 * can compare it against the server-side Mongo builders in
 * `src/lib/api/catalogQuery.ts`.
 */

export type PriceFilterOption = 'all' | 'under-20' | 'under-30' | '30-plus';
export type CollectionSortOption = 'relevance' | 'price-asc' | 'price-desc' | 'rating';
export type CollectionSizeOption = 'Narrow' | 'Medium' | 'Wide';

export interface CatalogFilterState {
  favoritesOnly: boolean;
  favorites: string[];
  activeShape: FrameShape | null;
  maxPrice: number | null;
  activeFilter: string | null;
  searchQuery: string;
}

export interface CollectionSubFilterState {
  onSaleOnly: boolean;
  selectedShapes: FrameShape[];
  selectedSizes: CollectionSizeOption[];
  priceFilter: PriceFilterOption;
  sortBy: CollectionSortOption;
}

/** Home search + quick filters (previously inline in StoreContext). */
export function filterCatalogProducts(
  products: EyewearProduct[],
  state: CatalogFilterState
): EyewearProduct[] {
  return products.filter((item) => {
    if (state.favoritesOnly && !state.favorites.includes(item.id)) return false;
    if (state.activeShape && item.shape !== state.activeShape) return false;
    if (state.maxPrice !== null && item.price > state.maxPrice) return false;
    if (state.activeFilter) {
      const matchesTag =
        item.categoryTags.includes(state.activeFilter) || item.shape === state.activeFilter;
      if (!matchesTag) return false;
    }
    if (state.searchQuery.trim()) {
      const q = state.searchQuery.toLowerCase();
      const matchesText =
        item.name.toLowerCase().includes(q) ||
        item.brandLine.toLowerCase().includes(q) ||
        item.shape.toLowerCase().includes(q) ||
        item.categoryTags.some((t) => t.includes(q));
      if (!matchesText) return false;
    }
    return true;
  });
}

/** Collection sidebar sub-filters + sort (previously inline in CollectionPageClient). */
export function applyCollectionSubFilters(
  products: EyewearProduct[],
  state: CollectionSubFilterState
): EyewearProduct[] {
  const filtered = products.filter((product) => {
    if (state.onSaleOnly) {
      const isSale =
        (typeof product.originalPrice === 'number' &&
          product.originalPrice > product.price) ||
        product.categoryTags.includes('on-sale');
      if (!isSale) return false;
    }
    if (
      state.selectedShapes.length > 0 &&
      !state.selectedShapes.includes(product.shape)
    ) {
      return false;
    }
    if (
      state.selectedSizes.length > 0 &&
      !state.selectedSizes.includes(product.specifications.sizeLabel)
    ) {
      return false;
    }
    if (state.priceFilter === 'under-20' && product.price > 20) return false;
    if (state.priceFilter === 'under-30' && product.price > 30) return false;
    if (state.priceFilter === '30-plus' && product.price < 30) return false;
    return true;
  });

  const sorted = [...filtered];
  if (state.sortBy === 'price-asc') {
    sorted.sort((a, b) => a.price - b.price);
  } else if (state.sortBy === 'price-desc') {
    sorted.sort((a, b) => b.price - a.price);
  } else if (state.sortBy === 'rating') {
    sorted.sort((a, b) => b.rating - a.rating);
  }
  return sorted;
}
