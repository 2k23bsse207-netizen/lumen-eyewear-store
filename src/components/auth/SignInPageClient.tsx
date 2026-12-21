'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
} from 'lucide-react';
import { ApiClientError } from '@/lib/api/client';
import { resolvePostLoginRedirect } from '@/lib/authRedirect';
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
    ? 'Sign in to continue to the page you requested.'
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim();
    const nextErrors: { email?: string; password?: string } = {};
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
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
      const result = await signIn(trimmedEmail, password);
      const dest = resolvePostLoginRedirect({
        role: result.role,
        serverRedirectTo: result.redirectTo,
        requestedPath: authRedirectPath,
      });
      setAuthRedirectPath(null);
      router.replace(dest);
      router.refresh();
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to sign in right now. Please try again.';
      setErrors({ form: message });
      setSubmitting(false);
    }
  };

  const inputBaseClass = (hasError: boolean) =>
    `w-full h-11 rounded-xl border bg-slate-50/40 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:bg-white focus:outline-none focus:ring-3 ${
      hasError
        ? 'border-rose-400 focus:border-rose-600 focus:ring-rose-500/12'
        : 'border-slate-300/90 hover:border-slate-400 focus:border-[#054A50] focus:ring-[#054A50]/12'
    }`;

  return (
    <AuthLayout
      kicker="Welcome Back"
      title="Sign in to Lumen"
      subtitle="Access your orders, saved frames, addresses, and account settings."
      activeMode="login"
    >
      {noticeMessage && (
        <div
          role="status"
          className="rounded-xl border border-[#CBE6EE] bg-[#E3F2F6]/70 px-3.5 py-2.5 text-xs font-medium text-[#054A50]"
        >
          {noticeMessage}
        </div>
      )}

      {errors.form && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-3 flex items-start gap-2.5 text-xs font-medium text-rose-800"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{errors.form}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="signin-email"
            className="block text-xs font-semibold text-slate-800"
          >
            Email Address
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="signin-email"
              name="email"
              type="email"
              autoComplete="email"
              autoFocus
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'signin-email-error' : undefined}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email || errors.form) {
                  setErrors((prev) => ({
                    ...prev,
                    email: undefined,
                    form: undefined,
                  }));
                }
              }}
              placeholder="you@example.com"
              className={`${inputBaseClass(Boolean(errors.email))} pl-10 pr-3.5`}
            />
          </div>
          {errors.email && (
            <p
              id="signin-email-error"
              role="alert"
              className="flex items-center gap-1.5 text-xs text-rose-600 pt-0.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errors.email}</span>
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="signin-password"
              className="block text-xs font-semibold text-slate-800"
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-[#054A50] hover:text-[#03373C] hover:underline whitespace-nowrap"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="signin-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'signin-password-error' : undefined}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password || errors.form) {
                  setErrors((prev) => ({
                    ...prev,
                    password: undefined,
                    form: undefined,
                  }));
                }
              }}
              placeholder="Enter your password"
              className={`${inputBaseClass(Boolean(errors.password))} pl-10 pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="w-8 h-8 rounded-lg flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {errors.password && (
            <p
              id="signin-password-error"
              role="alert"
              className="flex items-center gap-1.5 text-xs text-rose-600 pt-0.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errors.password}</span>
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 mt-2 rounded-xl bg-[#054A50] text-white text-sm font-semibold hover:bg-[#03373C] active:bg-[#022A2E] disabled:opacity-65 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Signing In...</span>
            </>
          ) : (
            <>
              <span>Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      <div className="pt-4 border-t border-slate-100 text-center text-xs text-slate-600">
        New to Lumen?{' '}
        <Link
          href="/register"
          className="font-semibold text-[#054A50] hover:text-[#03373C] hover:underline whitespace-nowrap"
        >
          Create an account
        </Link>
      </div>
    </AuthLayout>
  );
}
