'use client';

import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
} from 'lucide-react';
import {
  EyewearProduct,
  FrameSwatch,
  LensTintType,
} from '@/types/eyewear';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import { resolveVariantSku } from '@/lib/productVariants';

interface CustomizerSidebarSummaryProps {
  product: EyewearProduct;
  selectedSwatch: FrameSwatch;
  onSelectSwatch: (swatch: FrameSwatch) => void;
  previewLensTint: LensTintType;
  lensTypeId: string;
  isPolarized: boolean;
  polarizationLabel?: string;
  showIdGuardNotice?: boolean;
  specialBadgeLabel?: string;
  specialNoticeText?: string;
  breakdown: { label: string; price: number }[];
  unitPrice: number;
  quantity: number;
  maxQuantity?: number;
  onChangeQuantity: (qty: number) => void;
  showSubjectToChangeNotice: boolean;
  onBackToFrame: () => void;
}

export function CustomizerSidebarSummary({
  product,
  selectedSwatch,
  onSelectSwatch,
  previewLensTint,
  lensTypeId,
  isPolarized,
  polarizationLabel,
  showIdGuardNotice,
  specialBadgeLabel,
  specialNoticeText,
  breakdown,
  unitPrice,
  quantity,
  maxQuantity = 10,
  onChangeQuantity,
  showSubjectToChangeNotice,
  onBackToFrame,
}: CustomizerSidebarSummaryProps) {
  const [detailsExpanded, setDetailsExpanded] = useState(true);
  const totalPrice = unitPrice * quantity;
  const showSpecial = showIdGuardNotice ?? lensTypeId === 'id-guard';

  return (
    <div className="lg:sticky lg:top-28 space-y-5">
      <button
        type="button"
        onClick={onBackToFrame}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Frame</span>
      </button>

      <div className="rounded-2xl bg-gradient-to-b from-[#EDF6F9] to-[#F7FAFB] border border-gray-200/80 p-6 sm:p-8 flex flex-col items-center justify-center relative">
        <div className="w-full max-w-[360px] py-4">
          <EyewearFrameSVG
            shape={product.shape}
            swatch={selectedSwatch}
            lensType={previewLensTint}
            variant="front"
          />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
          {isPolarized && polarizationLabel && (
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-[#054A50] text-white">
              {polarizationLabel}
            </span>
          )}
          {showSpecial && (
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200">
              {specialBadgeLabel || 'IR Pink Sheen Coating'}
            </span>
          )}
        </div>

        <div
          className="mt-4 flex items-center gap-2"
          role="radiogroup"
          aria-label="Switch frame color"
        >
          {product.swatches.map((sw) => {
            const active = sw.id === selectedSwatch.id;
            return (
              <button
                key={sw.id}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={sw.name}
                title={sw.name}
                onClick={() => onSelectSwatch(sw)}
                className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${
                  active
                    ? 'ring-2 ring-offset-2 ring-[#054A50] scale-110 border-white'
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
      </div>

      {showSpecial && (
        <div className="rounded-xl border border-gray-300 bg-[#F4F6F7] px-4 py-3 text-xs text-gray-700 leading-relaxed">
          {specialNoticeText ||
            'This advanced coating adds an iridescent pink sheen to your lenses at all times. The pink reflection is a visible sign of the anti-infrared protection at work on the lens.'}
        </div>
      )}

      <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="text-center border-b border-gray-100 pb-4">
          <h2 className="font-display font-extrabold text-lg text-gray-950">
            {product.name}
          </h2>
          <p className="text-xs text-gray-600 mt-0.5">
            {selectedSwatch.name}
            {product.specifications?.sizeLabel ? ` — ${product.specifications.sizeLabel}` : ''}
            {' — '}
            {resolveVariantSku(product.sku, selectedSwatch)}
          </p>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setDetailsExpanded((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-gray-700 hover:text-[#054A50] py-1 cursor-pointer"
          >
            <span>{detailsExpanded ? 'Hide price details' : 'Show price details'}</span>
            {detailsExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>

          {detailsExpanded && (
            <div className="mt-2.5 pt-2.5 border-t border-gray-100 space-y-1.5 text-xs">
              {breakdown.map((line) => (
                <div key={line.label} className="flex items-center justify-between gap-2">
                  <span className="text-gray-600 truncate">{line.label}</span>
                  <span className="font-semibold text-gray-900 tabular-nums shrink-0">
                    {line.price === 0 ? 'Included' : `$${line.price.toFixed(2)}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-gray-200 flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="block text-xs text-gray-500 font-medium">Price (USD)</span>
            <div className="inline-flex items-center border border-gray-300 rounded-full h-7 px-1.5 bg-gray-50">
              <button
                type="button"
                disabled={maxQuantity <= 0 || quantity <= 1}
                onClick={() => onChangeQuantity(Math.max(1, quantity - 1))}
                aria-label="Decrease quantity"
                className="w-5 h-5 rounded-full flex items-center justify-center text-gray-700 hover:bg-white cursor-pointer disabled:text-gray-300 disabled:hover:bg-transparent disabled:cursor-not-allowed"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="w-6 text-center text-xs font-bold tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                disabled={maxQuantity <= 0 || quantity >= maxQuantity}
                onClick={() => onChangeQuantity(Math.min(Math.max(1, maxQuantity), quantity + 1))}
                aria-label="Increase quantity"
                className="w-5 h-5 rounded-full flex items-center justify-center text-gray-700 hover:bg-white cursor-pointer disabled:text-gray-300 disabled:hover:bg-transparent disabled:cursor-not-allowed"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="text-right">
            <span className="font-display font-extrabold text-3xl text-gray-950 tabular-nums">
              ${totalPrice.toFixed(2)}
            </span>
            {quantity > 1 && (
              <span className="block text-[11px] text-gray-500 tabular-nums">
                ${unitPrice.toFixed(2)} each
              </span>
            )}
          </div>
        </div>

        {showSubjectToChangeNotice && (
          <div className="rounded-xl border border-sky-200 bg-sky-50/90 p-3.5 flex items-start gap-2.5 text-xs text-slate-800">
            <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-slate-950">Final total subject to change</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-700">
                High prescriptions or custom additions like prism lenses may change the final price. We&apos;ll confirm your total once your prescription is verified.
              </p>
            </div>
          </div>
        )}

        <p className="text-[11px] text-center text-gray-500 pt-1">
          Shipping &amp; handling calculated at checkout · Pay over time with PayPal, Affirm or Afterpay
        </p>
      </div>
    </div>
  );
}
