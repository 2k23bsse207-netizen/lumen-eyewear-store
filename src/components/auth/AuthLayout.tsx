import { ReactNode, useState } from 'react';
import { ArrowLeft, Glasses } from 'lucide-react';
import authEditorialImg from '../../assets/images/lumen_auth_eyewear_editorial_1797076362279.jpg';
import { EyewearFrameSVG } from '../ui/EyewearFrameSVG';

interface AuthLayoutProps {
  kicker: string;
  title: string;
  subtitle: string;
  onBackToStore: () => void;
  children: ReactNode;
}

export function AuthLayout({
  kicker,
  title,
  subtitle,
  onBackToStore,
  children,
}: AuthLayoutProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F8F9] text-gray-900">
      {/* Minimal Authentication-Specific Header */}
      <header className="bg-white border-b border-gray-200/80">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onBackToStore();
            }}
            className="inline-flex items-center gap-2.5 text-[#054A50] whitespace-nowrap shrink-0 group"
          >
            <span className="w-8 h-8 rounded-lg bg-[#E3F2F6] flex items-center justify-center text-[#054A50] group-hover:bg-[#CBE6EE] transition-colors">
              <Glasses className="w-4 h-4" />
            </span>
            <span className="font-display font-extrabold text-xl tracking-[0.12em]">
              LUMEN
            </span>
          </a>

          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:border-[#054A50] hover:text-[#054A50] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Store</span>
          </button>
        </div>
      </header>

      {/* Main Split-Screen Auth Canvas */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 lg:py-12">
        <div className="w-full max-w-[1040px] grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Desktop Eyewear Showcase Column */}
          <aside className="hidden lg:flex lg:col-span-5 relative rounded-2xl overflow-hidden border border-gray-200 bg-[#054A50] min-h-[560px]">
            {!imageError ? (
              <img
                src={authEditorialImg}
                alt="Customer wearing tortoise-shell Lumen prescription eyeglasses in natural daylight"
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#054A50] via-[#075C63] to-[#03373C] flex items-center justify-center p-10">
                <div className="w-full max-w-[260px] bg-white/95 rounded-2xl p-6 shadow-md">
                  <EyewearFrameSVG
                    shape="round"
                    swatch={{
                      id: 'auth-fallback',
                      name: 'Classic Tortoise',
                      hex: '#6F411E',
                      secondaryHex: '#B87C44',
                      pattern: 'tortoise',
                    }}
                    lensType="clear"
                    variant="front"
                  />
                </div>
              </div>
            )}

            <div
              className="absolute inset-0 bg-gradient-to-t from-[#032B2F]/95 via-[#032B2F]/35 to-transparent flex flex-col justify-end p-7 text-white"
              aria-hidden="false"
            >
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#CBE6EE]">
                Lumen Optical Studio
              </p>
              <h2 className="font-display font-extrabold text-2xl leading-snug mt-1.5 text-balance">
                Custom eyewear built around your prescription.
              </h2>
              <p className="text-xs text-white/85 mt-2 leading-relaxed">
                Track lens crafting updates, save shipping addresses, and reorder favorite frames with one account.
              </p>
              <div className="mt-4 pt-4 border-t border-white/15 flex items-center gap-2 text-[11px] text-[#E3F2F6]">
                <span>Single Vision</span>
                <span aria-hidden="true">·</span>
                <span>Progressives</span>
                <span aria-hidden="true">·</span>
                <span>Blue Light</span>
              </div>
            </div>
          </aside>

          {/* Centered Form Card Column */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="w-full max-w-[500px] mx-auto rounded-2xl border border-gray-200 bg-white p-6 sm:p-9 space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#054A50]">
                  {kicker}
                </p>
                <h1 className="font-display font-extrabold text-2xl sm:text-[28px] text-gray-950 tracking-tight">
                  {title}
                </h1>
                <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
                  {subtitle}
                </p>
              </div>

              {children}
            </div>
          </div>
        </div>
      </main>

      {/* Quiet Auth Legal Footer Line */}
      <footer className="py-5 px-4 text-center text-[11px] text-gray-500">
        Lumen Eyewear · Frontend Demo Authentication Environment
      </footer>
    </div>
  );
}
