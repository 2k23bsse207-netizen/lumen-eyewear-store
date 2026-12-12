import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Home, SlidersHorizontal } from 'lucide-react';
import {
  ALL_PRODUCTS,
  getPrimaryCategoryForProduct,
  getProductBySlug,
  getRelatedProducts,
  getReviewsForProduct,
} from '../lib/data';
import {
  EyewearProduct,
  FrameSwatch,
  LensCustomizationSummary,
  ProductReview,
} from '../types/eyewear';
import { ProductGallery } from '../components/pdp/ProductGallery';
import {
  PDP_LENS_OPTIONS,
  ProductPurchasePanel,
} from '../components/pdp/ProductPurchasePanel';
import { ProductSpecsSection } from '../components/pdp/ProductSpecsSection';
import { ProductReviewsSection } from '../components/pdp/ProductReviewsSection';
import { RelatedProductsSection } from '../components/pdp/RelatedProductsSection';
import { ProductNotFound } from '../components/pdp/ProductNotFound';
import { LensCustomizerFlow } from '../components/customizer/LensCustomizerFlow';

interface ProductDetailPageProps {
  slug: string;
  initialSwatchId?: string | null;
  catalogProducts?: EyewearProduct[];
  favorites: string[];
  customReviews: ProductReview[];
  helpfulReviewIds: string[];
  onToggleHelpfulReview: (reviewId: string) => void;
  onSubmitReview: (review: Omit<ProductReview, 'id' | 'date' | 'helpfulCount'>) => void;
  onToggleFavorite: (productId: string) => void;
  onAddToCart: (
    product: EyewearProduct,
    swatch: FrameSwatch,
    lensOption: string,
    quantity: number,
    unitPrice: number,
    customization?: LensCustomizationSummary
  ) => void;
  onOpenQuickView: (product: EyewearProduct, swatch: FrameSwatch, startTryOn?: boolean) => void;
  onNavigateToProduct: (slug: string, swatchId?: string) => void;
  onNavigateToCollection: (slug: string) => void;
  onNavigateHome: () => void;
}

export function ProductDetailPage({
  slug,
  initialSwatchId,
  catalogProducts = ALL_PRODUCTS,
  favorites,
  customReviews,
  helpfulReviewIds,
  onToggleHelpfulReview,
  onSubmitReview,
  onToggleFavorite,
  onAddToCart,
  onOpenQuickView,
  onNavigateToProduct,
  onNavigateToCollection,
  onNavigateHome,
}: ProductDetailPageProps) {
  const product = useMemo(
    () => getProductBySlug(slug, catalogProducts),
    [slug, catalogProducts]
  );

  const [selectedSwatch, setSelectedSwatch] = useState<FrameSwatch | null>(null);
  const [selectedLens, setSelectedLens] = useState(PDP_LENS_OPTIONS[0]);
  const [customizerActive, setCustomizerActive] = useState(false);
  const [customizerQuantity, setCustomizerQuantity] = useState(1);

  useEffect(() => {
    if (!product) {
      setSelectedSwatch(null);
      return;
    }
    const matched = initialSwatchId
      ? product.swatches.find((s) => s.id === initialSwatchId)
      : undefined;
    setSelectedSwatch(matched || product.swatches[0]);
    setSelectedLens(PDP_LENS_OPTIONS[0]);
    setCustomizerActive(false);
    setCustomizerQuantity(1);
  }, [product, initialSwatchId]);

  if (!product) {
    return (
      <ProductNotFound
        slug={slug}
        onBackHome={onNavigateHome}
        onNavigateToProduct={(nextSlug) => onNavigateToProduct(nextSlug)}
      />
    );
  }

  const activeSwatch = selectedSwatch || product.swatches[0];
  const isFavorite = favorites.includes(product.id);
  const related = getRelatedProducts(product, 4, catalogProducts);
  const category = getPrimaryCategoryForProduct(product);
  const reviews = getReviewsForProduct(product.id, customReviews);
  const hasCustomReviewsForProduct = customReviews.some((r) => r.productId === product.id);
  const unitPrice = product.price + selectedLens.priceAdd;

  const handleQuickAdd = (qty = 1) => {
    onAddToCart(product, activeSwatch, selectedLens.label, qty, unitPrice);
  };

  const handleStartCustomizer = (qty: number) => {
    setCustomizerQuantity(qty);
    setCustomizerActive(true);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleCompleteCustomization = (
    customization: LensCustomizationSummary,
    customUnitPrice: number,
    qty: number
  ) => {
    onAddToCart(
      product,
      activeSwatch,
      `${customization.usageLabel} · ${customization.lensTypeLabel}`,
      qty,
      customUnitPrice,
      customization
    );
  };

  return (
    <div className="bg-white pb-16 lg:pb-0">
      {/* Dedicated Top PDP Breadcrumb Bar */}
      <div className="bg-[#F6F9FA] border-b border-gray-200">
        <div className="max-w-[1400px] mx-auto px-4 lg:px-8 h-11 flex items-center justify-between gap-4">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-gray-600 min-w-0 overflow-x-auto no-scrollbar"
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
            <a
              href={`/collections/${category.slug}`}
              onClick={(e) => {
                e.preventDefault();
                onNavigateToCollection(category.slug);
              }}
              className="hover:text-[#054A50] hover:underline whitespace-nowrap shrink-0"
            >
              {category.label}
            </a>
            <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <button
              type="button"
              onClick={() => setCustomizerActive(false)}
              className={`whitespace-nowrap shrink-0 cursor-pointer ${
                customizerActive
                  ? 'hover:text-[#054A50] hover:underline'
                  : 'text-gray-950 font-semibold'
              }`}
            >
              {product.name}
            </button>
            {customizerActive && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                <span className="text-[#054A50] font-semibold whitespace-nowrap shrink-0">
                  Lens &amp; Prescription Builder
                </span>
              </>
            )}
          </nav>

          {customizerActive ? (
            <button
              type="button"
              onClick={() => setCustomizerActive(false)}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Frame Overview</span>
            </button>
          ) : (
            <a
              href={`/collections/${category.slug}`}
              onClick={(e) => {
                e.preventDefault();
                onNavigateToCollection(category.slug);
              }}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>More {category.label}</span>
            </a>
          )}
        </div>
      </div>

      {customizerActive ? (
        /* Interactive 4-Step Lens & Prescription Customizer View */
        <LensCustomizerFlow
          product={product}
          selectedSwatch={activeSwatch}
          onSelectSwatch={setSelectedSwatch}
          initialQuantity={customizerQuantity}
          onBackToFrame={() => {
            setCustomizerActive(false);
            if (typeof window !== 'undefined') {
              window.scrollTo({ top: 0, behavior: 'auto' });
            }
          }}
          onCompleteCustomization={handleCompleteCustomization}
        />
      ) : (
        <>
          {/* Main 2-Column PDP Split */}
          <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-8 sm:py-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-12 items-start">
              <div className="lg:col-span-7">
                <ProductGallery
                  product={product}
                  selectedSwatch={activeSwatch}
                  selectedLensTint={selectedLens.tint}
                  isFavorite={isFavorite}
                  onToggleFavorite={() => onToggleFavorite(product.id)}
                />
              </div>

              <div className="lg:col-span-5">
                <ProductPurchasePanel
                  product={product}
                  selectedSwatch={activeSwatch}
                  onSelectSwatch={setSelectedSwatch}
                  selectedLens={selectedLens}
                  onSelectLens={setSelectedLens}
                  isFavorite={isFavorite}
                  onToggleFavorite={() => onToggleFavorite(product.id)}
                  onAddToBag={(qty) => handleQuickAdd(qty)}
                  onStartCustomizer={handleStartCustomizer}
                  totalReviewsCount={reviews.length}
                />
              </div>
            </div>
          </section>

          {/* Dimensions, Specs & Story */}
          <ProductSpecsSection product={product} />

          {/* Customer Reviews Section */}
          <ProductReviewsSection
            product={product}
            reviews={reviews}
            hasCustomReviews={hasCustomReviewsForProduct}
            helpfulIds={helpfulReviewIds}
            onToggleHelpful={onToggleHelpfulReview}
            onSubmitReview={onSubmitReview}
          />

          {/* Related Products */}
          <RelatedProductsSection
            products={related}
            favorites={favorites}
            onToggleFavorite={onToggleFavorite}
            onOpenQuickView={onOpenQuickView}
            onAddToCart={(p, sw) => onAddToCart(p, sw, 'Standard Clear Lenses', 1, p.price)}
            onNavigateToProduct={onNavigateToProduct}
            onShopAll={() => onNavigateToCollection(category.slug)}
          />

          {/* Mobile Sticky Bottom Bar */}
          <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-gray-200 px-4 py-2.5 flex items-center justify-between gap-3 shadow-lg">
            <div className="min-w-0">
              <p className="font-bold text-xs text-gray-950 truncate">{product.name}</p>
              <p className="text-xs font-bold text-[#054A50] tabular-nums">
                From ${unitPrice.toFixed(2)} · {activeSwatch.name}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleStartCustomizer(1)}
              className="px-5 py-2 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Select Lenses</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
