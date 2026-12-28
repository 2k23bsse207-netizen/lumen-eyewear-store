'use client';

import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CreditCard,
  Heart,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Star,
  Truck,
} from 'lucide-react';
import { EyewearProduct, FrameSwatch } from '@/types/eyewear';
import {
  isValidPurchaseQuantity,
  resolveSwatchStock,
} from '@/lib/cartStock';
import {
  resolveSwatchFramePrice,
  resolveVariantSku,
} from '@/lib/productVariants';
import {
  formatOptionAddPrice,
  getQuickSelectConfig,
  roundCurrency,
  type ProductCustomizationOption,
} from '@/lib/productCustomizationShared';

interface ProductPurchasePanelProps {
  product: EyewearProduct;
  selectedSwatch: FrameSwatch;
  onSelectSwatch: (swatch: FrameSwatch) => void;
  lensOptions: ProductCustomizationOption[];
  selectedLens: ProductCustomizationOption | null;
  onSelectLens: (lens: ProductCustomizationOption) => void;
  customizationLoading?: boolean;
  customizationError?: string | null;
  customizationNotice?: string | null;
  onRetryCustomization?: () => void;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onAddToBag: (quantity: number) => boolean | void;
  onStartCustomizer: (quantity: number) => void;
  totalReviewsCount: number;
  remainingStock?: number;
  recommendedCodes?: string[];
}

export function ProductPurchasePanel({
  product,
  selectedSwatch,
  onSelectSwatch,
  lensOptions,
  selectedLens,
  onSelectLens,
  customizationLoading = false,
  customizationError = null,
  customizationNotice = null,
  onRetryCustomization,
  isFavorite,
  onToggleFavorite,
  onAddToBag,
  onStartCustomizer,
  totalReviewsCount,
  remainingStock,
  recommendedCodes = [],
}: ProductPurchasePanelProps) {
  const recommendedCodeSet = new Set(recommendedCodes);
  const [quantity, setQuantity] = useState(1);
  const [addedJustNow, setAddedJustNow] = useState(false);

  // Stock of the selected frame colour (falls back to the pooled total).
  const availableStock = resolveSwatchStock(product, selectedSwatch);
  const effectiveStock =
    typeof remainingStock === 'number'
      ? Math.max(0, Math.min(availableStock, Math.floor(remainingStock)))
      : availableStock;
  const maxSelectableQty = Math.min(10, effectiveStock);
  const isOutOfStock = availableStock <= 0;
  const hasValidQuantity = isValidPurchaseQuantity(quantity, effectiveStock);
  const optionsReady = !customizationLoading && !customizationError && lensOptions.length > 0 && Boolean(selectedLens);
  const canQuickAdd = hasValidQuantity && optionsReady;
  const canCustomize = hasValidQuantity && !customizationLoading && !customizationError;

  const variantSku = resolveVariantSku(product.sku, selectedSwatch);
  const framePrice = resolveSwatchFramePrice(product.price, selectedSwatch);
  const priceDelta = selectedSwatch.priceDelta ?? 0;
  const adjustedOriginalPrice =
    typeof product.originalPrice === 'number'
      ? roundCurrency(Math.max(0.01, product.originalPrice + priceDelta))
      : undefined;
  const selectedPriceAdd = selectedLens ? selectedLens.priceAdd : 0;
  const selectedLabel = selectedLens
    ? getQuickSelectConfig(selectedLens).pdpLabel || selectedLens.name
    : '';
  const unitPrice = roundCurrency(framePrice + selectedPriceAdd);
  const totalLinePrice = roundCurrency(unitPrice * quantity);

  const handleAdd = () => {
    if (!canQuickAdd) return;
    const added = onAddToBag(quantity);
    if (added === false) return;
    setAddedJustNow(true);
    setTimeout(() => setAddedJustNow(false), 1600);
  };

  return (
    <div className="lg:sticky lg:top-28 space-y-5">
      <div>
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <span className="font-semibold uppercase tracking-wider text-[#054A50]">
            {product.brandLine}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">SKU #{variantSku}</span>
          {product.specifications?.sizeLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>{product.specifications.sizeLabel} Fit</span>
            </>
          )}
        </div>

        <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight text-gray-950 mt-1.5 text-balance">
          {product.name}
        </h1>

        <div className="flex flex-wrap items-center gap-3 mt-2.5">
          <a
            href="#customer-reviews"
            onClick={(e) => {
              e.preventDefault();
              document
                .getElementById('customer-reviews')
                ?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="flex items-center gap-1 text-sm font-semibold text-gray-900 tabular-nums hover:text-[#054A50] transition-colors"
          >
            <div className="flex items-center">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={`w-4 h-4 ${
                    n <= Math.round(product.rating)
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-gray-300'
                  }`}
                />
              ))}
            </div>
            <span className="ml-1">{product.rating.toFixed(1)}</span>
            <span className="text-gray-500 font-normal underline underline-offset-2">
              ({totalReviewsCount} featured · {product.reviewCount} total reviews)
            </span>
          </a>
        </div>
      </div>

      <div className="pb-4 border-b border-gray-200">
        <div className="flex items-baseline gap-2.5 tabular-nums flex-wrap">
          <span className="font-display font-extrabold text-3xl text-gray-950">
            ${unitPrice.toFixed(2)}
          </span>
          {adjustedOriginalPrice !== undefined && adjustedOriginalPrice + selectedPriceAdd > unitPrice && (
            <span className="text-base text-gray-400 line-through">
              ${(adjustedOriginalPrice + selectedPriceAdd).toFixed(2)}
            </span>
          )}
          <span className="text-xs font-semibold text-[#054A50] bg-[#E3F2F6] px-2.5 py-0.5 rounded">
            Free Shipping $65+
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-gray-600">
          {typeof product.specifications?.lensWidthMm === 'number' &&
            typeof product.specifications?.bridgeWidthMm === 'number' &&
            typeof product.specifications?.templeLengthMm === 'number' && (
              <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-800 font-semibold tabular-nums">
                Size: {product.specifications.lensWidthMm} □{' '}
                {product.specifications.bridgeWidthMm} &ndash;{' '}
                {product.specifications.templeLengthMm}
                {product.specifications.sizeLabel
                  ? ` (${product.specifications.sizeLabel})`
                  : ''}
              </span>
            )}
          <span>·</span>
          <span>FSA / HSA eligible</span>
          {typeof product.stock === 'number' && (
            <>
              <span>·</span>
              <span
                className={`font-semibold ${
                  effectiveStock <= 0
                    ? 'text-rose-700'
                    : effectiveStock <= 10
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {effectiveStock <= 0
                  ? 'Out of stock'
                  : effectiveStock <= 10
                  ? `Only ${effectiveStock} left in stock`
                  : 'In stock'}
              </span>
            </>
          )}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between text-xs mb-2.5">
          <span className="font-bold uppercase tracking-wider text-gray-900">
            Frame Color
          </span>
          <span className="font-medium text-gray-600">{selectedSwatch.name}</span>
        </div>

        <div
          className="flex flex-wrap items-center gap-2.5"
          role="radiogroup"
          aria-label="Select frame color"
        >
          {product.swatches.map((sw) => {
            const active = sw.id === selectedSwatch.id;
            const swOutOfStock = resolveSwatchStock(product, sw) <= 0;
            return (
              <button
                key={sw.id}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={swOutOfStock ? `${sw.name} (Out of stock)` : sw.name}
                onClick={() => onSelectSwatch(sw)}
                className={`group flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium transition-all cursor-pointer ${
                  active
                    ? swOutOfStock
                      ? 'border-rose-400 bg-rose-50/70 text-rose-800 font-semibold'
                      : 'border-[#054A50] bg-[#E3F2F6]/60 text-[#054A50] font-semibold'
                    : swOutOfStock
                    ? 'border-gray-200 bg-gray-50 text-gray-500 hover:border-gray-300'
                    : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full border border-black/10 shrink-0 ${
                    swOutOfStock ? 'opacity-50' : ''
                  }`}
                  style={{
                    background: sw.secondaryHex
                      ? `linear-gradient(135deg, ${sw.hex} 50%, ${sw.secondaryHex} 50%)`
                      : sw.hex,
                  }}
                />
                <span className={swOutOfStock ? 'line-through decoration-gray-400' : ''}>
                  {sw.name}
                </span>
                {swOutOfStock && (
                  <span className="text-[10px] font-semibold text-rose-700">
                    Out
                  </span>
                )}
                {typeof sw.priceDelta === 'number' && sw.priceDelta !== 0 && (
                  <span className="text-[10px] font-semibold opacity-80 tabular-nums">
                    {sw.priceDelta > 0
                      ? `+$${sw.priceDelta.toFixed(2)}`
                      : `-$${Math.abs(sw.priceDelta).toFixed(2)}`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold uppercase tracking-wider text-gray-900">
            Quick Lens Preview
          </span>
          <button
            type="button"
            disabled={!canCustomize}
            onClick={() => canCustomize && onStartCustomizer(quantity)}
            className="text-xs font-semibold text-[#054A50] hover:underline cursor-pointer disabled:text-gray-400 disabled:no-underline disabled:cursor-not-allowed"
          >
            Full RX &amp; Coating Builder &rarr;
          </button>
        </div>
        {customizationNotice && (
          <div
            role="status"
            className="mb-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900"
          >
            {customizationNotice}
          </div>
        )}
        {customizationLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" aria-busy="true" aria-label="Loading lens options">
            {[0, 1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="h-[68px] rounded-xl border border-gray-200 bg-gray-100/80 animate-pulse"
              />
            ))}
          </div>
        ) : customizationError ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 flex items-start justify-between gap-3 text-xs text-rose-800"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{customizationError}</span>
            </div>
            {onRetryCustomization && (
              <button
                type="button"
                onClick={onRetryCustomization}
                className="inline-flex items-center gap-1 font-bold text-rose-900 hover:underline shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            )}
          </div>
        ) : lensOptions.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
            No quick-select lens packages are currently available for this frame. You can still configure custom lenses in the full builder.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {lensOptions.map((opt) => {
              const cfg = getQuickSelectConfig(opt);
              const label = cfg.pdpLabel || opt.name;
              const subtitle = cfg.subtitle || opt.description;
              const active = selectedLens?.code === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onSelectLens(opt)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-[#054A50] bg-[#E3F2F6]/50 ring-1 ring-[#054A50]'
                      : 'border-gray-200 bg-white hover:border-gray-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-950 truncate">{label}</span>
                    <span className="text-xs font-semibold text-[#054A50] tabular-nums shrink-0">
                      {formatOptionAddPrice(opt.priceAdd)}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">
                    {subtitle}
                  </p>
                  {(opt.badge || recommendedCodeSet.has(opt.code)) && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      {recommendedCodeSet.has(opt.code) && (
                        <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                          Recommended
                        </span>
                      )}
                      {opt.badge && (
                        <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#054A50] bg-[#E3F2F6] px-1.5 py-0.5 rounded">
                          {opt.badge}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="pt-1 space-y-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={!canCustomize}
            onClick={() => canCustomize && onStartCustomizer(quantity)}
            className="flex-1 h-12 rounded-full bg-[#054A50] text-white text-sm font-bold hover:bg-[#03373C] active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer px-6 shadow-sm disabled:bg-gray-200 disabled:text-gray-500 disabled:hover:bg-gray-200 disabled:active:scale-100 disabled:cursor-not-allowed"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>
              {isOutOfStock
                ? 'Out of Stock'
                : effectiveStock <= 0
                ? 'Max Stock in Bag'
                : customizationLoading
                ? 'Loading Lens Options...'
                : customizationError
                ? 'Lens Builder Unavailable'
                : 'Select Lenses & Prescription'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
            className={`w-12 h-12 rounded-full border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              isFavorite
                ? 'border-rose-200 bg-rose-50 text-rose-600'
                : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'
            }`}
          >
            <Heart className={`w-5 h-5 ${isFavorite ? 'fill-rose-600' : ''}`} />
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className="inline-flex items-center border border-gray-300 rounded-full h-11 px-2 bg-white shrink-0"
            aria-label="Quantity selector"
          >
            <button
              type="button"
              disabled={isOutOfStock || quantity <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="w-7 h-7 rounded-full flex items-center justify-center text-gray-700 hover:bg-gray-100 cursor-pointer disabled:text-gray-300 disabled:hover:bg-transparent disabled:cursor-not-allowed"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-7 text-center text-xs font-bold tabular-nums">
              {quantity}
            </span>
            <button
              type="button"
              disabled={isOutOfStock || quantity >= maxSelectableQty}
              onClick={() =>
                setQuantity((q) => Math.min(Math.max(1, maxSelectableQty), q + 1))
              }
              aria-label="Increase quantity"
              className="w-7 h-7 rounded-full flex items-center justify-center text-gray-700 hover:bg-gray-100 cursor-pointer disabled:text-gray-300 disabled:hover:bg-transparent disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            disabled={!canQuickAdd}
            onClick={handleAdd}
            className={`flex-1 h-11 rounded-full border text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap px-4 disabled:border-gray-200 disabled:bg-gray-100 disabled:text-gray-400 disabled:hover:bg-gray-100 disabled:cursor-not-allowed ${
              addedJustNow
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-gray-900 bg-white text-gray-950 hover:bg-gray-50'
            }`}
          >
            {isOutOfStock ? (
              <span>Out of Stock</span>
            ) : !hasValidQuantity ? (
              <span>
                {effectiveStock <= 0
                  ? 'Max Stock in Bag'
                  : `Only ${effectiveStock} Available`}
              </span>
            ) : !optionsReady ? (
              <span>
                {customizationLoading
                  ? 'Loading Lens Pricing...'
                  : 'Quick Add Unavailable'}
              </span>
            ) : addedJustNow ? (
              <>
                <Check className="w-4 h-4" />
                <span>Added to Bag!</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  Quick Add ({selectedLabel.split(' ')[0]}) &mdash; $
                  {totalLinePrice.toFixed(2)}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="rounded-xl bg-[#F6F9FA] border border-gray-200/80 p-4 space-y-2.5 text-xs text-gray-700">
        <div className="pb-2.5 border-b border-gray-200/80 space-y-1">
          <p className="font-display font-bold text-[11px] uppercase tracking-wider text-[#054A50]">
            Every Frame Price Includes:
          </p>
          <div className="grid grid-cols-2 gap-1 text-[11px] text-gray-700">
            <span className="flex items-center gap-1">
              <Check className="w-3 h-3 text-[#054A50]" /> High-quality frame
            </span>
            <span className="flex items-center gap-1">
              <Check className="w-3 h-3 text-[#054A50]" /> Basic prescription lenses
            </span>
            <span className="flex items-center gap-1">
              <Check className="w-3 h-3 text-[#054A50]" /> Anti-scratch coating
            </span>
            <span className="flex items-center gap-1">
              <Check className="w-3 h-3 text-[#054A50]" /> 100% UV protection
            </span>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <Truck className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-gray-900">{product.deliveryNote}</p>
            <p className="text-gray-600">
              Free standard shipping on orders $65+. Express Delivery upgrades are available at checkout.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <CreditCard className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
          <p>
            <strong className="text-gray-900">FSA / HSA Accepted</strong> · Or pay in 4 interest-free installments.
          </p>
        </div>
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
          <p>
            <strong className="text-gray-900">100% Fit &amp; Vision Guarantee</strong> · 30-day hassle-free returns &amp; exchanges.
          </p>
        </div>
      </div>
    </div>
  );
}
