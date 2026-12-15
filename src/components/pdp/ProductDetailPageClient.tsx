'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight, Home, SlidersHorizontal } from 'lucide-react';
import {
  getPrimaryCategoryForProduct,
  getProductBySlug,
  getRelatedProducts,
  getReviewsForProduct,
} from '@/lib/data';
import {
  useStoreActions,
  useStoreCart,
  useStoreCatalog,
  useStoreFavorites,
} from '@/context/StoreContext';
import {
  getRemainingStockForProduct,
  resolveProductStock,
} from '@/lib/cartStock';
import { roundCurrency } from '@/lib/quickViewPricing';
import { FrameSwatch, LensCustomizationSummary } from '@/types/eyewear';
import { ProductGallery } from '@/components/pdp/ProductGallery';
import {
  PDP_LENS_OPTIONS,
  ProductPurchasePanel,
} from '@/components/pdp/ProductPurchasePanel';
import { ProductSpecsSection } from '@/components/pdp/ProductSpecsSection';
import { ProductReviewsSection } from '@/components/pdp/ProductReviewsSection';
import { RelatedProductsSection } from '@/components/pdp/RelatedProductsSection';
import { ProductNotFound } from '@/components/pdp/ProductNotFound';
import { LensCustomizerFlow } from '@/components/customizer/LensCustomizerFlow';

interface ProductDetailPageClientProps {
  slug: string;
  initialSwatchId?: string | null;
}

export function ProductDetailPageClient({
  slug,
  initialSwatchId,
}: ProductDetailPageClientProps) {
  const {
    hasHydrated,
    activeCatalogProducts,
    customReviews,
    helpfulReviewIds,
  } = useStoreCatalog();
  const { cartItems } = useStoreCart();
  const { favorites } = useStoreFavorites();
  const {
    toggleHelpfulReview,
    submitReview,
    toggleFavorite,
    addToCart,
    setQuickViewState,
  } = useStoreActions();

  const product = useMemo(
    () => getProductBySlug(slug, activeCatalogProducts),
    [slug, activeCatalogProducts]
  );
  const productId = product?.id;

  const [selectedSwatch, setSelectedSwatch] = useState<FrameSwatch | null>(() => {
    if (!product) return null;
    const matched = initialSwatchId
      ? product.swatches.find((s) => s.id === initialSwatchId)
      : undefined;
    return matched || product.swatches[0] || null;
  });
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
    // Reset local PDP controls only when navigating to a different product ID or initial swatch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, initialSwatchId]);

  if (!product) {
    if (!hasHydrated) {
      return (
        <div className="bg-white max-w-[1400px] mx-auto px-4 lg:px-8 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
            <div className="lg:col-span-7 h-[420px] rounded-2xl bg-[#F6F9FA]" />
            <div className="lg:col-span-5 space-y-4">
              <div className="h-4 w-28 rounded bg-gray-100" />
              <div className="h-8 w-56 rounded bg-gray-100" />
              <div className="h-6 w-24 rounded bg-gray-100" />
              <div className="h-32 w-full rounded-xl bg-gray-100 mt-4" />
            </div>
          </div>
        </div>
      );
    }
    return <ProductNotFound slug={slug} />;
  }

  const activeSwatch = selectedSwatch || product.swatches[0];
  const isFavorite = favorites.includes(product.id);
  const related = getRelatedProducts(product, 4, activeCatalogProducts);
  const category = getPrimaryCategoryForProduct(product);
  const reviews = getReviewsForProduct(product.id, customReviews);
  const hasCustomReviewsForProduct = customReviews.some(
    (r) => r.productId === product.id
  );
  const unitPrice = roundCurrency(product.price + selectedLens.priceAdd);
  const availableStock = resolveProductStock(product);
  const remainingStock = getRemainingStockForProduct(cartItems, product);
  const isOutOfStock = availableStock <= 0;
  const canStartPurchase = !isOutOfStock && remainingStock > 0;

  const handleQuickAdd = (qty = 1) => {
    return addToCart(product, activeSwatch, selectedLens.label, qty, unitPrice);
  };

  const handleStartCustomizer = (qty: number) => {
    if (!canStartPurchase) return;
    setCustomizerQuantity(Math.min(qty, remainingStock));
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
    addToCart(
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
      <div className="bg-[#F6F9FA] border-b border-gray-200">
        <div className="max-w-[1400px] mx-auto px-4 lg:px-8 h-11 flex items-center justify-between gap-4">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-gray-600 min-w-0 overflow-x-auto no-scrollbar"
          >
            <Link
              href="/"
              className="inline-flex items-center gap-1 hover:text-[#054A50] hover:underline whitespace-nowrap shrink-0"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Home</span>
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <Link
              href={`/collections/${category.slug}`}
              className="hover:text-[#054A50] hover:underline whitespace-nowrap shrink-0"
            >
              {category.label}
            </Link>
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
            <Link
              href={`/collections/${category.slug}`}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>More {category.label}</span>
            </Link>
          )}
        </div>
      </div>

      {customizerActive ? (
        <LensCustomizerFlow
          product={product}
          selectedSwatch={activeSwatch}
          onSelectSwatch={setSelectedSwatch}
          initialQuantity={customizerQuantity}
          remainingStock={remainingStock}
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
          <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-8 sm:py-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-12 items-start">
              <div className="lg:col-span-7">
                <ProductGallery
                  product={product}
                  selectedSwatch={activeSwatch}
                  selectedLensTint={selectedLens.tint}
                  isFavorite={isFavorite}
                  onToggleFavorite={() => toggleFavorite(product.id)}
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
                  onToggleFavorite={() => toggleFavorite(product.id)}
                  onAddToBag={(qty) => handleQuickAdd(qty)}
                  onStartCustomizer={handleStartCustomizer}
                  totalReviewsCount={reviews.length}
                  remainingStock={remainingStock}
                />
              </div>
            </div>
          </section>

          <ProductSpecsSection product={product} />

          <ProductReviewsSection
            product={product}
            reviews={reviews}
            hasCustomReviews={hasCustomReviewsForProduct}
            helpfulIds={helpfulReviewIds}
            onToggleHelpful={toggleHelpfulReview}
            onSubmitReview={submitReview}
          />

          <RelatedProductsSection
            products={related}
            favorites={favorites}
            onToggleFavorite={toggleFavorite}
            onOpenQuickView={(p, sw, startTryOn = false) =>
              setQuickViewState({ product: p, swatch: sw, startTryOn })
            }
            onAddToCart={(p, sw) =>
              addToCart(p, sw, 'Standard Clear Lenses', 1, p.price)
            }
            shopAllHref={`/collections/${category.slug}`}
          />

          <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-gray-200 px-4 py-2.5 flex items-center justify-between gap-3 shadow-lg">
            <div className="min-w-0">
              <p className="font-bold text-xs text-gray-950 truncate">{product.name}</p>
              <p className="text-xs font-bold text-[#054A50] tabular-nums">
                From ${unitPrice.toFixed(2)} · {activeSwatch.name}
              </p>
            </div>
            <button
              type="button"
              disabled={!canStartPurchase}
              onClick={() => handleStartCustomizer(1)}
              className="px-5 py-2 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:bg-gray-200 disabled:text-gray-500 disabled:hover:bg-gray-200 disabled:cursor-not-allowed"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {isOutOfStock
                  ? 'Out of Stock'
                  : !canStartPurchase
                  ? 'Max in Bag'
                  : 'Select Lenses'}
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
