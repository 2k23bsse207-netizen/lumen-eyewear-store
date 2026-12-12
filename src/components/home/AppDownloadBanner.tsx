import { Smartphone } from 'lucide-react';

interface AppDownloadBannerProps {
  onShowAppInfo: () => void;
}

export function AppDownloadBanner({ onShowAppInfo }: AppDownloadBannerProps) {
  return (
    <section className="bg-[#DFF1F6] py-5 px-4">
      <div className="max-w-[960px] mx-auto flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8">
        <p className="font-display font-bold text-sm sm:text-base text-gray-950">
          Download the Zenni App Today!
        </p>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onShowAppInfo}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-gray-950 text-white hover:bg-gray-800 transition-colors cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            <div className="text-left leading-none">
              <span className="block text-[9px] text-gray-300">Download on the</span>
              <span className="block text-xs font-bold mt-0.5">App Store</span>
            </div>
          </button>

          <button
            type="button"
            onClick={onShowAppInfo}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-gray-950 text-white hover:bg-gray-800 transition-colors cursor-pointer"
          >
            <Smartphone className="w-4 h-4 text-emerald-400" />
            <div className="text-left leading-none">
              <span className="block text-[9px] text-gray-300">GET IT ON</span>
              <span className="block text-xs font-bold mt-0.5">Google Play</span>
            </div>
          </button>

          {/* Crisp QR Code SVG */}
          <div className="hidden sm:flex flex-col items-center">
            <span className="text-[9px] font-semibold text-gray-600 mb-0.5">Scan QR Code</span>
            <svg
              viewBox="0 0 36 36"
              className="w-10 h-10 bg-white p-1 rounded border border-teal-200"
              aria-hidden="true"
            >
              <rect x="2" y="2" width="10" height="10" fill="#054A50" />
              <rect x="4" y="4" width="6" height="6" fill="#FFFFFF" />
              <rect x="6" y="6" width="2" height="2" fill="#054A50" />
              <rect x="24" y="2" width="10" height="10" fill="#054A50" />
              <rect x="26" y="4" width="6" height="6" fill="#FFFFFF" />
              <rect x="28" y="6" width="2" height="2" fill="#054A50" />
              <rect x="2" y="24" width="10" height="10" fill="#054A50" />
              <rect x="4" y="26" width="6" height="6" fill="#FFFFFF" />
              <rect x="6" y="28" width="2" height="2" fill="#054A50" />
              <rect x="15" y="4" width="4" height="4" fill="#054A50" />
              <rect x="16" y="14" width="6" height="6" fill="#054A50" />
              <rect x="25" y="16" width="5" height="5" fill="#054A50" />
              <rect x="15" y="25" width="6" height="6" fill="#054A50" />
              <rect x="26" y="26" width="7" height="7" fill="#054A50" />
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}
