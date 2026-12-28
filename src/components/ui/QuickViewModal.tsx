'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Box, Check, RefreshCw, RotateCcw, ShoppingBag, Star, X } from 'lucide-react';
import { CartItem, EyewearProduct, FrameSwatch } from '@/types/eyewear';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import { EyewearThumbnail } from '@/components/ui/EyewearThumbnail';
import {
  resolveSwatchFramePrice,
  resolveVariantSku,
} from '@/lib/productVariants';
import { ApiClientError } from '@/lib/api/client';
import { useProductCustomizationQuery } from '@/hooks/useProductCustomization';
import {
  formatQuickViewOptionLabel,
  getQuickSelectConfig,
  roundCurrency,
} from '@/lib/productCustomizationShared';
import {
  getRemainingStockForProduct,
  resolveSwatchStock,
} from '@/lib/cartStock';

interface QuickViewModalProps {
  product: EyewearProduct | null;
  initialSwatch: FrameSwatch | null;
  initialTryOn?: boolean;
  cartItems?: CartItem[];
  onClose: () => void;
  onAddToCart: (
    product: EyewearProduct,
    swatch: FrameSwatch,
    lensOption: string,
    unitPrice: number,
    quickViewOptionId?: string
  ) => boolean | void;
}

export function QuickViewModal({
  product,
  initialSwatch,
  initialTryOn = false,
  cartItems = [],
  onClose,
  onAddToCart,
}: QuickViewModalProps) {
  const [selectedSwatch, setSelectedSwatch] = useState<FrameSwatch | null>(initialSwatch);
  const [tryOnMode, setTryOnMode] = useState(initialTryOn);
  const [angleView, setAngleView] = useState<'front' | 'angled'>('front');
  const [selectedLensCode, setSelectedLensCode] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const customizationQuery = useProductCustomizationQuery(product?.slug, {
    enabled: Boolean(product),
  });

  const quickViewOptions = useMemo(() => {
    const all = customizationQuery.data?.groups.quickSelect ?? [];
    return all.filter((opt) => getQuickSelectConfig(opt).showInQuickView);
  }, [customizationQuery.data]);

  const defaultQuickViewCode = useMemo(() => {
    if (quickViewOptions.length === 0) return null;
    const preferred = customizationQuery.data?.defaults?.quickSelectCode;
    if (preferred && quickViewOptions.some((o) => o.code === preferred)) {
      return preferred;
    }
    return quickViewOptions[0]!.code;
  }, [quickViewOptions, customizationQuery.data?.defaults?.quickSelectCode]);

  const recommendedQuickSelectCodes = useMemo(
    () => new Set(customizationQuery.data?.recommendedUpgrades?.quickSelectCodes ?? []),
    [customizationQuery.data?.recommendedUpgrades?.quickSelectCodes]
  );

  useEffect(() => {
    setSelectedSwatch(initialSwatch);
    setSelectedLensCode(null);
  }, [product?.id, initialSwatch]);

  useEffect(() => {
    if (quickViewOptions.length === 0 || !defaultQuickViewCode) return;
    if (!selectedLensCode || !quickViewOptions.some((o) => o.code === selectedLensCode)) {
      setSelectedLensCode(defaultQuickViewCode);
    }
  }, [quickViewOptions, selectedLensCode, defaultQuickViewCode]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const isLoadingOptions = customizationQuery.isLoading && !customizationQuery.data;
  const optionsError = customizationQuery.isError
    ? customizationQuery.error instanceof ApiClientError
      ? customizationQuery.error.message
      : 'Unable to load lens options right now.'
    : null;

  const activeSwatch =
    (selectedSwatch
      ? product.swatches.find((sw) => sw.id === selectedSwatch.id)
      : undefined) || product.swatches[0];
  const activeLens =
    quickViewOptions.find((opt) => opt.code === selectedLensCode) ??
    quickViewOptions[0] ??
    null;
  const activeLensTint = activeLens
    ? getQuickSelectConfig(activeLens).tint
    : product.lensType ?? 'clear';
  const framePrice = resolveSwatchFramePrice(product.price, activeSwatch);
  const variantSku = resolveVariantSku(product.sku, activeSwatch);
  const totalPrice = roundCurrency(framePrice + (activeLens?.priceAdd ?? 0));
  const availableStock = resolveSwatchStock(product, activeSwatch);
  const remainingStock = getRemainingStockForProduct(
    cartItems,
    product,
    undefined,
    activeSwatch
  );
  const isOutOfStock = availableStock <= 0;
  const hasStock = !isOutOfStock && remainingStock > 0;
  const canAddToCart = hasStock && !isLoadingOptions && !optionsError && Boolean(activeLens);

  const handleAdd = () => {
    if (!canAddToCart || !activeLens) return;
    const label = formatQuickViewOptionLabel(activeLens);
    const added = onAddToCart(
      product,
      activeSwatch,
      label,
      totalPrice,
      activeLens.code
    );
    if (added === false) return;
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1400);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        className="relative z-10 w-full max-w-3xl bg-white rounded-2xl shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-2"
      >
        <div className="bg-[#E3F2F6] p-6 sm:p-8 flex flex-col justify-between relative">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#054A50]">
              SKU #{variantSku}
            </span>
            <div className="inline-flex rounded-full bg-white p-0.5 border border-gray-200 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setTryOnMode(false)}
                className={`px-3 py-1 rounded-full transition-colors cursor-pointer ${
                  !tryOnMode ? 'bg-[#054A50] text-white' : 'text-gray-600'
                }`}
              >
                Studio View
              </button>
              <button
                type="button"
                onClick={() => setTryOnMode(true)}
                className={`px-3 py-1 rounded-full transition-colors flex items-center gap-1 cursor-pointer ${
                  tryOnMode ? 'bg-[#054A50] text-white' : 'text-gray-600'
                }`}
              >
                <Box className="w-3 h-3" />
                3D Try-On
              </button>
            </div>
          </div>

          <div className="my-8 flex items-center justify-center min-h-[190px]">
            {tryOnMode ? (
              <div className="relative w-52 h-52 rounded-full bg-white shadow-inner flex items-center justify-center overflow-hidden border-4 border-white">
                <svg viewBox="0 0 180 180" className="w-full h-full">
                  <rect width="180" height="180" fill="#F1F5F9" />
                  <path d="M 40,180 C 44,142 66,132 90,132 C 114,132 136,142 140,180 Z" fill="#054A50" />
                  <rect x="78" y="114" width="24" height="24" rx="8" fill="#E8B99B" />
                  <path d="M 55,82 C 55,50 70,38 90,38 C 110,38 125,50 125,82 C 125,112 108,126 90,126 C 72,126 55,112 55,82 Z" fill="#E8B99B" />
                  <path d="M 52,72 C 52,40 70,28 90,28 C 110,28 128,40 128,72 C 122,55 108,48 90,52 C 72,48 58,55 52,72 Z" fill="#2D221E" />
                  <circle cx="72" cy="80" r="2.5" fill="#1F2937" />
                  <circle cx="108" cy="80" r="2.5" fill="#1F2937" />
                  <path d="M 78,104 Q 90,112 102,104" stroke="#9F5347" strokeWidth="2.5" fill="none" strokeLinecap="round" />
                </svg>
                <div className="absolute inset-x-0 top-[42%] -translate-y-1/2 px-7 pointer-events-none">
                  <EyewearFrameSVG
                    shape={product.shape}
                    swatch={activeSwatch}
                    lensType={activeLensTint}
                    variant="front"
                  />
                </div>
              </div>
            ) : (
              <div className="w-full max-w-[260px] h-[180px] flex items-center justify-center">
                <EyewearThumbnail
                  product={product}
                  swatch={activeSwatch}
                  lensType={activeLensTint}
                  variant={angleView}
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-gray-700">
            <span>Shape: <strong className="uppercase">{product.shape}</strong></span>
            {!tryOnMode && (
              <button
                type="button"
                onClick={() => setAngleView(angleView === 'front' ? 'angled' : 'front')}
                className="inline-flex items-center gap-1 font-semibold text-[#054A50] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{angleView === 'front' ? '3/4 Studio Angle' : 'Front View'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="p-6 sm:p-8 flex flex-col justify-between relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="absolute right-4 top-4 p-1.5 rounded-full text-gray-400 hover:text-gray-800 hover:bg-gray-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              {product.brandLine}
            </p>
            <h2 className="font-display font-extrabold text-2xl text-gray-950 mt-0.5">
              {product.name}
            </h2>

            <div className="flex items-center gap-3 mt-2 flex-wrap">
              <span className="font-bold text-xl text-gray-950 tabular-nums">
                ${totalPrice.toFixed(2)}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 tabular-nums">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {product.rating.toFixed(1)} ({product.reviewCount} reviews)
              </span>
              <span
                className={`text-xs font-semibold ${
                  isOutOfStock
                    ? 'text-rose-700'
                    : availableStock <= 10
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {isOutOfStock
                  ? 'Out of stock'
                  : availableStock <= 10
                  ? `Only ${availableStock} left`
                  : 'In stock'}
              </span>
            </div>

            <div className="mt-5">
              <p className="text-xs font-semibold text-gray-800 mb-2">
                Frame Color: <span className="font-normal text-gray-600">{activeSwatch.name}</span>
              </p>
              <div className="flex items-center gap-2">
                {product.swatches.map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={() => setSelectedSwatch(sw)}
                    aria-label={sw.name}
                    className={`w-7 h-7 rounded-full border transition-transform cursor-pointer ${
                      activeSwatch.id === sw.id
                        ? 'ring-2 ring-offset-2 ring-gray-950 scale-105 border-white'
                        : 'border-gray-300'
                    }`}
                    style={{
                      background: sw.secondaryHex
                        ? `linear-gradient(135deg, ${sw.hex} 50%, ${sw.secondaryHex} 50%)`
                        : sw.hex,
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="mt-5">
              <p className="text-xs font-semibold text-gray-800 mb-2">Select Lens Type</p>
              {isLoadingOptions ? (
                <div className="space-y-2" aria-busy="true" aria-label="Loading lens options">
                  {[0, 1, 2].map((slot) => (
                    <div
                      key={slot}
                      className="h-10 rounded-lg border border-gray-200 bg-gray-100/80 animate-pulse"
                    />
                  ))}
                </div>
              ) : optionsError ? (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 flex items-start justify-between gap-2 text-xs text-rose-800"
                >
                  <div className="flex items-start gap-1.5">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{optionsError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void customizationQuery.refetch()}
                    className="inline-flex items-center gap-1 font-bold text-rose-900 hover:underline shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                </div>
              ) : quickViewOptions.length === 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                  No quick-select lens options are currently available for this frame.
                </div>
              ) : (
                <div className="space-y-2">
                  {quickViewOptions.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setSelectedLensCode(opt.code)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        activeLens?.code === opt.code
                          ? 'border-[#054A50] bg-[#E3F2F6]/60 text-[#054A50] font-semibold'
                          : 'border-gray-200 text-gray-700 hover:border-gray-300'
                      }`}
                    >
                      <span className="truncate">{formatQuickViewOptionLabel(opt)}</span>
                      <span className="flex items-center gap-1 shrink-0">
                        {recommendedQuickSelectCodes.has(opt.code) && (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                            Recommended
                          </span>
                        )}
                        {opt.badge && (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#054A50] bg-[#E3F2F6] px-1.5 py-0.5 rounded">
                            {opt.badge}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={!canAddToCart}
            onClick={handleAdd}
            className="mt-6 w-full py-3 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-[#054A50] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:bg-gray-300 disabled:text-gray-500 disabled:hover:bg-gray-300 disabled:cursor-not-allowed"
          >
            {isOutOfStock ? (
              <span>Out of Stock</span>
            ) : !hasStock ? (
              <span>Max Stock in Bag</span>
            ) : isLoadingOptions ? (
              <span>Loading Lens Options...</span>
            ) : optionsError || !activeLens ? (
              <span>Lens Options Unavailable</span>
            ) : addedFeedback ? (
              <>
                <Check className="w-4 h-4" />
                <span>Added to Cart</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4" />
                <span>Add to Cart — ${totalPrice.toFixed(2)}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
