'use client';

import { memo, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import {
  type AppliedPromoRule,
  calculateCheckoutTotals,
  formatPromoDiscountTag,
  getItemPreviewTint,
} from '@/lib/checkout';
import {
  ApiClientError,
  apiPreviewOrder,
  apiValidatePromo,
} from '@/lib/api/client';
import {
  type OrderPreviewResult,
  serializeCartItemsForPreview,
} from '@/lib/promoShared';
import { CartItem, EyewearProduct } from '@/types/eyewear';
import { EyewearThumbnail } from '@/components/ui/EyewearThumbnail';
import { resolveSwatchFramePrice } from '@/lib/productVariants';
import { findMatchingServerPreviewLine } from '@/lib/promoShared';
import {
  getCartScopeQuantity,
  resolveSwatchStock,
} from '@/lib/cartStock';
import { formatStructuredPrescriptionLines } from '@/lib/lensConfig';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  catalogProducts?: EyewearProduct[];
  promoCode: string | null;
  appliedPromo?: AppliedPromoRule | null;
  onApplyPromoCode: (code: string | null, rule?: AppliedPromoRule | null) => void;
  onClose: () => void;
  onUpdateQty: (productId: string, swatchId: string, lensOption: string, delta: number) => void;
  onRemoveItem: (productId: string, swatchId: string, lensOption: string) => void;
  onCheckout: () => void;
}

export const CartDrawer = memo(function CartDrawer({
  open,
  items,
  catalogProducts,
  promoCode,
  appliedPromo = null,
  onApplyPromoCode,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onCheckout,
}: CartDrawerProps) {
  const [promoInput, setPromoInput] = useState('');
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const [serverPreview, setServerPreview] = useState<OrderPreviewResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [promoFeedback, setPromoFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const previewItems = useMemo(() => serializeCartItemsForPreview(items), [items]);
  const previewKey = useMemo(
    () => JSON.stringify({ items: previewItems, promoCode }),
    [previewItems, promoCode]
  );

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || previewItems.length === 0) {
      setServerPreview(null);
      setPreviewError(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await apiPreviewOrder({
          items: previewItems,
          promoCode,
          shippingMethodId: 'standard',
        });
        if (cancelled) return;
        setServerPreview(res);
        setPreviewError(null);

        if (promoCode && res.promoValid === false && res.promoMessage) {
          onApplyPromoCode(null, null);
          setPromoFeedback({ type: 'error', text: res.promoMessage });
        } else if (
          res.promotionSource !== 'automatic' &&
          res.appliedPromoCode &&
          res.discountType &&
          res.discountValue > 0 &&
          (!appliedPromo || appliedPromo.code !== res.appliedPromoCode)
        ) {
          onApplyPromoCode(res.appliedPromoCode, {
            code: res.appliedPromoCode,
            discountType: res.discountType,
            discountValue: res.discountValue,
          });
        }
      } catch (error) {
        if (cancelled) return;
        setServerPreview(null);
        const message =
          error instanceof ApiClientError
            ? error.message
            : 'Unable to verify current lens pricing right now. Please review your selections and try again.';
        setPreviewError(message);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, previewKey, previewItems, promoCode, appliedPromo, onApplyPromoCode]);

  if (!open) return null;

  const fallbackTotals = calculateCheckoutTotals(
    items,
    promoCode,
    'standard',
    appliedPromo
  );

  const totals = serverPreview
    ? {
        subtotal: serverPreview.subtotal,
        appliedPromoCode: serverPreview.appliedPromoCode,
        discountType: serverPreview.discountType,
        discountValue: serverPreview.discountValue,
        discountRate: serverPreview.discountRate,
        discountAmount: serverPreview.discountAmount,
        shippingCost: serverPreview.shippingCost,
        total: serverPreview.total,
        remainingForFreeShipping: serverPreview.remainingForFreeShipping,
      }
    : fallbackTotals;

  const hasBlockingWarning = items.some(
    (item) => item.warning && item.warning.code !== 'PRICE_CHANGED'
  );

  const handlePromoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isApplyingPromo) return;

    const trimmed = promoInput.trim();
    if (!trimmed) {
      setPromoFeedback({ type: 'error', text: 'Enter a promo code to apply.' });
      return;
    }

    setIsApplyingPromo(true);
    setPromoFeedback(null);
    try {
      const res = await apiValidatePromo({
        code: trimmed,
        items: previewItems,
      });
      if (res.valid && res.normalizedCode && res.discountType) {
        onApplyPromoCode(res.normalizedCode, {
          code: res.normalizedCode,
          discountType: res.discountType,
          discountValue: res.discountValue,
        });
        setPromoFeedback({ type: 'success', text: res.message });
        setPromoInput('');
      } else {
        setPromoFeedback({ type: 'error', text: res.message });
      }
    } catch (error) {
      const msg =
        error instanceof ApiClientError
          ? error.message
          : 'Unable to validate promo code right now.';
      setPromoFeedback({ type: 'error', text: msg });
    } finally {
      setIsApplyingPromo(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Shopping Cart"
        className="relative z-10 w-full max-w-md bg-white h-full flex flex-col shadow-2xl"
      >
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#054A50]" />
            <h2 className="font-display font-bold text-lg text-gray-950">
              Your Bag ({items.reduce((s, i) => s + i.quantity, 0)})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bag"
            className="p-1.5 rounded-full text-gray-500 hover:bg-gray-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-2.5 bg-[#E3F2F6] text-xs font-medium text-[#054A50]">
          {totals.remainingForFreeShipping === 0
            ? 'You unlocked Free Standard Shipping!'
            : `Add $${totals.remainingForFreeShipping.toFixed(2)} more for Free Shipping ($65+).`}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {previewError && items.length > 0 && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 flex items-start gap-2 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{previewError}</span>
            </div>
          )}
          {items.length === 0 ? (
            <div className="text-center py-16">
              <ShoppingBag className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="font-semibold text-gray-900">Your bag is empty</p>
              <p className="text-xs text-gray-500 mt-1">
                Explore our best-selling frames and add your favorite pair.
              </p>
            </div>
          ) : (
            items.map((item, idx) => {
              const serverLine = findMatchingServerPreviewLine(
                serverPreview?.items,
                item,
                idx
              );
              const unitPrice =
                serverLine
                  ? serverLine.unitPrice
                  : item.unitPrice ?? resolveSwatchFramePrice(item.product.price, item.swatch);
              // Per-colour limits: only qty of this colour in the bag counts.
              const availableStock = resolveSwatchStock(
                item.product,
                item.swatch,
                catalogProducts
              );
              const totalInCartForColor = getCartScopeQuantity(
                items,
                item.product,
                item.swatch.id
              );
              const canIncrement = availableStock > 0 && totalInCartForColor < availableStock;
              const itemKey = `${item.product.id}-${item.swatch.id}-${
                item.customization?.configKey || item.lensOption
              }`;
              return (
                <div
                  key={itemKey}
                  className="flex gap-4 pb-4 border-b border-gray-100"
                >
                  <div className="w-24 h-16 bg-gray-50 rounded-lg p-2 flex items-center justify-center shrink-0 overflow-hidden">
                    <EyewearThumbnail
                      product={item.product}
                      swatch={item.swatch}
                      lensType={getItemPreviewTint(item)}
                      variant="front"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-sm text-gray-950 truncate">
                        {item.product.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          onRemoveItem(
                            item.product.id,
                            item.swatch.id,
                            item.customization?.configKey || item.lensOption
                          )
                        }
                        aria-label={`Remove ${item.product.name}`}
                        className="text-gray-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-gray-600 mt-0.5 font-medium">
                      {item.swatch.name} · {item.lensOption}
                    </p>
                    {item.warning && (
                      <div
                        role="alert"
                        className={
                          item.warning.code === 'PRICE_CHANGED'
                            ? 'mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] font-medium text-amber-900'
                            : 'mt-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-medium text-rose-800'
                        }
                      >
                        {item.warning.message}
                      </div>
                    )}
                    {item.customization && (
                      <div className="mt-1.5 rounded-lg bg-[#F6F9FA] border border-gray-200/70 p-2 text-[11px] text-gray-600 space-y-0.5">
                        {formatStructuredPrescriptionLines(
                          item.customization.prescriptionData,
                          item.customization.prescriptionSummary
                        ).map((line, lineIdx) => (
                          <p key={line}>
                            {lineIdx === 0 && <strong className="text-gray-800">RX: </strong>}
                            {line}
                          </p>
                        ))}
                        <p>
                          <strong className="text-gray-800">Optics:</strong>{' '}
                          {item.customization.lensIndexLabel} · {item.customization.coatingLabel}
                        </p>
                        {item.customization.enhancementsSummary.length > 0 && (
                          <p>
                            <strong className="text-gray-800">Add-ons:</strong>{' '}
                            {item.customization.enhancementsSummary.join(', ')}
                          </p>
                        )}
                      </div>
                    )}
                    <div className="flex items-center justify-between mt-3">
                      <div className="inline-flex items-center border border-gray-200 rounded-full">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(
                              item.product.id,
                              item.swatch.id,
                              item.customization?.configKey || item.lensOption,
                              -1
                            )
                          }
                          aria-label="Decrease quantity"
                          className="p-1.5 text-gray-600 hover:text-gray-950 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2.5 text-xs font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={!canIncrement}
                          onClick={() =>
                            onUpdateQty(
                              item.product.id,
                              item.swatch.id,
                              item.customization?.configKey || item.lensOption,
                              1
                            )
                          }
                          aria-label="Increase quantity"
                          className="p-1.5 text-gray-600 hover:text-gray-950 cursor-pointer disabled:text-gray-300 disabled:hover:text-gray-300 disabled:cursor-not-allowed"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="font-bold text-sm text-gray-950 tabular-nums">
                        ${(unitPrice * item.quantity).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="p-6 border-t border-gray-200 bg-gray-50 space-y-3">
            {serverPreview?.promotionSource === 'automatic' && totals.discountAmount > 0 && (
              <div className="flex items-center justify-between text-xs bg-white border border-emerald-200 rounded-lg px-3 py-2">
                <div className="flex items-center gap-1.5 text-emerald-800 font-medium">
                  <Tag className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    <strong className="font-bold">
                      {serverPreview.appliedPromotionTitle || 'Automatic offer'}
                    </strong>{' '}
                    applied automatically ({formatPromoDiscountTag(totals.discountType, totals.discountValue)}
                    {serverPreview.appliedPromotionScope && serverPreview.appliedPromotionScope !== 'store'
                      ? ' eligible items'
                      : ''}
                    )
                  </span>
                </div>
              </div>
            )}
            {totals.appliedPromoCode ? (
              <div className="flex items-center justify-between text-xs bg-white border border-emerald-200 rounded-lg px-3 py-2">
                <div className="flex items-center gap-1.5 text-emerald-800 font-medium">
                  <Tag className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Code <strong className="font-bold">{totals.appliedPromoCode}</strong> applied (
                    {formatPromoDiscountTag(totals.discountType, totals.discountValue)}
                    {serverPreview?.appliedPromotionScope && serverPreview.appliedPromotionScope !== 'store'
                      ? ' eligible items'
                      : ''}
                    )
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onApplyPromoCode(null, null);
                    setPromoFeedback(null);
                  }}
                  className="text-gray-500 hover:text-rose-600 font-semibold cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ) : (
              <form onSubmit={handlePromoSubmit} className="space-y-1.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={promoInput}
                    disabled={isApplyingPromo}
                    onChange={(e) => {
                      setPromoInput(e.target.value);
                      if (promoFeedback) setPromoFeedback(null);
                    }}
                    placeholder="Enter promo code"
                    aria-label="Enter promo code"
                    className="flex-1 h-9 px-3 rounded-lg border border-gray-300 bg-white text-xs text-gray-900 placeholder:text-gray-500 focus:outline-none focus:border-[#054A50] disabled:bg-gray-100"
                  />
                  <button
                    type="submit"
                    disabled={isApplyingPromo}
                    className="px-3.5 h-9 rounded-lg border border-gray-300 bg-white text-xs font-bold text-gray-900 hover:bg-gray-100 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isApplyingPromo ? 'Applying...' : 'Apply'}
                  </button>
                </div>
                {promoFeedback && (
                  <p
                    className={`text-[11px] font-medium ${
                      promoFeedback.type === 'success' ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {promoFeedback.text}
                  </p>
                )}
              </form>
            )}

            <div className="space-y-1 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-gray-600">Subtotal</span>
                <span className="font-semibold text-gray-950 tabular-nums">
                  ${totals.subtotal.toFixed(2)}
                </span>
              </div>
              {totals.discountAmount > 0 && (
                <div className="flex items-center justify-between text-emerald-700">
                  <span>
                    Discount (
                    {serverPreview?.promotionSource === 'automatic'
                      ? serverPreview.appliedPromotionTitle || 'Automatic Offer'
                      : totals.appliedPromoCode}
                    )
                  </span>
                  <span className="font-semibold tabular-nums">
                    -${totals.discountAmount.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between pt-1 border-t border-gray-200/80">
                <span className="font-bold text-gray-950">Estimated Total</span>
                <span className="font-bold text-base text-gray-950 tabular-nums">
                  ${(totals.subtotal - totals.discountAmount).toFixed(2)}
                </span>
              </div>
            </div>

            {!totals.appliedPromoCode && (
              <p className="text-[11px] text-gray-500">
                Have a coupon code? Enter it above. One promotion applies per order.
              </p>
            )}
            {hasBlockingWarning ? (
              <div className="space-y-2">
                <p className="text-[11px] font-medium text-rose-700 text-center">
                  Remove or replace unavailable lens items before checking out.
                </p>
                <button
                  type="button"
                  disabled
                  className="block w-full py-3 rounded-full bg-gray-200 text-gray-500 text-sm font-bold text-center cursor-not-allowed whitespace-nowrap"
                >
                  Proceed to Checkout
                </button>
              </div>
            ) : (
              <Link
                href="/checkout"
                onClick={onCheckout}
                className="block w-full py-3 rounded-full bg-[#054A50] text-white text-sm font-bold text-center hover:bg-[#03373C] transition-colors whitespace-nowrap"
              >
                Proceed to Checkout
              </Link>
            )}
          </div>
        )}
      </aside>
    </div>
  );
});
