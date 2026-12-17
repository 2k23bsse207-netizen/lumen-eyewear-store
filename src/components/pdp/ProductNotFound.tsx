'use client';

import Link from 'next/link';
import { ArrowLeft, Glasses } from 'lucide-react';
import { useStoreCatalog } from '@/context/StoreContext';

interface ProductNotFoundProps {
  slug: string;
}

export function ProductNotFound({ slug }: ProductNotFoundProps) {
  // Real API-backed best sellers; hidden while the catalog loads or failed.
  const { liveHolidayBestSellers } = useStoreCatalog();
  const suggestions = liveHolidayBestSellers.slice(0, 4);

  return (
    <section className="max-w-[780px] mx-auto px-4 py-16 sm:py-24 text-center">
      <div className="w-16 h-16 rounded-2xl bg-[#E3F2F6] text-[#054A50] flex items-center justify-center mx-auto mb-5">
        <Glasses className="w-8 h-8" />
      </div>

      <p className="text-xs font-bold uppercase tracking-widest text-[#054A50]">
        404 · Frame Not Found
      </p>
      <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-gray-950 mt-2 text-balance">
        We couldn&apos;t find that frame
      </h1>
      <p className="text-sm text-gray-600 mt-3 max-w-md mx-auto">
        No eyewear matches <span className="font-semibold text-gray-900">&ldquo;{slug}&rdquo;</span>. It may have moved or sold out, but we have plenty of best sellers ready to try on.
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Homepage</span>
        </Link>
      </div>

      {suggestions.length > 0 && (
        <div className="mt-12 pt-8 border-t border-gray-200">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-4">
            Popular Frames You Might Like
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {suggestions.map((item) => (
              <Link
                key={item.id}
                href={`/products/${item.slug}`}
                className="px-4 py-2 rounded-full border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors"
              >
                {item.name} · ${item.price.toFixed(2)}
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
