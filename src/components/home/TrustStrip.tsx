'use client';

import {
  CheckCircle2,
  CreditCard,
  Glasses,
  RotateCcw,
  Sparkles,
  Truck,
} from 'lucide-react';

interface TrustStripProps {
  onOpenTryOn: () => void;
  onShowGuarantee: (title: string, body: string) => void;
}

export function TrustStrip({ onOpenTryOn, onShowGuarantee }: TrustStripProps) {
  return (
    <section
      aria-label="Store benefits"
      className="max-w-[1400px] mx-auto px-4 lg:px-8 mt-4"
    >
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <button
          type="button"
          onClick={() =>
            onShowGuarantee(
              'Free Shipping on Orders $65+',
              'Enjoy complimentary standard shipping across the continental US on all orders totaling $65 or more. Express shipping ($19) is available at checkout.'
            )
          }
          className="bg-[#054A50] text-white rounded-xl px-4 py-3 text-left flex flex-col justify-center hover:bg-[#03373C] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50]"
        >
          <span className="font-display font-bold text-sm sm:text-base leading-tight">
            Free Shipping
          </span>
          <span className="text-xs text-teal-100 mt-0.5">Orders $65+</span>
        </button>

        <button
          type="button"
          onClick={() =>
            onShowGuarantee(
              'Custom Prescription & Sun Lenses',
              'Personalize any frame with single-vision, progressive, blue-light, or polarized sun lenses, plus optional coatings, tints, and temple engraving.'
            )
          }
          className="bg-[#F6F9FA] hover:bg-[#E3F2F6] border border-[#E5EEF1] rounded-xl px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50]"
        >
          <Sparkles className="w-4 h-4 text-[#054A50] mb-1" aria-hidden="true" />
          <span className="text-xs font-semibold text-gray-900 leading-tight">
            Custom Lenses
          </span>
          <span className="text-[11px] text-gray-600 mt-0.5">
            RX &amp; Non-RX
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            onShowGuarantee(
              'Tracked Shipping',
              'Standard tracked shipping arrives in 5–7 business days (free on orders $65+). Choose Express Shipping ($19) at checkout for 2–3 business day delivery.'
            )
          }
          className="bg-[#F6F9FA] hover:bg-[#E3F2F6] border border-[#E5EEF1] rounded-xl px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50]"
        >
          <Truck className="w-4 h-4 text-[#054A50] mb-1" aria-hidden="true" />
          <span className="text-xs font-semibold text-gray-900 leading-tight">
            5–7 Day Shipping
          </span>
          <span className="text-[11px] text-gray-600 mt-0.5">
            Tracked US Delivery
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            onShowGuarantee(
              'FSA & HSA Eligible',
              'Prescription eyeglasses and prescription sunglasses qualify for FSA and HSA vision benefit cards at checkout.'
            )
          }
          className="bg-[#F6F9FA] hover:bg-[#E3F2F6] border border-[#E5EEF1] rounded-xl px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50]"
        >
          <CreditCard className="w-4 h-4 text-[#054A50] mb-1" aria-hidden="true" />
          <span className="text-xs font-semibold text-gray-900 leading-tight">
            FSA / HSA Eligible
          </span>
          <span className="text-[11px] text-gray-600 mt-0.5">
            Prescription Orders
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            onShowGuarantee(
              '30-Day Fit & Vision Guarantee',
              'Return eligible frames within 30 days for an exchange, store credit, or refund if the fit or prescription is not right for you.'
            )
          }
          className="bg-[#F6F9FA] hover:bg-[#E3F2F6] border border-[#E5EEF1] rounded-xl px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50]"
        >
          <RotateCcw className="w-4 h-4 text-[#054A50] mb-1" aria-hidden="true" />
          <span className="text-xs font-semibold text-gray-900 leading-tight">
            30-Day Returns
          </span>
          <span className="text-[11px] text-gray-600 mt-0.5">
            Fit &amp; Vision
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenTryOn}
          className="bg-[#F6F9FA] hover:bg-[#E3F2F6] border border-[#E5EEF1] rounded-xl px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#054A50]"
        >
          <Glasses className="w-4 h-4 text-[#054A50] mb-1" aria-hidden="true" />
          <span className="text-xs font-semibold text-gray-900 leading-tight flex items-center gap-1">
            Virtual Try-On
            <CheckCircle2 className="w-3 h-3 text-[#054A50]" aria-hidden="true" />
          </span>
          <span className="text-[11px] text-gray-600 mt-0.5">
            3D Frame Preview
          </span>
        </button>
      </div>
    </section>
  );
}
