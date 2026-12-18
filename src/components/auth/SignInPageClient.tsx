'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/context/AuthContext';
import { AuthLayout } from '@/components/auth/AuthLayout';

export function SignInPageClient() {
  const router = useRouter();
  const { signIn, authRedirectPath, setAuthRedirectPath } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{
    email?: string;
    password?: string;
    form?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);

  const noticeMessage = authRedirectPath
    ? 'Please sign in with your account to view your saved account pages.'
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors: { email?: string; password?: string } = {};
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!password) {
      nextErrors.password = 'Enter your password.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setErrors({});
    try {
      await signIn(email.trim(), password);
      const dest = authRedirectPath || '/account';
      setAuthRedirectPath(null);
      router.push(dest);
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to sign in right now. Please try again.';
      setErrors({ form: message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      kicker="Customer Account"
      title="Sign in to Lumen"
      subtitle="Access your saved profile, order history, addresses, and wishlist."
    >
      {noticeMessage && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
          {noticeMessage}
        </div>
      )}

      {errors.form && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
        >
          {errors.form}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="signin-email"
            className="block text-xs font-semibold text-gray-800 mb-1.5"
          >
            Email Address
          </label>
          <input
            id="signin-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.email || errors.form) {
                setErrors((p) => ({ ...p, email: undefined, form: undefined }));
              }
            }}
            placeholder="you@example.com"
            className={`w-full h-11 px-3.5 rounded-lg border text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 transition-colors ${
              errors.email
                ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/15'
                : 'border-gray-300 focus:border-[#054A50] focus:ring-[#054A50]/15'
            }`}
          />
          {errors.email && (
            <p className="text-xs text-rose-600 mt-1">{errors.email}</p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="signin-password"
              className="block text-xs font-semibold text-gray-800"
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-[#054A50] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="signin-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password || errors.form) {
                  setErrors((p) => ({ ...p, password: undefined, form: undefined }));
                }
              }}
              placeholder="Enter your password"
              className={`w-full h-11 pl-3.5 pr-10 rounded-lg border text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 transition-colors ${
                errors.password
                  ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/15'
                  : 'border-gray-300 focus:border-[#054A50] focus:ring-[#054A50]/15'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {errors.password && (
            <p className="text-xs text-rose-600 mt-1">{errors.password}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-full bg-[#054A50] text-white text-sm font-bold hover:bg-[#03373C] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <Lock className="w-4 h-4" />
          <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
        </button>
      </form>

      <div className="pt-3 border-t border-gray-100 space-y-2 text-center text-xs text-gray-600">
        <div>
          New to Lumen?{' '}
          <Link
            href="/register"
            className="font-bold text-[#054A50] hover:underline inline-flex items-center gap-1"
          >
            <span>Create an Account</span>
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
        <div className="pt-1">
          <Link
            href="/admin/login"
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-gray-500 hover:text-[#054A50] transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#054A50]" />
            <span>Store team? Open Admin Portal</span>
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
