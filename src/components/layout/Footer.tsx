'use client';

import { memo } from 'react';
import Link from 'next/link';
import { Mail, MessageSquare, Phone } from 'lucide-react';
import { FOOTER_COLUMNS } from '@/data/catalog';
import { appConfig } from '@/config/env';

interface FooterProps {
  onSelectLink: (label: string) => void;
}

function getCollectionHrefForFooterLabel(label: string): string | null {
  const lower = label.toLowerCase();
  if (lower.includes('friends & family')) return '/collections/friends-and-family-sale';
  if (lower.includes('sale') || lower.includes('deal')) return '/collections/on-sale';
  if (lower.includes('sunglass')) return '/collections/sunglasses';
  if (lower.includes("women's glass")) return '/collections/womens-fall-winter';
  if (lower.includes("men's glass")) return '/collections/mens-fall-winter';
  if (lower.includes('eyeglass')) return '/collections/eyeglasses';
  if (lower.includes('blue light')) return '/collections/bluelight';
  if (lower.includes('sport')) return '/collections/sports';
  if (lower.includes('round')) return '/collections/round';
  if (lower.includes('square')) return '/collections/square';
  if (lower.includes('cat-eye')) return '/collections/cat-eye';
  if (lower.includes('aviator')) return '/collections/aviator';
  if (lower.includes('browline')) return '/collections/browline';
  if (lower.includes('oversized')) return '/collections/oversized';
  if (lower.includes('holiday best')) return '/collections/holiday-best-sellers';
  if (lower.includes('bling')) return '/collections/bling-collection';
  if (lower.includes('eco-friendly')) return '/collections/eco-friendly';
  if (lower.includes('fall/winter')) return '/collections/trending-now';
  return null;
}

function MiniUsFlag() {
  return (
    <svg
      className="w-4 h-3 rounded-[2px] border border-gray-200 shrink-0"
      viewBox="0 0 24 16"
      aria-hidden="true"
    >
      <rect width="24" height="16" fill="#FFFFFF" />
      <rect width="24" height="2.3" y="0" fill="#B22234" />
      <rect width="24" height="2.3" y="4.6" fill="#B22234" />
      <rect width="24" height="2.3" y="9.2" fill="#B22234" />
      <rect width="24" height="2.3" y="13.7" fill="#B22234" />
      <rect width="10.5" height="8.8" fill="#3C3B6E" />
    </svg>
  );
}

export const Footer = memo(function Footer({ onSelectLink }: FooterProps) {
  return (
    <footer className="bg-white border-t border-gray-200 text-gray-700 pt-10 pb-8">
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pb-8 border-b border-gray-200 text-xs">
          <div>
            <h2 className="font-bold text-gray-950 mb-3">Frequently Asked Questions</h2>
            <div className="grid grid-cols-3 gap-3 text-[#054A50]">
              <div className="space-y-2">
                <button type="button" onClick={() => onSelectLink('Virtual Try-On')} className="block hover:underline cursor-pointer text-left">
                  Virtual Try-On
                </button>
                <button type="button" onClick={() => onSelectLink('Shipping')} className="block hover:underline cursor-pointer text-left">
                  Shipping
                </button>
              </div>
              <div className="space-y-2">
                <button type="button" onClick={() => onSelectLink('Returns')} className="block hover:underline cursor-pointer text-left">
                  Returns
                </button>
                <button type="button" onClick={() => onSelectLink('Prescriptions')} className="block hover:underline cursor-pointer text-left">
                  Prescriptions
                </button>
                <button type="button" onClick={() => onSelectLink('Size Guide')} className="block hover:underline cursor-pointer text-left">
                  Size Guide
                </button>
              </div>
              <div>
                <button type="button" onClick={() => onSelectLink('All FAQs')} className="block hover:underline cursor-pointer text-left">
                  View All
                </button>
              </div>
            </div>
          </div>

          <div>
            <h2 className="font-bold text-gray-950 mb-3">Customer Service</h2>
            <div className="space-y-2 text-[#054A50]">
              <button type="button" onClick={() => onSelectLink('Track My Order')} className="block hover:underline cursor-pointer text-left">
                Track My Order
              </button>
              <button type="button" onClick={() => onSelectLink('Return Information')} className="block hover:underline cursor-pointer text-left">
                Return Information
              </button>
              <button type="button" onClick={() => onSelectLink('Fit & Measurements')} className="block hover:underline cursor-pointer text-left">
                Fit &amp; Measurements
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-bold text-gray-950">Customer Service Hours</h2>
              <button
                type="button"
                onClick={() => onSelectLink('Need More Help')}
                className="text-[#054A50] underline hover:text-gray-950 cursor-pointer"
              >
                Need More Help?
              </button>
            </div>
            <div className="space-y-1.5 text-gray-600">
              <p className="text-gray-800 font-medium">
                Optical specialists available 5:00 AM – 9:00 PM PT daily.
              </p>
              <p className="flex items-center gap-1.5 text-[#054A50]">
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <button type="button" onClick={() => onSelectLink('Live Chat')} className="hover:underline cursor-pointer">
                  Live Chat Support
                </button>
              </p>
              <p className="flex items-center gap-1.5 text-[#054A50]">
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                <button type="button" onClick={() => onSelectLink('Email Us')} className="hover:underline cursor-pointer">
                  {appConfig.supportEmail}
                </button>
              </p>
              <p className="flex items-center gap-1.5 text-gray-900 font-medium tabular-nums">
                <Phone className="w-3.5 h-3.5 text-[#054A50]" aria-hidden="true" />
                <span>{appConfig.supportPhone}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-8 py-10 text-xs">
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="font-display font-bold text-[11px] tracking-wider uppercase text-gray-950 mb-3">
                {col.title}
              </h3>
              <ul className="space-y-2 text-[#054A50]">
                {col.links.map((link) => {
                  const href = getCollectionHrefForFooterLabel(link);
                  return (
                    <li key={link}>
                      {href ? (
                        <Link href={href} className="hover:underline text-left">
                          {link}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectLink(link)}
                          className="hover:underline text-left cursor-pointer"
                        >
                          {link}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className="pt-6 border-t border-gray-200 flex flex-col items-center gap-3 text-[11px] text-gray-500 text-center">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-medium text-gray-700">
              <MiniUsFlag />
              United States
            </span>
            <span aria-hidden="true">·</span>
            <span>© 2026 Lumen Eyewear, Inc. All rights reserved.</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 text-[#054A50]">
            {['Terms of Use', 'Privacy Policy', 'Your Privacy Choices', 'Accessibility', 'Site Map'].map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => onSelectLink(item)}
                className="hover:underline cursor-pointer"
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
});
