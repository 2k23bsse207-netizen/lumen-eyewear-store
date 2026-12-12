import { Award, Mail, MessageSquare, Phone, ShieldCheck } from 'lucide-react';
import { FOOTER_COLUMNS } from '../../data/catalog';
import { appConfig } from '../../config/env';

interface FooterProps {
  onSelectLink: (label: string) => void;
}

export function Footer({ onSelectLink }: FooterProps) {
  return (
    <footer className="bg-white border-t border-gray-200 text-gray-700 pt-10 pb-8">
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8">
        {/* Top Support & FAQ Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pb-8 border-b border-gray-200 text-xs">
          {/* Column 1: FAQs */}
          <div>
            <h3 className="font-bold text-gray-950 mb-3">Frequently Asked Questions</h3>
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

          {/* Column 2: Customer Service + Award */}
          <div>
            <h3 className="font-bold text-gray-950 mb-3">Customer Service</h3>
            <div className="flex flex-wrap items-start gap-5">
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
              <div className="rounded-lg bg-gradient-to-br from-[#0A2540] to-[#1D3E63] text-white px-4 py-2.5 flex items-center gap-2.5 shadow-sm">
                <Award className="w-6 h-6 text-[#F7D426] shrink-0" />
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    America&apos;s Best
                  </span>
                  <span className="block text-xs font-bold leading-tight">
                    Customer Service 2026
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Column 3: Customer Service Hours */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="font-bold text-gray-950">Customer Service Hours</h3>
              <button
                type="button"
                onClick={() => onSelectLink('Need More Help')}
                className="text-[#054A50] underline hover:text-gray-950 cursor-pointer"
              >
                Need More Help?
              </button>
            </div>
            <div className="space-y-1.5 text-gray-600">
              <p className="text-gray-800 font-medium">Available 24/7 via Chat &amp; Phone</p>
              <p className="flex items-center gap-1.5 text-[#054A50]">
                <MessageSquare className="w-3.5 h-3.5" />
                <button type="button" onClick={() => onSelectLink('Live Chat')} className="hover:underline cursor-pointer">
                  Live Chat Support
                </button>
              </p>
              <p className="flex items-center gap-1.5 text-[#054A50]">
                <Mail className="w-3.5 h-3.5" />
                <button type="button" onClick={() => onSelectLink('Email Us')} className="hover:underline cursor-pointer">
                  {appConfig.supportEmail}
                </button>
              </p>
              <p className="flex items-center gap-1.5 text-gray-900 font-medium tabular-nums">
                <Phone className="w-3.5 h-3.5 text-[#054A50]" />
                <span>{appConfig.supportPhone}</span>
              </p>
              <p className="text-[11px] text-gray-500 pt-1">
                Multilingual optical specialists available 5:00 AM – 9:00 PM PT daily.
              </p>
            </div>
          </div>
        </div>

        {/* Main 6-Column Directory */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-8 py-10 text-xs">
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h4 className="font-display font-bold text-[11px] tracking-wider uppercase text-gray-950 mb-3">
                {col.title}
              </h4>
              <ul className="space-y-2 text-[#054A50]">
                {col.links.map((link) => (
                  <li key={link}>
                    <button
                      type="button"
                      onClick={() => onSelectLink(link)}
                      className="hover:underline text-left cursor-pointer"
                    >
                      {link}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom Copyright & Compliance */}
        <div className="pt-6 border-t border-gray-200 flex flex-col items-center gap-3 text-[11px] text-gray-500 text-center">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-medium text-gray-700">
              <span
                className="w-4 h-3 rounded-[2px] border border-gray-200 inline-block bg-gradient-to-b from-blue-900 via-white to-red-600"
                aria-hidden="true"
              />
              United States
            </span>
            <span>·</span>
            <span>© 2026 Zenni Optical, Inc. All rights reserved.</span>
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
            <button
              type="button"
              onClick={() => onSelectLink('Admin Portal')}
              className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
            >
              <ShieldCheck className="w-3 h-3" />
              <span>Admin Portal</span>
            </button>
          </div>

          <div className="flex items-center justify-center gap-4 pt-1 text-gray-400">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold border border-gray-200 rounded px-2 py-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#054A50]" />
              BBB Accredited A+
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold border border-gray-200 rounded px-2 py-0.5">
              TrustedSite Certified
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
