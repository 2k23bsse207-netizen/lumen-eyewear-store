interface DualFeatureSectionProps {
  onLearnMoreGift: () => void;
  onShopEveryone: () => void;
}

export function DualFeatureSection({
  onLearnMoreGift,
  onShopEveryone,
}: DualFeatureSectionProps) {
  return (
    <section className="max-w-[1400px] mx-auto px-4 lg:px-8 py-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left Card: The Gift of Sight */}
        <div className="bg-[#C3E2EC] rounded-xl p-6 sm:p-8 flex items-center justify-between gap-4 overflow-hidden min-h-[210px]">
          <div className="max-w-[260px] z-10">
            <h3 className="font-display font-extrabold text-xl sm:text-2xl leading-tight text-gray-950 uppercase">
              THE GIFT OF SIGHT
            </h3>
            <p className="mt-2 text-xs sm:text-sm text-gray-800 leading-relaxed">
              Every frame purchased helps fund free vision screenings and glasses for communities in need.
            </p>
            <button
              type="button"
              onClick={onLearnMoreGift}
              className="mt-4 inline-flex items-center justify-center px-5 py-2 rounded-full bg-white text-gray-950 text-xs font-bold hover:bg-gray-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              Learn more
            </button>
          </div>

          {/* Gift Box + Red Glasses Vector Illustration */}
          <svg
            viewBox="0 0 180 170"
            className="w-32 sm:w-40 h-auto shrink-0"
            role="img"
            aria-label="Gift box with red eyeglasses illustration"
          >
            {/* Floating Green Gift Lid */}
            <g transform="translate(54, 12) rotate(-10)">
              <rect x="0" y="14" width="74" height="14" rx="3" fill="#0F766E" />
              <rect x="31" y="14" width="12" height="14" fill="#F472B6" />
              <path d="M 37,14 C 24,2 14,10 26,14 Z" fill="#F472B6" />
              <path d="M 37,14 C 50,2 60,10 48,14 Z" fill="#F472B6" />
            </g>
            {/* Floating Red Round Glasses */}
            <g transform="translate(36, 48) rotate(8)">
              <circle cx="32" cy="24" r="17" fill="#FFFFFF" fillOpacity="0.65" stroke="#EF4444" strokeWidth="5" />
              <circle cx="76" cy="24" r="17" fill="#FFFFFF" fillOpacity="0.65" stroke="#EF4444" strokeWidth="5" />
              <path d="M 49,23 Q 54,19 59,23" stroke="#EF4444" strokeWidth="4.5" fill="none" />
            </g>
            {/* Pink Starburst Gift Box Base */}
            <rect x="46" y="96" width="84" height="62" rx="4" fill="#FB7185" />
            <rect x="42" y="92" width="92" height="10" rx="3" fill="#F43F5E" />
            <path d="M 65,120 L 68,128 L 76,130 L 68,132 L 65,140 L 62,132 L 54,130 L 62,128 Z" fill="#881337" opacity="0.55" />
            <path d="M 105,126 L 107,132 L 113,134 L 107,136 L 105,142 L 103,136 L 97,134 L 103,132 Z" fill="#881337" opacity="0.55" />
            <ellipse cx="88" cy="160" rx="52" ry="5" fill="#0F172A" opacity="0.12" />
          </svg>
        </div>

        {/* Right Card: Eyewear for Everyone */}
        <div className="bg-[#93CADB] rounded-xl p-6 sm:p-8 flex items-center justify-between gap-4 overflow-hidden min-h-[210px]">
          <div className="max-w-[260px] z-10">
            <div className="w-6 h-6 rounded bg-[#054A50] text-white font-display font-extrabold text-xs flex items-center justify-center mb-2">
              Z
            </div>
            <h3 className="font-display font-extrabold text-xl sm:text-2xl leading-tight text-gray-950 uppercase">
              EYEWEAR FOR EVERYONE<sup className="text-xs">®</sup>
            </h3>
            <p className="mt-2 text-xs sm:text-sm text-gray-900 leading-relaxed">
              Prescription frames crafted for every style, face shape, and everyday budget.
            </p>
            <button
              type="button"
              onClick={onShopEveryone}
              className="mt-4 inline-flex items-center justify-center px-5 py-2 rounded-full bg-gray-950 text-white text-xs font-bold hover:bg-gray-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              Shop now
            </button>
          </div>

          {/* Character Holding Giant Glasses Illustration */}
          <svg
            viewBox="0 0 185 170"
            className="w-36 sm:w-44 h-auto shrink-0"
            role="img"
            aria-label="Illustration of person holding oversized sunglasses"
          >
            {/* Giant Oversized Cat-Eye Glasses */}
            <g transform="translate(8, 22) rotate(-14)">
              <path
                d="M 10,34 C 24,14 64,20 72,42 C 74,58 58,76 38,74 C 18,72 6,52 10,34 Z"
                fill="#0F4C5C"
                stroke="#FB7185"
                strokeWidth="7"
              />
              <path
                d="M 88,42 C 96,20 136,14 150,34 C 154,52 142,72 122,74 C 102,76 86,58 88,42 Z"
                fill="#0F4C5C"
                stroke="#FB7185"
                strokeWidth="7"
              />
              <path d="M 70,38 Q 80,32 90,38" stroke="#FB7185" strokeWidth="6" fill="none" />
            </g>
            {/* Friendly Stylized Person */}
            <circle cx="132" cy="40" r="11" fill="#FDBA74" />
            <path d="M 122,38 C 122,26 142,26 142,40 C 138,34 128,34 122,38 Z" fill="#1E293B" />
            <path d="M 118,54 L 146,54 L 152,104 L 114,104 Z" rx="6" fill="#E11D48" />
            <path d="M 118,56 L 96,68 L 102,76 L 122,66 Z" fill="#E11D48" />
            <path d="M 116,104 L 122,158 L 134,158 L 132,104 Z" fill="#FB7185" />
            <path d="M 134,104 L 144,158 L 156,158 L 148,104 Z" fill="#FB7185" />
          </svg>
        </div>
      </div>
    </section>
  );
}
