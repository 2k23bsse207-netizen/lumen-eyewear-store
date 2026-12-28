'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Heart, ShoppingBag, Star, Trash2 } from 'lucide-react';
import {
  useStoreActions,
  useStoreCart,
  useStoreCatalog,
  useStoreFavorites,
} from '@/context/StoreContext';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import {
  getRemainingStockForProduct,
  resolveSwatchStock,
} from '@/lib/cartStock';
import type { FrameSwatch } from '@/types/eyewear';

export function AccountWishlistClient() {
  const { activeCatalogProducts, hasHydrated, catalogStatus } = useStoreCatalog();
  const { cartItems } = useStoreCart();
  const { favorites } = useStoreFavorites();
  const { toggleFavorite, addToCart } = useStoreActions();
  const savedProducts = activeCatalogProducts.filter((p) => favorites.includes(p.id));
  const [selectedSwatches, setSelectedSwatches] = useState<Record<string, FrameSwatch>>({});
  const isInitialLoading =
    !hasHydrated || (favorites.length > 0 && catalogStatus === 'loading');

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="font-display font-extrabold text-xl text-gray-950">
          Saved Wishlist ({isInitialLoading ? favorites.length : savedProducts.length})
        </h2>
        <p className="text-xs sm:text-sm text-gray-600 mt-1">
          Your favorite frames across the storefront — ready to customize or add straight to your bag.
        </p>
      </div>

      {isInitialLoading ? (
        <div
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5"
          aria-busy="true"
          aria-label="Loading saved wishlist"
        >
          {[0, 1, 2].map((slot) => (
            <div
              key={slot}
              className="rounded-2xl border border-gray-200 bg-white p-5 h-80 animate-pulse"
            >
              <div className="h-3 w-20 rounded bg-gray-200 mb-3" />
              <div className="h-36 w-full rounded-xl bg-gray-100" />
              <div className="h-4 w-2/3 rounded bg-gray-200 mt-4" />
              <div className="h-3 w-1/2 rounded bg-gray-100 mt-2" />
            </div>
          ))}
        </div>
      ) : savedProducts.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
            <Heart className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-display font-extrabold text-lg text-gray-950">
              Your wishlist is empty
            </h3>
            <p className="text-xs sm:text-sm text-gray-600 mt-1 max-w-md mx-auto">
              Tap the heart icon on any frame card or product page to save your favorites here.
            </p>
          </div>
          <Link
            href="/"
            className="inline-block px-6 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors"
          >
            Explore Eyewear
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {savedProducts.map((product) => {
            const savedSwatch = selectedSwatches[product.id];
            const activeSwatch =
              (savedSwatch
                ? product.swatches.find((sw) => sw.id === savedSwatch.id)
                : undefined) || product.swatches[0];
            const productHref = `/products/${encodeURIComponent(product.slug)}?color=${encodeURIComponent(activeSwatch.id)}`;
            const availableStock = resolveSwatchStock(product, activeSwatch);
            const remainingStock = getRemainingStockForProduct(
              cartItems,
              product,
              undefined,
              activeSwatch
            );
            const isOutOfStock = availableStock <= 0;
            const canAdd = !isOutOfStock && remainingStock > 0;

            return (
              <article
                key={product.id}
                className="rounded-2xl border border-gray-200 bg-white p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-gray-500 uppercase tracking-wider text-[11px]">
                      {product.brandLine}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(product.id)}
                      aria-label={`Remove ${product.name} from wishlist`}
                      className="inline-flex items-center gap-1 text-gray-400 hover:text-rose-600 text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>

                  <Link
                    href={productHref}
                    className="w-full h-36 rounded-xl bg-[#F5F9FA] p-4 flex items-center justify-center hover:bg-[#EBF4F7] transition-colors"
                  >
                    <EyewearFrameSVG
                      shape={product.shape}
                      swatch={activeSwatch}
                      lensType={product.lensType || 'clear'}
                      variant="front"
                    />
                  </Link>

                  <div className="mt-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={productHref}
                        className="font-display font-bold text-base text-gray-950 hover:text-[#054A50] text-left"
                      >
                        {product.name}
                      </Link>
                      <span className="font-bold text-sm text-gray-950 tabular-nums shrink-0">
                        ${product.price.toFixed(2)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-gray-600 flex-wrap">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <span className="font-semibold text-gray-900">{product.rating}</span>
                      <span>({product.reviewCount})</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeSwatch.name}</span>
                      {isOutOfStock && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-rose-700">Out of stock</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {product.swatches.map((sw) => {
                        const isSelected = sw.id === activeSwatch.id;
                        return (
                          <button
                            key={sw.id}
                            type="button"
                            onClick={() =>
                              setSelectedSwatches((prev) => ({
                                ...prev,
                                [product.id]: sw,
                              }))
                            }
                            aria-label={`Select ${sw.name}`}
                            title={sw.name}
                            className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                              isSelected
                                ? 'ring-2 ring-offset-2 ring-[#054A50] scale-110 border-white'
                                : 'border-gray-300'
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
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    disabled={!canAdd}
                    onClick={() => {
                      if (canAdd) addToCart(product, activeSwatch);
                    }}
                    className="flex-1 py-2.5 px-3 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:bg-gray-200 disabled:text-gray-500 disabled:hover:bg-gray-200 disabled:cursor-not-allowed"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>
                      {isOutOfStock ? 'Out of Stock' : !canAdd ? 'Max in Bag' : 'Add to Bag'}
                    </span>
                  </button>
                  {isOutOfStock || !canAdd ? (
                    <button
                      type="button"
                      disabled
                      className="py-2.5 px-3.5 rounded-full border border-gray-200 bg-gray-100 text-xs font-semibold text-gray-400 cursor-not-allowed"
                    >
                      Customize
                    </button>
                  ) : (
                    <Link
                      href={productHref}
                      className="py-2.5 px-3.5 rounded-full border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors"
                    >
                      Customize
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
