'use client';

import { ReactNode, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Glasses } from 'lucide-react';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';

interface AuthLayoutProps {
  kicker: string;
  title: string;
  subtitle: string;
  activeMode?: 'login' | 'register';
  children: ReactNode;
}

export function AuthLayout({
  kicker,
  title,
  subtitle,
  activeMode,
  children,
}: AuthLayoutProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F9FA] text-slate-900">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200/80">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-[#054A50] whitespace-nowrap shrink-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#054A50]/40 rounded-lg"
          >
            <span className="w-9 h-9 rounded-xl bg-[#E3F2F6] flex items-center justify-center text-[#054A50] group-hover:bg-[#CDE5EC] transition-colors">
              <Glasses className="w-[18px] h-[18px]" strokeWidth={2.1} />
            </span>
            <span className="font-display font-extrabold text-[19px] tracking-[0.14em]">
              LUMEN
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-[#054A50] hover:text-[#054A50] hover:bg-[#F5F9FA] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span>Back to Store</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-8 sm:py-10 lg:py-12">
        <div className="w-full max-w-[1060px] grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden bg-white border border-slate-200/90 shadow-[0_24px_60px_-34px_rgba(5,74,80,0.28)]">
          {/* Desktop Editorial Optical Panel */}
          <aside className="hidden lg:flex lg:col-span-5 relative min-h-[600px] bg-[#054A50]">
            {!imageError ? (
              <Image
                src="/images/lumen_auth_eyewear_editorial_1797076362279.webp"
                alt="Customer wearing tortoise-shell Lumen prescription eyeglasses in natural daylight"
                fill
                priority
                sizes="(max-width: 1024px) 0px, 440px"
                onError={() => setImageError(true)}
                className="object-cover object-center"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#054A50] via-[#075F67] to-[#033237] flex items-center justify-center p-10">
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

            <div className="absolute inset-0 bg-gradient-to-t from-[#03292D]/95 via-[#03292D]/40 to-[#054A50]/20 flex flex-col justify-between p-8 text-white">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#E3F2F6]/90">
                  Optical Studio
                </span>
              </div>

              <div className="space-y-4">
                <div className="space-y-2.5">
                  <h2 className="font-display font-bold text-[28px] leading-[1.15] tracking-tight text-balance">
                    Precision eyewear crafted for everyday clarity.
                  </h2>
                  <p className="text-[13px] text-[#E3F2F6]/85 leading-relaxed max-w-[320px]">
                    Manage saved frames, prescription preferences, delivery addresses, and order updates in one place.
                  </p>
                </div>

                <div className="pt-5 border-t border-white/15 grid grid-cols-3 gap-3 text-[11px] text-[#E3F2F6]">
                  <div>
                    <p className="font-semibold text-white">Single Vision</p>
                    <p className="text-[#CBE6EE]/80 mt-0.5">Custom RX</p>
                  </div>
                  <div>
                    <p className="font-semibold text-white">Progressives</p>
                    <p className="text-[#CBE6EE]/80 mt-0.5">Multi-focus</p>
                  </div>
                  <div>
                    <p className="font-semibold text-white">Blue Light</p>
                    <p className="text-[#CBE6EE]/80 mt-0.5">Screen shield</p>
                  </div>
                </div>
              </div>
            </div>
          </aside>

          {/* Form Surface Column */}
          <div className="lg:col-span-7 flex flex-col justify-center bg-white px-5 py-7 sm:px-10 sm:py-10 lg:px-12 lg:py-12">
            <div className="w-full max-w-[440px] mx-auto space-y-6">
              {activeMode && (
                <nav
                  aria-label="Authentication mode"
                  className="grid grid-cols-2 p-1 rounded-xl bg-[#F0F5F7] border border-slate-200/70"
                >
                  <Link
                    href="/login"
                    aria-current={activeMode === 'login' ? 'page' : undefined}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold text-center whitespace-nowrap transition-all ${
                      activeMode === 'login'
                        ? 'bg-white text-[#054A50] shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                        : 'text-slate-600 hover:text-[#054A50]'
                    }`}
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/register"
                    aria-current={activeMode === 'register' ? 'page' : undefined}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold text-center whitespace-nowrap transition-all ${
                      activeMode === 'register'
                        ? 'bg-white text-[#054A50] shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                        : 'text-slate-600 hover:text-[#054A50]'
                    }`}
                  >
                    Create Account
                  </Link>
                </nav>
              )}

              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#054A50]">
                  {kicker}
                </p>
                <h1 className="font-display font-bold text-[26px] sm:text-[30px] leading-tight text-slate-950 tracking-tight text-balance">
                  {title}
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {subtitle}
                </p>
              </div>

              {children}
            </div>
          </div>
        </div>
      </main>

      <footer className="py-5 px-4 text-center text-xs text-slate-500">
        Lumen Eyewear · Prescription Eyewear Studio
      </footer>
    </div>
  );
}
