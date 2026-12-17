'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, Glasses, RotateCcw } from 'lucide-react';

interface StorefrontErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Server-component failure boundary (Phase 2): catalog/PDP/collection Mongo
 * reads surface here instead of silently rendering static fallback data.
 * The raw error is logged, never rendered — messages can embed internals.
 */
export default function StorefrontError({ error, reset }: StorefrontErrorProps) {
  useEffect(() => {
    console.error('[storefront] page render failed:', error);
  }, [error]);

  return (
    <section className="max-w-[780px] mx-auto px-4 py-16 sm:py-24 text-center">
      <div className="w-16 h-16 rounded-2xl bg-[#FDECEC] text-[#8A1F1F] flex items-center justify-center mx-auto mb-5">
        <Glasses className="w-8 h-8" />
      </div>

      <p className="text-xs font-bold uppercase tracking-widest text-[#8A1F1F]">
        Something Went Wrong
      </p>
      <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-gray-950 mt-2 text-balance">
        We couldn&apos;t load this page
      </h1>
      <p className="text-sm text-gray-600 mt-3 max-w-md mx-auto">
        A temporary problem prevented this page from loading. Your cart and saved
        items are safe — try again in a moment.
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Try Again</span>
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full border border-gray-300 bg-white text-xs font-bold text-gray-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Homepage</span>
        </Link>
      </div>
    </section>
  );
}
