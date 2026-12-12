import { Award, CheckCircle2, CreditCard, Glasses, Star, Truck } from 'lucide-react';

interface TrustStripProps {
  onOpenTryOn: () => void;
  onShowGuarantee: (title: string, body: string) => void;
}

export function TrustStrip({ onOpenTryOn, onShowGuarantee }: TrustStripProps) {
  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 mt-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {/* Card 1: Dark Teal Free Shipping */}
        <button
          type="button"
          onClick={() =>
            onShowGuarantee(
              'Free Shipping on Orders $65+',
              'Enjoy complimentary standard shipping across the continental US on all orders totaling $65 or more. Express delivery upgrades are available at checkout.'
            )
          }
          className="bg-[#054A50] text-white rounded-lg px-4 py-3 text-left flex flex-col justify-center hover:bg-[#03373C] transition-colors cursor-pointer"
        >
          <span className="font-display font-bold text-sm sm:text-base leading-tight">
            Free Shipping
          </span>
          <span className="text-xs text-teal-100 mt-0.5">Orders $65+</span>
        </button>

        {/* Card 2: Trustpilot */}
        <button
          type="button"
          onClick={() =>
            onShowGuarantee(
              'Verified Customer Reviews',
              'Rated 4.5 out of 5 stars across 150,000+ verified eyewear customers on Trustpilot.'
            )
          }
          className="bg-[#F6F8F9] hover:bg-[#EDF2F4] rounded-lg px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1 text-xs font-bold text-gray-900">
            <Star className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
            <span>Trustpilot</span>
          </div>
          <span className="text-[11px] text-gray-600 mt-0.5 tabular-nums">
            4.5★ · 150K+ Reviews
          </span>
        </button>

        {/* Card 3: 14-Day Delivery */}
        <button
          type="button"
          onClick={() =>
            onShowGuarantee(
              'Fast 14-Day Delivery',
              'Most single-vision prescription orders ship within 48 hours and arrive within 7–14 days. Rush next-day lens fulfillment is available on select frames.'
            )
          }
          className="bg-[#F6F8F9] hover:bg-[#EDF2F4] rounded-lg px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
        >
          <Truck className="w-4 h-4 text-orange-500 mb-1" />
          <span className="text-xs font-semibold text-gray-900 leading-tight">
            14-Day Delivery
          </span>
        </button>

        {/* Card 4: FSA / HSA */}
        <button
          type="button"
          onClick={() =>
            onShowGuarantee(
              'FSA & HSA Dollars Accepted',
              'Use your Flexible Spending Account (FSA) or Health Savings Account (HSA) debit card at checkout for all prescription eyeglasses and prescription sunglasses.'
            )
          }
          className="bg-[#F6F8F9] hover:bg-[#EDF2F4] rounded-lg px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
        >
          <CreditCard className="w-4 h-4 text-emerald-700 mb-1" />
          <span className="text-xs font-semibold text-gray-900 leading-tight">
            FSA / HSA Accepted
          </span>
        </button>

        {/* Card 5: 100% Fit & Vision Guarantee */}
        <button
          type="button"
          onClick={() =>
            onShowGuarantee(
              '100% Fit & Vision Guarantee',
              'Not completely thrilled with your frames or prescription accuracy? Return within 30 days for a full store credit or one-time 100% refund.'
            )
          }
          className="bg-[#F6F8F9] hover:bg-[#EDF2F4] rounded-lg px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
        >
          <Award className="w-4 h-4 text-blue-700 mb-1" />
          <span className="text-xs font-semibold text-gray-900 leading-tight">
            100% Fit &amp; Vision
          </span>
        </button>

        {/* Card 6: Virtual Try-On */}
        <button
          type="button"
          onClick={onOpenTryOn}
          className="bg-[#F6F8F9] hover:bg-[#EDF2F4] rounded-lg px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
        >
          <Glasses className="w-4 h-4 text-[#054A50] mb-1" />
          <span className="text-xs font-semibold text-gray-900 leading-tight flex items-center gap-1">
            Virtual Try-On
            <CheckCircle2 className="w-3 h-3 text-[#054A50]" />
          </span>
        </button>
      </div>
    </section>
  );
}
