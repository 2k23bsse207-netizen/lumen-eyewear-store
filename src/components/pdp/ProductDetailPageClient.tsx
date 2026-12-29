'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight, Home, SlidersHorizontal } from 'lucide-react';
import { getPrimaryCategoryForProduct } from '@/lib/data';
import {
  computeReviewStats,
  type CreateReviewInput,
  type ProductReviewsPayload,
  type ReviewSortOption,
} from '@/lib/reviewsShared';
import { ApiClientError } from '@/lib/api/client';
import {
  useCreateProductReviewMutation,
  useProductReviewsQuery,
  useToggleHelpfulVoteMutation,
} from '@/hooks/useProductReviews';
import { useAuth } from '@/context/AuthContext';
import {
  useStoreActions,
  useStoreCart,
  useStoreCatalog,
  useStoreFavorites,
} from '@/context/StoreContext';
import { overlayLiveProductStock } from '@/lib/realtimeShared';
import {
  getRemainingStockForProduct,
  resolveSwatchStock,
} from '@/lib/cartStock';
import { useProductCustomizationQuery } from '@/hooks/useProductCustomization';
import {
  getQuickSelectConfig,
  roundCurrency,
  type ProductCustomizationCatalog,
} from '@/lib/productCustomizationShared';
import { resolveSwatchFramePrice } from '@/lib/productVariants';
import { EyewearProduct, FrameSwatch, LensCustomizationSummary } from '@/types/eyewear';
import { ProductGallery } from '@/components/pdp/ProductGallery';
import { ProductPurchasePanel } from '@/components/pdp/ProductPurchasePanel';
import { ProductSpecsSection } from '@/components/pdp/ProductSpecsSection';
import { ProductReviewsSection } from '@/components/pdp/ProductReviewsSection';
import { RelatedProductsSection } from '@/components/pdp/RelatedProductsSection';
import { ProductNotFound } from '@/components/pdp/ProductNotFound';
import { LensCustomizerFlow } from '@/components/customizer/LensCustomizerFlow';

interface ProductDetailPageClientProps {
  slug: string;
  /** Server-fetched product (`null` = unknown/inactive slug -> 404 UI). */
  product: EyewearProduct | null;
  /** Server-fetched related products (empty when `product` is null). */
  related: EyewearProduct[];
  initialSwatchId?: string | null;
  /** Server-fetched initial reviews payload per D11. */
  initialReviews?: ProductReviewsPayload | null;
  initialViewerId?: string | null;
  /** Server-fetched DB customization payload (`null` on failure -> client retry). */
  initialCustomization?: ProductCustomizationCatalog | null;
}

export function ProductDetailPageClient({
  slug,
  product,
  related,
  initialSwatchId,
  initialReviews = null,
  initialViewerId = null,
  initialCustomization = null,
}: ProductDetailPageClientProps) {
  const { currentUser, hasHydrated: authHydrated, setAuthRedirectPath } = useAuth();
  const { cartItems } = useStoreCart();
  const { catalogProducts } = useStoreCatalog();
  const { favorites } = useStoreFavorites();
  const {
    syncProductRating,
    toggleFavorite,
    addToCart,
    setQuickViewState,
    showToast,
  } = useStoreActions();

  const productId = product?.id;
  const productSlug = product?.slug ?? slug;

  const matchedInitialSwatch = useMemo(() => {
    if (!product || !initialSwatchId) return undefined;
    return product.swatches.find((s) => s.id === initialSwatchId);
  }, [product, initialSwatchId]);

  const [selectedSwatch, setSelectedSwatch] = useState<FrameSwatch | null>(() => {
    if (!product) return null;
    return matchedInitialSwatch || product.swatches[0] || null;
  });
  const [hasSelectedVariant, setHasSelectedVariant] = useState<boolean>(() =>
    Boolean(matchedInitialSwatch)
  );
  const resolveDefaultQuickSelectCode = (
    catalog: ProductCustomizationCatalog | null
  ): string | null => {
    const list = catalog?.groups.quickSelect ?? [];
    if (list.length === 0) return null;
    const preferred = catalog?.defaults?.quickSelectCode;
    if (preferred && list.some((o) => o.code === preferred)) return preferred;
    return list[0]!.code;
  };
  const [selectedLensCode, setSelectedLensCode] = useState<string | null>(
    () => resolveDefaultQuickSelectCode(initialCustomization)
  );
  const [lensSelectionNotice, setLensSelectionNotice] = useState<string | null>(null);
  const [customizerActive, setCustomizerActive] = useState(false);
  const [customizerQuantity, setCustomizerQuantity] = useState(1);

  const [sortBy, setSortBy] = useState<ReviewSortOption>('newest');
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [pendingHelpfulReviewId, setPendingHelpfulReviewId] = useState<string | null>(
    null
  );

  const customizationQuery = useProductCustomizationQuery(productSlug, {
    initialData: initialCustomization,
    enabled: Boolean(product),
  });

  const customizationPayload = customizationQuery.data ?? null;
  const quickSelectOptions = useMemo(
    () => customizationPayload?.groups.quickSelect ?? [],
    [customizationPayload]
  );
  const defaultQuickSelectCode = useMemo(() => {
    if (quickSelectOptions.length === 0) return null;
    const preferred = customizationPayload?.defaults?.quickSelectCode;
    if (preferred && quickSelectOptions.some((o) => o.code === preferred)) {
      return preferred;
    }
    return quickSelectOptions[0]!.code;
  }, [quickSelectOptions, customizationPayload?.defaults?.quickSelectCode]);
  const recommendedQuickSelectCodes =
    customizationPayload?.recommendedUpgrades?.quickSelectCodes;
  const customizationLoading = customizationQuery.isLoading && !customizationPayload;
  const customizationError = customizationQuery.isError
    ? customizationQuery.error instanceof ApiClientError
      ? customizationQuery.error.message
      : 'Unable to load lens options right now. Please try again.'
    : null;

  useEffect(() => {
    if (!product) {
      setSelectedSwatch(null);
      setHasSelectedVariant(false);
      return;
    }
    const matched = initialSwatchId
      ? product.swatches.find((s) => s.id === initialSwatchId)
      : undefined;
    setSelectedSwatch(matched || product.swatches[0]);
    setHasSelectedVariant(Boolean(matched));
    setSelectedLensCode(resolveDefaultQuickSelectCode(initialCustomization));
    setLensSelectionNotice(null);
    setCustomizerActive(false);
    setCustomizerQuantity(1);
    setSortBy('newest');
    setStarFilter(null);
    setVerifiedOnly(false);
    // Reset local PDP controls only when navigating to a different product ID or initial swatch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, initialSwatchId]);

  useEffect(() => {
    if (quickSelectOptions.length === 0 || !defaultQuickSelectCode) return;
    if (!selectedLensCode) {
      setSelectedLensCode(defaultQuickSelectCode);
      setLensSelectionNotice(null);
      return;
    }
    const stillAvailable = quickSelectOptions.some((o) => o.code === selectedLensCode);
    if (!stillAvailable) {
      setSelectedLensCode(defaultQuickSelectCode);
      setLensSelectionNotice(
        'Your previously selected lens package is no longer available and has been updated.'
      );
    }
  }, [quickSelectOptions, selectedLensCode, defaultQuickSelectCode]);

  const handleSelectSwatch = (swatch: FrameSwatch) => {
    setSelectedSwatch(swatch);
    setHasSelectedVariant(true);
  };

  const effectiveViewerId = authHydrated
    ? (currentUser?.id ?? null)
    : initialViewerId;

  const reviewsQuery = useProductReviewsQuery({
    slug: productSlug,
    filters: { sort: sortBy, stars: starFilter, verifiedOnly },
    viewerId: effectiveViewerId,
    initialData: initialReviews,
    initialViewerId,
    enabled: Boolean(product),
  });

  const createReviewMutation = useCreateProductReviewMutation(productSlug);
  const toggleHelpfulMutation = useToggleHelpfulVoteMutation(productSlug);

  const reviewsPayload = reviewsQuery.data ?? initialReviews;

  const liveProductMatch = useMemo(
    () => (product ? catalogProducts.find((p) => p.id === product.id) : undefined),
    [catalogProducts, product]
  );

  const displayProduct = useMemo(() => {
    if (!product) return null;
    const withLiveStock = overlayLiveProductStock(product, liveProductMatch);
    if (!reviewsPayload) return withLiveStock;
    return {
      ...withLiveStock,
      rating: reviewsPayload.productRating,
      reviewCount: reviewsPayload.productReviewCount,
    };
  }, [product, liveProductMatch, reviewsPayload]);

  const liveRelatedProducts = useMemo(() => {
    if (related.length === 0 || catalogProducts.length === 0) return related;
    return related.map((item) => {
      const liveMatch = catalogProducts.find((p) => p.id === item.id);
      return overlayLiveProductStock(item, liveMatch);
    });
  }, [related, catalogProducts]);

  if (!displayProduct) {
    return <ProductNotFound slug={slug} />;
  }

  const activeSwatch =
    (selectedSwatch
      ? displayProduct.swatches.find((sw) => sw.id === selectedSwatch.id)
      : undefined) || displayProduct.swatches[0];
  const isFavorite = favorites.includes(displayProduct.id);
  const category = getPrimaryCategoryForProduct(displayProduct);

  const reviews = reviewsPayload?.reviews ?? [];
  const stats =
    reviewsPayload?.stats ?? computeReviewStats(displayProduct.rating, []);
  const helpfulIds = reviewsPayload?.viewerHelpfulReviewIds ?? [];
  const hasViewerReviewed = reviewsPayload?.hasViewerReviewed ?? false;

  const selectedLens =
    quickSelectOptions.find((opt) => opt.code === selectedLensCode) ??
    quickSelectOptions[0] ??
    null;
  const selectedLensTint = selectedLens
    ? getQuickSelectConfig(selectedLens).tint
    : displayProduct.lensType ?? 'clear';

  const framePrice = resolveSwatchFramePrice(displayProduct.price, activeSwatch);
  const unitPrice = roundCurrency(framePrice + (selectedLens?.priceAdd ?? 0));
  const availableStock = resolveSwatchStock(displayProduct, activeSwatch);
  const remainingStock = getRemainingStockForProduct(
    cartItems,
    displayProduct,
    undefined,
    activeSwatch
  );
  const isOutOfStock = availableStock <= 0;
  const canStartPurchase =
    !isOutOfStock && remainingStock > 0 && !customizationLoading && !customizationError;

  const handleQuickAdd = (qty = 1) => {
    if (!selectedLens || customizationLoading || customizationError) {
      showToast('Lens options are unavailable right now. Please try again.');
      return false;
    }
    const cfg = getQuickSelectConfig(selectedLens);
    const label = cfg.pdpLabel || selectedLens.name;
    return addToCart(
      displayProduct,
      activeSwatch,
      label,
      qty,
      unitPrice,
      undefined,
      selectedLens.code
    );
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
      displayProduct,
      activeSwatch,
      `${customization.usageLabel} · ${customization.lensTypeLabel}`,
      qty,
      customUnitPrice,
      customization
    );
  };

  const handleSubmitReview = async (input: CreateReviewInput) => {
    const result = await createReviewMutation.mutateAsync(input);
    syncProductRating(
      displayProduct.id,
      result.productRating,
      result.productReviewCount
    );
    showToast('Review published! Thank you for sharing.');
  };

  const handleToggleHelpful = async (reviewId: string) => {
    if (!currentUser) {
      setAuthRedirectPath(`/products/${displayProduct.slug}`);
      showToast('Please sign in to vote on reviews.');
      return;
    }
    setPendingHelpfulReviewId(reviewId);
    try {
      await toggleHelpfulMutation.mutateAsync(reviewId);
    } catch (error) {
      const msg =
        error instanceof ApiClientError
          ? error.message
          : 'Unable to update helpful vote right now.';
      showToast(msg);
    } finally {
      setPendingHelpfulReviewId(null);
    }
  };

  const defaultAuthorName = currentUser
    ? `${currentUser.firstName} ${currentUser.lastName.charAt(0).toUpperCase()}.`.trim()
    : '';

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
              {displayProduct.name}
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
          product={displayProduct}
          selectedSwatch={activeSwatch}
          onSelectSwatch={handleSelectSwatch}
          initialQuantity={customizerQuantity}
          remainingStock={remainingStock}
          customization={customizationPayload}
          customizationLoading={customizationLoading}
          customizationError={customizationError}
          onRetryCustomization={() => void customizationQuery.refetch()}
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
                  product={displayProduct}
                  selectedSwatch={activeSwatch}
                  hasSelectedVariant={hasSelectedVariant}
                  selectedLensTint={selectedLensTint}
                  isFavorite={isFavorite}
                  onToggleFavorite={() => toggleFavorite(displayProduct.id)}
                  onSelectSwatch={handleSelectSwatch}
                />
              </div>

              <div className="lg:col-span-5">
                <ProductPurchasePanel
                  product={displayProduct}
                  selectedSwatch={activeSwatch}
                  onSelectSwatch={handleSelectSwatch}
                  lensOptions={quickSelectOptions}
                  selectedLens={selectedLens}
                  onSelectLens={(opt) => {
                    setSelectedLensCode(opt.code);
                    setLensSelectionNotice(null);
                  }}
                  customizationLoading={customizationLoading}
                  customizationError={customizationError}
                  customizationNotice={lensSelectionNotice}
                  onRetryCustomization={() => void customizationQuery.refetch()}
                  isFavorite={isFavorite}
                  onToggleFavorite={() => toggleFavorite(displayProduct.id)}
                  onAddToBag={(qty) => handleQuickAdd(qty)}
                  onStartCustomizer={handleStartCustomizer}
                  totalReviewsCount={stats.totalCount}
                  remainingStock={remainingStock}
                  recommendedCodes={recommendedQuickSelectCodes}
                />
              </div>
            </div>
          </section>

          <ProductSpecsSection product={displayProduct} />

          <ProductReviewsSection
            product={displayProduct}
            reviews={reviews}
            stats={stats}
            helpfulIds={helpfulIds}
            sortBy={sortBy}
            starFilter={starFilter}
            verifiedOnly={verifiedOnly}
            onSortChange={setSortBy}
            onStarFilterChange={setStarFilter}
            onVerifiedOnlyChange={setVerifiedOnly}
            isLoading={reviewsQuery.isLoading && !reviewsPayload}
            isFetching={reviewsQuery.isFetching}
            errorMessage={
              reviewsQuery.isError
                ? reviewsQuery.error instanceof Error
                  ? reviewsQuery.error.message
                  : 'Unable to load customer reviews.'
                : null
            }
            onRetry={() => void reviewsQuery.refetch()}
            isAuthenticated={Boolean(currentUser)}
            defaultAuthorName={defaultAuthorName}
            hasViewerReviewed={hasViewerReviewed}
            isSubmitting={createReviewMutation.isPending}
            pendingHelpfulReviewId={pendingHelpfulReviewId}
            onToggleHelpful={handleToggleHelpful}
            onSubmitReview={handleSubmitReview}
            onPrepareAuthRedirect={() =>
              setAuthRedirectPath(`/products/${displayProduct.slug}`)
            }
          />

          <RelatedProductsSection
            products={liveRelatedProducts}
            favorites={favorites}
            onToggleFavorite={toggleFavorite}
            onOpenQuickView={(p, sw, startTryOn = false) =>
              setQuickViewState({ product: p, swatch: sw, startTryOn })
            }
            onAddToCart={(p, sw) =>
              addToCart(
                p,
                sw,
                'Standard Clear Lenses',
                1,
                resolveSwatchFramePrice(p.price, sw)
              )
            }
            shopAllHref={`/collections/${category.slug}`}
          />

          <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-gray-200 px-4 py-2.5 flex items-center justify-between gap-3 shadow-lg">
            <div className="min-w-0">
              <p className="font-bold text-xs text-gray-950 truncate">
                {displayProduct.name}
              </p>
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
