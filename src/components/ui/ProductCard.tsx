'use client';

import { memo, useState } from 'react';
import Link from 'next/link';
import { Box, Heart, ShoppingBag, Star } from 'lucide-react';
import { EyewearProduct, FrameSwatch } from '@/types/eyewear';
import { EyewearThumbnail } from '@/components/ui/EyewearThumbnail';
import { resolveSwatchFramePrice } from '@/lib/productVariants';
import { resolveSwatchStock } from '@/lib/cartStock';
import { resolveProductViewerModel } from '@/lib/eyewear3d/viewerModel';

interface ProductCardProps {
  product: EyewearProduct;
  isFavorite: boolean;
  onToggleFavorite: (productId: string) => void;
  onOpenQuickView: (product: EyewearProduct, swatch: FrameSwatch, startTryOn?: boolean) => void;
  onAddToCart: (product: EyewearProduct, swatch: FrameSwatch) => void;
  onNavigateToProduct?: (slug: string, swatchId?: string) => void;
  className?: string;
}

export const ProductCard = memo(function ProductCard({
  product,
  isFavorite,
  onToggleFavorite,
  onOpenQuickView,
  onAddToCart,
  onNavigateToProduct,
  className,
}: ProductCardProps) {
  const [explicitSwatchId, setExplicitSwatchId] = useState<string | null>(null);

  const selectedSwatch =
    (explicitSwatchId
      ? product.swatches.find((s) => s.id === explicitSwatchId)
      : undefined) || product.swatches[0];
  const hasUserSelectedSwatch = Boolean(
    explicitSwatchId && product.swatches.some((s) => s.id === explicitSwatchId)
  );
  const swatchPrice = resolveSwatchFramePrice(product.price, selectedSwatch);
  const priceDelta = selectedSwatch?.priceDelta ?? 0;
  const adjustedOriginalPrice =
    typeof product.originalPrice === 'number'
      ? Math.max(0.01, Number((product.originalPrice + priceDelta).toFixed(2)))
      : undefined;
  const isOutOfStock = resolveSwatchStock(product, selectedSwatch) <= 0;
  const canTryOn = Boolean(resolveProductViewerModel(product, selectedSwatch));

  const productHref = hasUserSelectedSwatch && selectedSwatch
    ? `/products/${product.slug}?color=${encodeURIComponent(selectedSwatch.id)}`
    : `/products/${product.slug}`;

  const handleLinkClick = (e: React.MouseEvent) => {
    if (onNavigateToProduct) {
      e.preventDefault();
      onNavigateToProduct(
        product.slug,
        hasUserSelectedSwatch && selectedSwatch ? selectedSwatch.id : undefined
      );
    }
  };

  return (
    <article
      className={`bg-white rounded-2xl border border-gray-200/75 p-4 flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
        className ?? 'w-full'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-2 min-h-[24px]">
          {isOutOfStock ? (
            <span className="text-[10px] font-bold tracking-wider uppercase text-rose-700">
              OUT OF STOCK
            </span>
          ) : product.badge ? (
            <span className="text-[10px] font-bold tracking-wider uppercase text-[#054A50]">
              {product.badge}
            </span>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(product.id);
            }}
            aria-label={isFavorite ? `Remove ${product.name} from favorites` : `Save ${product.name} to favorites`}
            className="p-1.5 rounded-full text-gray-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <Heart
              className={`w-4 h-4 ${
                isFavorite ? 'fill-rose-600 text-rose-600' : ''
              }`}
            />
          </button>
        </div>

        <Link
          href={productHref}
          onClick={handleLinkClick}
          className="w-full py-5 px-4 bg-[#F5F8FA] rounded-xl flex items-center justify-center cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#054A50]"
          aria-label={`View ${product.name} details`}
        >
          <div className="w-full max-w-[215px] h-[108px] flex items-center justify-center transition-transform duration-200 group-hover:scale-105 overflow-hidden">
            <EyewearThumbnail
              product={product}
              swatch={selectedSwatch}
              preferSwatch={hasUserSelectedSwatch}
              lensType={product.lensType || 'clear'}
              variant="front"
              alt={
                hasUserSelectedSwatch && selectedSwatch
                  ? `${product.name} in ${selectedSwatch.name}`
                  : product.name
              }
            />
          </div>
        </Link>

        {canTryOn && (
          <div className="flex justify-center mt-2.5 mb-3">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenQuickView(product, selectedSwatch, true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-gray-200 bg-white text-[11px] font-semibold text-gray-700 hover:border-[#054A50] hover:text-[#054A50] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Box className="w-3.5 h-3.5 text-[#054A50]" />
              <span>3D Try-On</span>
            </button>
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-gray-100">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-gray-500 truncate">
            {product.brandLine}
          </span>
          <span className="inline-flex items-center gap-1 text-gray-700 font-medium tabular-nums shrink-0">
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
            <span>{product.rating.toFixed(1)}</span>
            <span className="text-gray-400">({product.reviewCount})</span>
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-2 mt-1">
          <Link
            href={productHref}
            onClick={handleLinkClick}
            className="font-semibold text-sm text-gray-950 hover:text-[#054A50] hover:underline text-left truncate cursor-pointer"
          >
            {product.name}
          </Link>
          <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
            <span className="font-bold text-sm text-gray-950">
              ${swatchPrice.toFixed(2)}
            </span>
            {adjustedOriginalPrice !== undefined && adjustedOriginalPrice > swatchPrice && (
              <span className="text-xs text-gray-400 line-through">
                ${adjustedOriginalPrice.toFixed(2)}
              </span>
            )}
          </div>
        </div>

        <p className="text-[11px] text-gray-500 mt-0.5 truncate">
          {product.deliveryNote}
        </p>

        <div className="flex items-center justify-between gap-2 mt-3.5">
          <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Frame color">
            {product.swatches.map((sw) => {
              const active = sw.id === selectedSwatch?.id;
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExplicitSwatchId(sw.id);
                  }}
                  title={sw.name}
                  aria-label={`Select color ${sw.name}`}
                  aria-checked={active}
                  role="radio"
                  className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                    active
                      ? 'ring-2 ring-offset-1 ring-gray-900 scale-105 border-white'
                      : 'border-gray-300 hover:scale-105'
                  }`}
                  style={{
                    background: sw.secondaryHex
                      ? `linear-gradient(135deg, ${sw.hex} 50%, ${sw.secondaryHex} 50%)`
                      : sw.hex,
                  }}
                />
              );
            })}
          </div>

          <button
            type="button"
            disabled={isOutOfStock}
            onClick={(e) => {
              e.stopPropagation();
              if (!isOutOfStock) {
                onAddToCart(product, selectedSwatch);
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-gray-100 hover:bg-[#054A50] hover:text-white text-gray-900 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:bg-gray-100 disabled:text-gray-400 disabled:hover:bg-gray-100 disabled:hover:text-gray-400 disabled:cursor-not-allowed"
          >
            <ShoppingBag className="w-3 h-3" />
            <span>{isOutOfStock ? 'Out of stock' : 'Add'}</span>
          </button>
        </div>
      </div>
    </article>
  );
});
