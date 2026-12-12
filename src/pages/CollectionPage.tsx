import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Glasses,
  Home,
  RotateCcw,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import { ALL_PRODUCTS, getCollectionBySlug, getProductsForCollection } from '../lib/data';
import { EyewearProduct, FrameShape, FrameSwatch } from '../types/eyewear';
import { ProductCard } from '../components/ui/ProductCard';

type SortOption = 'relevance' | 'price-asc' | 'price-desc' | 'rating';
type PriceFilterOption = 'all' | 'under-20' | 'under-30' | '30-plus';

interface CollectionPageProps {
  slug: string;
  catalogProducts?: EyewearProduct[];
  favorites: string[];
  onToggleFavorite: (productId: string) => void;
  onAddToCart: (product: EyewearProduct, swatch: FrameSwatch) => void;
  onOpenQuickView: (product: EyewearProduct, swatch: FrameSwatch, startTryOn?: boolean) => void;
  onNavigateToProduct: (slug: string, swatchId?: string) => void;
  onNavigateToCollection: (slug: string) => void;
  onNavigateHome: () => void;
}

export function CollectionPage({
  slug,
  catalogProducts = ALL_PRODUCTS,
  favorites,
  onToggleFavorite,
  onAddToCart,
  onOpenQuickView,
  onNavigateToProduct,
  onNavigateToCollection,
  onNavigateHome,
}: CollectionPageProps) {
  const collection = useMemo(() => getCollectionBySlug(slug), [slug]);
  const baseProducts = useMemo(
    () => (collection ? getProductsForCollection(collection, catalogProducts) : []),
    [collection, catalogProducts]
  );

  const [sortBy, setSortBy] = useState<SortOption>('relevance');
  const [selectedShapes, setSelectedShapes] = useState<FrameShape[]>([]);
  const [selectedSizes, setSelectedSizes] = useState<Array<'Narrow' | 'Medium' | 'Wide'>>([]);
  const [priceFilter, setPriceFilter] = useState<PriceFilterOption>('all');
  const [onSaleOnly, setOnSaleOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);

  // Reset sidebar filters whenever collection slug changes
  useEffect(() => {
    setSortBy('relevance');
    setSelectedShapes([]);
    setSelectedSizes([]);
    setPriceFilter('all');
    setOnSaleOnly(false);
  }, [slug]);

  const availableShapes = useMemo(() => {
    const shapes = new Set<FrameShape>();
    baseProducts.forEach((p) => shapes.add(p.shape));
    return Array.from(shapes);
  }, [baseProducts]);

  const filteredAndSortedProducts = useMemo(() => {
    const filtered = baseProducts.filter((product) => {
      if (onSaleOnly) {
        const isSale =
          (typeof product.originalPrice === 'number' && product.originalPrice > product.price) ||
          product.categoryTags.includes('on-sale');
        if (!isSale) return false;
      }
      if (selectedShapes.length > 0 && !selectedShapes.includes(product.shape)) {
        return false;
      }
      if (
        selectedSizes.length > 0 &&
        !selectedSizes.includes(product.specifications.sizeLabel)
      ) {
        return false;
      }
      if (priceFilter === 'under-20' && product.price > 20) return false;
      if (priceFilter === 'under-30' && product.price > 30) return false;
      if (priceFilter === '30-plus' && product.price < 30) return false;
      return true;
    });

    const sorted = [...filtered];
    if (sortBy === 'price-asc') {
      sorted.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-desc') {
      sorted.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'rating') {
      sorted.sort((a, b) => b.rating - a.rating);
    }
    return sorted;
  }, [baseProducts, onSaleOnly, selectedShapes, selectedSizes, priceFilter, sortBy]);

  if (!collection) {
    return (
      <section className="max-w-[780px] mx-auto px-4 py-16 sm:py-24 text-center">
        <div className="w-16 h-16 rounded-2xl bg-[#E3F2F6] text-[#054A50] flex items-center justify-center mx-auto mb-5">
          <Glasses className="w-8 h-8" />
        </div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#054A50]">
          404 · Collection Not Found
        </p>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-gray-950 mt-2">
          We couldn&apos;t find that collection
        </h1>
        <p className="text-sm text-gray-600 mt-3 max-w-md mx-auto">
          No collection matches <span className="font-semibold text-gray-900">&ldquo;{slug}&rdquo;</span>. Explore our curated collections below.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Homepage</span>
          </button>
          {[
            { label: 'Friends & Family Sale', slug: 'friends-and-family-sale' },
            { label: 'Holiday Best Sellers', slug: 'holiday-best-sellers' },
            { label: 'Polarized Sunglasses', slug: 'sunglasses' },
            { label: 'Under $30', slug: 'under-30' },
          ].map((item) => (
            <button
              key={item.slug}
              type="button"
              onClick={() => onNavigateToCollection(item.slug)}
              className="px-4 py-2 rounded-full border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:border-[#054A50] hover:text-[#054A50] cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>
    );
  }

  const hasActiveSubFilters =
    selectedShapes.length > 0 ||
    selectedSizes.length > 0 ||
    priceFilter !== 'all' ||
    onSaleOnly;

  const resetSubFilters = () => {
    setSelectedShapes([]);
    setSelectedSizes([]);
    setPriceFilter('all');
    setOnSaleOnly(false);
  };

  const toggleShape = (shape: FrameShape) => {
    setSelectedShapes((prev) =>
      prev.includes(shape) ? prev.filter((s) => s !== shape) : [...prev, shape]
    );
  };

  const toggleSize = (size: 'Narrow' | 'Medium' | 'Wide') => {
    setSelectedSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]
    );
  };

  const isDarkBanner = collection.bannerTextColor !== 'dark';

  return (
    <div className="bg-white pb-16">
      {/* Top Collection Breadcrumb Strip */}
      <div className="bg-[#F6F9FA] border-b border-gray-200">
        <div className="max-w-[1400px] mx-auto px-4 lg:px-8 h-11 flex items-center justify-between gap-4">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-gray-600 min-w-0"
          >
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigateHome();
              }}
              className="inline-flex items-center gap-1 hover:text-[#054A50] hover:underline whitespace-nowrap shrink-0"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Home</span>
            </a>
            <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <span className="text-gray-950 font-semibold truncate">{collection.title}</span>
          </nav>

          <button
            type="button"
            onClick={onNavigateHome}
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </button>
        </div>
      </div>

      {/* Dynamic Collection Hero Banner */}
      <section className="max-w-[1400px] mx-auto px-4 lg:px-8 pt-6">
        <div
          style={{ backgroundColor: collection.bannerBg }}
          className={`relative overflow-hidden rounded-2xl min-h-[190px] sm:min-h-[220px] flex items-center px-6 sm:px-10 py-8 ${
            isDarkBanner ? 'text-white' : 'text-gray-950'
          }`}
        >
          {collection.bannerImageUrl && (
            <>
              <img
                src={collection.bannerImageUrl}
                alt={collection.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <div
                className={`absolute inset-0 ${
                  isDarkBanner
                    ? 'bg-gradient-to-r from-black/80 via-black/55 to-black/20'
                    : 'bg-gradient-to-r from-[#CBE6EE]/95 via-[#CBE6EE]/80 to-transparent'
                }`}
                aria-hidden="true"
              />
            </>
          )}

          <div className="relative z-10 max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {collection.promoBadge && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                    isDarkBanner
                      ? 'bg-[#F7D426] text-gray-950'
                      : 'bg-[#054A50] text-white'
                  }`}
                >
                  <Tag className="w-3 h-3" />
                  <span>{collection.promoBadge}</span>
                </span>
              )}
              <span
                className={`text-xs font-bold uppercase tracking-widest ${
                  isDarkBanner ? 'text-white/85' : 'text-[#054A50]'
                }`}
              >
                {collection.subtitle}
              </span>
            </div>

            <h1 className="font-display font-extrabold text-2xl sm:text-4xl tracking-tight text-balance">
              {collection.title}
            </h1>

            <p
              className={`text-xs sm:text-sm max-w-xl leading-relaxed ${
                isDarkBanner ? 'text-white/90' : 'text-gray-800'
              }`}
            >
              {collection.description}
            </p>

            {collection.subLinks && collection.subLinks.length > 0 && (
              <div className="pt-2 flex flex-wrap items-center gap-2">
                {collection.subLinks.map((sub) => (
                  <button
                    key={sub.slug}
                    type="button"
                    onClick={() => onNavigateToCollection(sub.slug)}
                    className={`px-3.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      isDarkBanner
                        ? 'bg-white/15 border-white/30 text-white hover:bg-white hover:text-gray-950'
                        : 'bg-white/90 border-gray-300 text-gray-900 hover:bg-gray-950 hover:text-white'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Toolbar: Filter Toggle + Count + Sort */}
      <section className="max-w-[1400px] mx-auto px-4 lg:px-8 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setFiltersOpen((o) => !o)}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:border-[#054A50] hover:text-[#054A50] cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{filtersOpen ? 'Hide Filters' : 'Show Filters'}</span>
            </button>

            <span className="text-xs sm:text-sm text-gray-600 tabular-nums">
              Showing <strong className="text-gray-950">{filteredAndSortedProducts.length}</strong>{' '}
              {filteredAndSortedProducts.length === 1 ? 'frame' : 'frames'}
              {baseProducts.length !== filteredAndSortedProducts.length &&
                ` (filtered from ${baseProducts.length})`}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="collection-sort" className="font-semibold text-gray-700">
              Sort by:
            </label>
            <select
              id="collection-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="h-9 px-3 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#054A50] cursor-pointer"
            >
              <option value="relevance">Relevance</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="rating">Top Rated</option>
            </select>
          </div>
        </div>

        {/* Main Content: Sidebar Filters + Product Grid */}
        <div className="flex flex-col lg:flex-row gap-8 pt-6 items-start">
          {filtersOpen && (
            <aside className="w-full lg:w-60 shrink-0 space-y-6 bg-[#F8FAFB] lg:bg-transparent p-4 lg:p-0 rounded-xl border lg:border-0 border-gray-200">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-gray-950">
                  Filter Results
                </h2>
                {hasActiveSubFilters && (
                  <button
                    type="button"
                    onClick={resetSubFilters}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#054A50] hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {/* Sale Toggle (shown when collection isn't strictly discounted-only) */}
              {!collection.onlyDiscounted && (
                <div className="pt-4 border-t border-gray-200">
                  <p className="text-xs font-bold text-gray-900 mb-2.5">Promotions</p>
                  <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onSaleOnly}
                      onChange={(e) => setOnSaleOnly(e.target.checked)}
                      className="rounded border-gray-300 text-[#054A50] focus:ring-[#054A50]"
                    />
                    <span className="font-medium">On Sale / Discounted Only</span>
                  </label>
                </div>
              )}

              {/* Frame Shape Filter */}
              {availableShapes.length > 1 && (
                <div className="pt-4 border-t border-gray-200">
                  <p className="text-xs font-bold text-gray-900 mb-2.5">Frame Shape</p>
                  <div className="space-y-2">
                    {availableShapes.map((shape) => {
                      const checked = selectedShapes.includes(shape);
                      return (
                        <label
                          key={shape}
                          className="flex items-center gap-2 text-xs text-gray-700 capitalize cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleShape(shape)}
                            className="rounded border-gray-300 text-[#054A50] focus:ring-[#054A50]"
                          />
                          <span>{shape.replace('-', ' ')}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Frame Size Filter */}
              <div className="pt-4 border-t border-gray-200">
                <p className="text-xs font-bold text-gray-900 mb-2.5">Frame Size</p>
                <div className="space-y-2">
                  {(['Narrow', 'Medium', 'Wide'] as const).map((sz) => (
                    <label
                      key={sz}
                      className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={selectedSizes.includes(sz)}
                        onChange={() => toggleSize(sz)}
                        className="rounded border-gray-300 text-[#054A50] focus:ring-[#054A50]"
                      />
                      <span>{sz} Fit</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Price Tier Filter */}
              <div className="pt-4 border-t border-gray-200">
                <p className="text-xs font-bold text-gray-900 mb-2.5">Price</p>
                <div className="space-y-2 text-xs text-gray-700">
                  {[
                    { id: 'all', label: 'Any Price' },
                    { id: 'under-20', label: 'Under $20' },
                    { id: 'under-30', label: 'Under $30' },
                    { id: '30-plus', label: '$30 and up' },
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className="flex items-center gap-2 cursor-pointer select-none"
                    >
                      <input
                        type="radio"
                        name="collection-price-filter"
                        checked={priceFilter === opt.id}
                        onChange={() => setPriceFilter(opt.id as PriceFilterOption)}
                        className="border-gray-300 text-[#054A50] focus:ring-[#054A50]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </aside>
          )}

          {/* Product Grid */}
          <div className="flex-1 w-full">
            {filteredAndSortedProducts.length === 0 ? (
              <div className="rounded-2xl border border-gray-200 bg-[#F8FAFB] py-14 px-6 text-center">
                <p className="font-display font-bold text-lg text-gray-950">
                  No frames match those filters
                </p>
                <p className="text-xs sm:text-sm text-gray-600 mt-1.5">
                  Try clearing one or more sidebar filters to view all {baseProducts.length} frames in {collection.title}.
                </p>
                <button
                  type="button"
                  onClick={resetSubFilters}
                  className="mt-4 inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Filters</span>
                </button>
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 ${
                  filtersOpen ? 'xl:grid-cols-3' : 'lg:grid-cols-4'
                } gap-4`}
              >
                {filteredAndSortedProducts.map((product) => (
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
        </div>
      </section>
    </div>
  );
}
