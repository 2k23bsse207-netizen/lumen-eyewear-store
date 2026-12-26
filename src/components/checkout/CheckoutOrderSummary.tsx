'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Lock,
  ShieldCheck,
  Tag,
  Truck,
} from 'lucide-react';
import {
  type AppliedPromoRule,
  CheckoutTotals,
  formatPromoDiscountTag,
  getItemPreviewTint,
} from '@/lib/checkout';
import { ApiClientError, apiValidatePromo } from '@/lib/api/client';
import {
  type OrderPreviewLineItem,
  serializeCartItemsForPreview,
} from '@/lib/promoShared';
import { CartItem, ShippingMethodId } from '@/types/eyewear';
import { formatStructuredPrescriptionLines } from '@/lib/lensConfig';
import { EyewearThumbnail } from '@/components/ui/EyewearThumbnail';
import { resolveSwatchFramePrice, resolveVariantSku } from '@/lib/productVariants';
import { findMatchingServerPreviewLine } from '@/lib/promoShared';

interface CheckoutOrderSummaryProps {
  items: CartItem[];
  serverLineItems?: OrderPreviewLineItem[];
  totals: CheckoutTotals;
  promotionSource?: 'coupon' | 'automatic' | null;
  appliedPromotionTitle?: string | null;
  appliedPromotionScope?: 'store' | 'products' | 'variants' | null;
  shippingMethodId: ShippingMethodId;
  externalPromoFeedback?: { type: 'success' | 'error'; text: string } | null;
  onApplyPromoCode: (code: string | null, rule?: AppliedPromoRule | null) => void;
  formId?: string;
  isSubmitting?: boolean;
  variant?: 'desktop' | 'mobile';
}

export function CheckoutOrderSummary({
  items,
  serverLineItems,
  totals,
  promotionSource = null,
  appliedPromotionTitle = null,
  appliedPromotionScope = null,
  shippingMethodId,
  externalPromoFeedback = null,
  onApplyPromoCode,
  formId = 'lumen-checkout-form',
  isSubmitting = false,
  variant = 'desktop',
}: CheckoutOrderSummaryProps) {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const [promoFeedback, setPromoFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (externalPromoFeedback) {
      setPromoFeedback(externalPromoFeedback);
    }
  }, [externalPromoFeedback]);

  const previewItems = useMemo(() => serializeCartItemsForPreview(items), [items]);
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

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

  const renderItemsList = () => (
    <div className="divide-y divide-gray-100">
      {items.map((item, idx) => {
        const serverLine = findMatchingServerPreviewLine(
          serverLineItems,
          item,
          idx
        );
        const unitPrice =
          serverLine
            ? serverLine.unitPrice
            : item.unitPrice ?? resolveSwatchFramePrice(item.product.price, item.swatch);
        const lineTotal = unitPrice * item.quantity;
        const variantSku = resolveVariantSku(item.product.sku, item.swatch);
        const itemKey = `${item.product.id}-${item.swatch.id}-${
          item.customization?.configKey || item.lensOption
        }`;

        return (
          <div key={itemKey} className="py-4 first:pt-0 last:pb-0 flex gap-3.5">
            <div className="w-20 h-16 rounded-lg bg-[#F5F9FA] border border-gray-200/70 p-2 flex items-center justify-center shrink-0 relative">
              <EyewearThumbnail
                product={item.product}
                swatch={item.swatch}
                lensType={getItemPreviewTint(item)}
                variant="front"
              />
              <span className="absolute -top-2 -right-2 min-w-[20px] h-5 px-1.5 rounded-full bg-[#054A50] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                {item.quantity}
              </span>
            </div>

            <div className="flex-1 min-w-0 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-sm text-gray-950 leading-snug">
                    {item.product.name}
                  </h4>
                  <p className="text-gray-600 mt-0.5 flex items-center gap-1.5">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-full border border-gray-300 shrink-0"
                      style={{ backgroundColor: item.swatch.hex }}
                      aria-hidden="true"
                    />
                    <span>
                      {item.swatch.name}
                      {item.product.specifications?.sizeLabel
                        ? ` · ${item.product.specifications.sizeLabel}`
                        : ''}
                      {' · SKU '}
                      {variantSku}
                    </span>
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-bold text-sm text-gray-950 tabular-nums">
                    ${lineTotal.toFixed(2)}
                  </span>
                  {item.quantity > 1 && (
                    <span className="block text-[11px] text-gray-500 tabular-nums">
                      ${unitPrice.toFixed(2)} ea
                    </span>
                  )}
                </div>
              </div>

              {item.warning && (
                <div
                  role="alert"
                  className={
                    item.warning.code === 'PRICE_CHANGED'
                      ? 'mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900'
                      : 'mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-800'
                  }
                >
                  {item.warning.message}
                </div>
              )}
              <div className="mt-2 space-y-1 text-[11px] text-gray-600 bg-[#F8FAFB] rounded-lg px-2.5 py-2 border border-gray-200/70">
                <p>
                  <span className="font-semibold text-gray-800">Lens Type:</span>{' '}
                  {item.customization
                    ? `${item.customization.usageLabel} · ${item.customization.lensTypeLabel}`
                    : item.lensOption}
                </p>
                <div>
                  <span className="font-semibold text-gray-800">Prescription:</span>{' '}
                  {item.customization ? (
                    <div className="mt-0.5 space-y-0.5">
                      {formatStructuredPrescriptionLines(
                        item.customization.prescriptionData,
                        item.customization.prescriptionSummary
                      ).map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </div>
                  ) : (
                    'Non-prescription / Frame Standard'
                  )}
                </div>
                {item.customization && (
                  <>
                    <p>
                      <span className="font-semibold text-gray-800">Lens Material:</span>{' '}
                      {item.customization.lensIndexLabel}
                    </p>
                    <p>
                      <span className="font-semibold text-gray-800">Coating:</span>{' '}
                      {item.customization.coatingLabel}
                    </p>
                    {item.customization.enhancementsSummary.length > 0 && (
                      <p>
                        <span className="font-semibold text-gray-800">Add-ons:</span>{' '}
                        {item.customization.enhancementsSummary.join(' · ')}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderTotalsAndPromo = () => (
    <div className="space-y-4">
      {/* Promo Code */}
      <div className="pt-4 border-t border-gray-200 space-y-2.5">
        {promotionSource === 'automatic' && totals.discountAmount > 0 && (
          <div className="flex items-center justify-between text-xs bg-[#EBF7F4] border border-emerald-200 rounded-lg px-3 py-2.5">
            <div className="flex items-center gap-2 text-emerald-900 font-medium">
              <Tag className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
              <span>
                <strong className="font-bold">
                  {appliedPromotionTitle || 'Automatic Offer'}
                </strong>{' '}
                applied automatically ({formatPromoDiscountTag(totals.discountType, totals.discountValue)}
                {appliedPromotionScope && appliedPromotionScope !== 'store'
                  ? ' eligible items'
                  : ''}
                )
              </span>
            </div>
          </div>
        )}
        {totals.appliedPromoCode ? (
          <div className="flex items-center justify-between text-xs bg-[#EBF7F4] border border-emerald-200 rounded-lg px-3 py-2.5">
            <div className="flex items-center gap-2 text-emerald-900 font-medium">
              <Tag className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
              <span>
                Promo <strong className="font-bold">{totals.appliedPromoCode}</strong> applied (
                {formatPromoDiscountTag(totals.discountType, totals.discountValue)}
                {appliedPromotionScope && appliedPromotionScope !== 'store'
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
              className="text-gray-600 hover:text-rose-600 font-semibold cursor-pointer"
            >
              Remove
            </button>
          </div>
        ) : (
          <form onSubmit={handlePromoSubmit} className="space-y-1.5">
            <label
              htmlFor={`checkout-promo-${variant}`}
              className="block text-xs font-semibold text-gray-700"
            >
              Promo Code
            </label>
            <div className="flex gap-2">
              <input
                id={`checkout-promo-${variant}`}
                type="text"
                value={promoInput}
                disabled={isApplyingPromo}
                onChange={(e) => {
                  setPromoInput(e.target.value);
                  if (promoFeedback) setPromoFeedback(null);
                }}
                placeholder="Enter promo code"
                className="flex-1 h-10 px-3 rounded-lg border border-gray-300 bg-white text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-[#054A50] disabled:bg-gray-100"
              />
              <button
                type="submit"
                disabled={isApplyingPromo}
                className="px-4 h-10 rounded-lg border border-gray-300 bg-white text-xs font-bold text-gray-900 hover:bg-gray-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isApplyingPromo ? 'Applying...' : 'Apply'}
              </button>
            </div>
            {promoFeedback ? (
              <p
                className={`text-[11px] font-medium ${
                  promoFeedback.type === 'success' ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {promoFeedback.text}
              </p>
            ) : (
              <p className="text-[11px] text-gray-500">
                Eligible automatic offers apply at checkout. One promotion per order.
              </p>
            )}
          </form>
        )}
      </div>

      {/* Price Breakdown */}
      <div className="pt-4 border-t border-gray-200 space-y-2 text-sm">
        <div className="flex items-center justify-between text-gray-600">
          <span>Subtotal ({totalCount} {totalCount === 1 ? 'item' : 'items'})</span>
          <span className="font-semibold text-gray-950 tabular-nums">
            ${totals.subtotal.toFixed(2)}
          </span>
        </div>

        {totals.discountAmount > 0 && (
          <div className="flex items-center justify-between text-emerald-700">
            <span>
              Discount (
              {promotionSource === 'automatic'
                ? appliedPromotionTitle || 'Automatic Offer'
                : totals.appliedPromoCode}{' '}
              · {formatPromoDiscountTag(totals.discountType, totals.discountValue)})
            </span>
            <span className="font-semibold tabular-nums">
              -${totals.discountAmount.toFixed(2)}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between text-gray-600">
          <span>
            Shipping ({shippingMethodId === 'express' ? 'Express' : 'Standard'})
          </span>
          <span className="font-semibold text-gray-950 tabular-nums">
            {totals.shippingCost === 0 ? 'FREE' : `$${totals.shippingCost.toFixed(2)}`}
          </span>
        </div>

        <div className="pt-3 border-t border-gray-200 flex items-baseline justify-between">
          <div>
            <span className="font-display font-extrabold text-base text-gray-950">
              Total
            </span>
            <span className="block text-[11px] text-gray-500">USD · Demo checkout</span>
          </div>
          <span className="font-display font-extrabold text-2xl text-gray-950 tabular-nums">
            ${totals.total.toFixed(2)}
          </span>
        </div>
      </div>

      {variant === 'desktop' && (
        <div className="pt-2 space-y-3">
          <button
            type="submit"
            form={formId}
            disabled={isSubmitting}
            className="w-full py-3.5 px-6 rounded-full bg-[#054A50] text-white text-sm font-bold hover:bg-[#03373C] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSubmitting
              ? 'Validating Demo Order...'
              : `Place Order · $${totals.total.toFixed(2)}`}
          </button>

          <div className="space-y-1.5 text-[11px] text-gray-500 pt-1">
            <p className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#054A50] shrink-0" />
              <span>Demo checkout environment — no real payment is processed</span>
            </p>
            <p className="flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-[#054A50] shrink-0" />
              <span>Free Standard Shipping on orders $65+</span>
            </p>
            <p className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#054A50] shrink-0" />
              <span>30-day Fit &amp; Prescription Guarantee</span>
            </p>
          </div>
        </div>
      )}
    </div>
  );

  if (variant === 'mobile') {
    return (
      <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setMobileExpanded((v) => !v)}
          aria-expanded={mobileExpanded}
          className="w-full px-4 py-3.5 bg-[#F4F9FA] flex items-center justify-between text-left cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-[#054A50]">
              {mobileExpanded ? 'Hide Order Summary' : 'Show Order Summary'}
            </span>
            <span className="text-xs text-gray-600">
              ({totalCount} {totalCount === 1 ? 'item' : 'items'})
            </span>
            {mobileExpanded ? (
              <ChevronUp className="w-4 h-4 text-[#054A50]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#054A50]" />
            )}
          </div>
          <span className="font-display font-extrabold text-lg text-gray-950 tabular-nums">
            ${totals.total.toFixed(2)}
          </span>
        </button>

        {mobileExpanded && (
          <div className="p-4 border-t border-gray-200 space-y-4">
            {renderItemsList()}
            {renderTotalsAndPromo()}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside
      aria-label="Order Summary"
      className="rounded-2xl border border-gray-200 bg-white p-6 space-y-5 lg:sticky lg:top-24"
    >
      <div className="flex items-center justify-between border-b border-gray-100 pb-3.5">
        <h2 className="font-display font-extrabold text-lg text-gray-950">
          Order Summary
        </h2>
        <span className="text-xs font-semibold text-gray-500">
          {totalCount} {totalCount === 1 ? 'frame' : 'frames'}
        </span>
      </div>

      <div className="max-h-[420px] overflow-y-auto pr-1">{renderItemsList()}</div>
      {renderTotalsAndPromo()}
    </aside>
  );
}
