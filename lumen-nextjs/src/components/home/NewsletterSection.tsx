'use client';

import { FormEvent, useState } from 'react';
import { CheckCircle2, Facebook, Instagram, Share2, Youtube } from 'lucide-react';

export function NewsletterSection() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) return;
    setSubmitted(true);
  };

  return (
    <section className="bg-white py-10 sm:py-12 border-t border-gray-100">
      <div className="max-w-[600px] mx-auto px-4 text-center">
        <h2 className="font-display font-bold text-xl sm:text-2xl text-gray-950">
          Take 20% Off Your First Order
        </h2>
        <p className="text-xs sm:text-sm text-gray-600 mt-1.5">
          Sign up for exclusive offers, early frame drops, and eyewear styling tips.
        </p>

        {submitted ? (
          <div className="mt-5 inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#E3F2F6] text-[#054A50] text-sm font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Welcome! Use code FIRST20 at checkout for 20% off.</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 flex flex-col sm:flex-row gap-2 max-w-[460px] mx-auto">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              aria-label="Email address for 20% off first order"
              className="flex-1 h-10 px-4 rounded-md border border-gray-300 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15"
            />
            <button
              type="submit"
              className="h-10 px-5 rounded-md bg-gray-950 text-white text-xs font-bold tracking-wider uppercase hover:bg-gray-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              UNLOCK 20% OFF
            </button>
          </form>
        )}

        <p className="mt-3 text-[11px] text-gray-500">
          Valid on your first order. By signing up, you agree to receive promotional emails and accept our{' '}
          <a href="#privacy" onClick={(e) => e.preventDefault()} className="underline hover:text-gray-800">
            Privacy Policy
          </a>
          .
        </p>

        <div className="mt-7 flex items-center justify-center gap-4 text-xs text-[#054A50] font-semibold">
          <span>Socialize with us</span>
          <div className="flex items-center gap-3 text-gray-700">
            <a href="#facebook" onClick={(e) => e.preventDefault()} aria-label="Facebook" className="hover:text-[#054A50] transition-colors">
              <Facebook className="w-4 h-4" />
            </a>
            <a href="#instagram" onClick={(e) => e.preventDefault()} aria-label="Instagram" className="hover:text-[#054A50] transition-colors">
              <Instagram className="w-4 h-4" />
            </a>
            <a href="#youtube" onClick={(e) => e.preventDefault()} aria-label="YouTube" className="hover:text-[#054A50] transition-colors">
              <Youtube className="w-4 h-4" />
            </a>
            <a href="#share" onClick={(e) => e.preventDefault()} aria-label="Share" className="hover:text-[#054A50] transition-colors">
              <Share2 className="w-4 h-4" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
