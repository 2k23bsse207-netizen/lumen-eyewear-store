'use client';

interface PaymentOptionsSectionProps {
  onSelectPaymentInfo: (provider: string, description: string) => void;
}

export function PaymentOptionsSection({ onSelectPaymentInfo }: PaymentOptionsSectionProps) {
  const options = [
    {
      id: 'paypal',
      brand: 'PayPal',
      brandClass: 'text-[#003087] font-extrabold italic',
      copy: 'Pay in 4 interest-free payments',
      detail: 'Split your eyewear purchase into 4 interest-free payments every 2 weeks with PayPal Pay Later.',
    },
    {
      id: 'affirm',
      brand: 'affirm',
      brandClass: 'text-[#4A4AF4] font-extrabold tracking-tight',
      copy: 'Monthly payments with Affirm',
      detail: 'Enjoy flexible monthly payment plans starting at 0% APR on qualifying prescription eyewear orders.',
    },
    {
      id: 'afterpay',
      brand: 'afterpay',
      brandClass: 'text-emerald-700 font-extrabold tracking-tight',
      copy: 'Pay in 4 interest-free payments',
      detail: 'Shop your frames today and pay over 6 weeks in 4 equal installments with zero interest when paid on time.',
    },
  ];

  return (
    <section className="bg-[#F5F7F8] py-10 sm:py-12 mt-4">
      <div className="max-w-[1100px] mx-auto px-4 lg:px-8 text-center">
        <h2 className="font-display font-bold text-xl sm:text-2xl text-gray-950">
          Payment Options Available
        </h2>
        <p className="text-xs sm:text-sm text-gray-600 mt-1">
          Shop now and pay over time with flexible checkout options.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
          {options.map((opt) => (
            <div
              key={opt.id}
              className="bg-white rounded-xl border border-gray-200/80 p-5 flex items-center justify-between gap-4 text-left"
            >
              <span className={`text-lg shrink-0 ${opt.brandClass}`}>{opt.brand}</span>
              <div className="flex-1">
                <p className="text-xs font-semibold text-gray-900 leading-snug">
                  {opt.copy}
                </p>
                <button
                  type="button"
                  onClick={() => onSelectPaymentInfo(`${opt.brand} Financing`, opt.detail)}
                  className="text-[11px] font-medium text-[#054A50] underline underline-offset-2 mt-1 hover:text-gray-950 cursor-pointer"
                >
                  Learn more
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
