'use client';

import Link from 'next/link';
import { ArrowLeft, Info } from 'lucide-react';
import { AuthLayout } from '@/components/auth/AuthLayout';

export function ForgotPasswordPageClient() {
  return (
    <AuthLayout
      kicker="Account Recovery"
      title="Password Reset"
      subtitle="Email-based password recovery is not yet available."
    >
      <div
        role="status"
        className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-4 flex items-start gap-3 text-xs text-amber-950"
      >
        <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1.5">
          <p className="font-bold text-amber-950">
            Email password reset is not yet available
          </p>
          <p className="text-amber-900 leading-relaxed">
            Automated password recovery links are deferred until transactional email verification is configured. If you are already signed in, you can change your password anytime from Account Settings.
          </p>
        </div>
      </div>

      <div className="space-y-2.5 pt-1">
        <Link
          href="/login"
          className="w-full h-11 rounded-xl bg-[#054A50] text-white text-sm font-semibold hover:bg-[#03373C] transition-colors flex items-center justify-center"
        >
          Return to Sign In
        </Link>
        <Link
          href="/register"
          className="w-full h-11 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors flex items-center justify-center"
        >
          Create a New Account
        </Link>
      </div>

      <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-600">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 font-bold text-[#054A50] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Sign In</span>
        </Link>
        <Link
          href="/account/settings"
          className="font-semibold text-gray-700 hover:text-[#054A50] hover:underline"
        >
          Account Settings
        </Link>
      </div>
    </AuthLayout>
  );
}
