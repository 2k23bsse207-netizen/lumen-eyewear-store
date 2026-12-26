import Link from 'next/link';
import { ArrowLeft, Glasses } from 'lucide-react';

export default function CampaignNotFound() {
  return (
    <section className="max-w-[780px] mx-auto px-4 py-16 sm:py-24 text-center">
      <div className="w-16 h-16 rounded-2xl bg-[#E3F2F6] text-[#054A50] flex items-center justify-center mx-auto mb-5">
        <Glasses className="w-8 h-8" />
      </div>
      <p className="text-xs font-bold uppercase tracking-widest text-[#054A50]">
        404 · Campaign Unavailable
      </p>
      <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-gray-950 mt-2">
        This campaign isn&apos;t active right now
      </h1>
      <p className="text-sm text-gray-600 mt-3 max-w-md mx-auto">
        It may have ended, been paused, or the link may be out of date. Explore our
        current frames and collections below.
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Homepage</span>
        </Link>
        <Link
          href="/collections/all-frames"
          className="px-4 py-2 rounded-full border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:border-[#054A50] hover:text-[#054A50]"
        >
          Browse All Frames
        </Link>
        <Link
          href="/collections/best-sellers"
          className="px-4 py-2 rounded-full border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:border-[#054A50] hover:text-[#054A50]"
        >
          Best Sellers
        </Link>
      </div>
    </section>
  );
}
