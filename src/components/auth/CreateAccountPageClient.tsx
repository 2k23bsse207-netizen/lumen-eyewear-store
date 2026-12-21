'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
} from 'lucide-react';
import { ApiClientError } from '@/lib/api/client';
import { resolvePostLoginRedirect } from '@/lib/authRedirect';
import { useAuth } from '@/context/AuthContext';
import { AuthLayout } from '@/components/auth/AuthLayout';

const MIN_PASSWORD_LENGTH = 10;

export function CreateAccountPageClient() {
  const router = useRouter();
  const { createAccount, authRedirectPath, setAuthRedirectPath } = useAuth();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const meetsPasswordLength = password.trim().length >= MIN_PASSWORD_LENGTH;

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key] && !prev.form) return prev;
      const next = { ...prev };
      delete next[key];
      delete next.form;
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors: Record<string, string> = {};
    if (!firstName.trim()) nextErrors.firstName = 'First name is required.';
    if (!lastName.trim()) nextErrors.lastName = 'Last name is required.';
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (password.trim().length < MIN_PASSWORD_LENGTH) {
      nextErrors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setErrors({});
    try {
      await createAccount({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
      });
      const dest = resolvePostLoginRedirect({
        role: 'customer',
        requestedPath: authRedirectPath,
      });
      setAuthRedirectPath(null);
      router.replace(dest);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 409) {
          setErrors({ email: err.message });
        } else {
          setErrors({ form: err.message });
        }
      } else {
        setErrors({
          form: 'Unable to create your account right now. Please try again.',
        });
      }
      setSubmitting(false);
    }
  };

  const inputClass = (errKey: string) =>
    `w-full h-11 rounded-xl border bg-slate-50/40 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:bg-white focus:outline-none focus:ring-3 ${
      errors[errKey]
        ? 'border-rose-400 focus:border-rose-600 focus:ring-rose-500/12'
        : 'border-slate-300/90 hover:border-slate-400 focus:border-[#054A50] focus:ring-[#054A50]/12'
    }`;

  return (
    <AuthLayout
      kicker="Get Started"
      title="Create your account"
      subtitle="Save shipping addresses, wishlist favorites, and track your eyewear orders."
      activeMode="register"
    >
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label
              htmlFor="reg-first"
              className="block text-xs font-semibold text-slate-800"
            >
              First Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="reg-first"
              name="firstName"
              type="text"
              autoComplete="given-name"
              autoFocus
              aria-invalid={Boolean(errors.firstName)}
              aria-describedby={errors.firstName ? 'reg-first-error' : undefined}
              value={firstName}
              onChange={(e) => {
                setFirstName(e.target.value);
                clearError('firstName');
              }}
              placeholder="Alex"
              className={`${inputClass('firstName')} px-3.5`}
            />
            {errors.firstName && (
              <p
                id="reg-first-error"
                role="alert"
                className="flex items-center gap-1.5 text-xs text-rose-600 pt-0.5"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errors.firstName}</span>
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-last"
              className="block text-xs font-semibold text-slate-800"
            >
              Last Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="reg-last"
              name="lastName"
              type="text"
              autoComplete="family-name"
              aria-invalid={Boolean(errors.lastName)}
              aria-describedby={errors.lastName ? 'reg-last-error' : undefined}
              value={lastName}
              onChange={(e) => {
                setLastName(e.target.value);
                clearError('lastName');
              }}
              placeholder="Morgan"
              className={`${inputClass('lastName')} px-3.5`}
            />
            {errors.lastName && (
              <p
                id="reg-last-error"
                role="alert"
                className="flex items-center gap-1.5 text-xs text-rose-600 pt-0.5"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errors.lastName}</span>
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="reg-email"
            className="block text-xs font-semibold text-slate-800"
          >
            Email Address <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-email"
              name="email"
              type="email"
              autoComplete="email"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'reg-email-error' : undefined}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearError('email');
              }}
              placeholder="alex@example.com"
              className={`${inputClass('email')} pl-10 pr-3.5`}
            />
          </div>
          {errors.email && (
            <p
              id="reg-email-error"
              role="alert"
              className="flex items-center gap-1.5 text-xs text-rose-600 pt-0.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errors.email}</span>
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="reg-phone"
            className="block text-xs font-semibold text-slate-800"
          >
            Phone Number <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <div className="relative">
            <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(555) 234-5678"
              className={`${inputClass('phone')} pl-10 pr-3.5`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label
              htmlFor="reg-password"
              className="block text-xs font-semibold text-slate-800"
            >
              Password <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={
                  errors.password ? 'reg-password-error' : 'reg-password-hint'
                }
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearError('password');
                }}
                placeholder="10+ characters"
                className={`${inputClass('password')} pl-10 pr-11`}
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
            {errors.password ? (
              <p
                id="reg-password-error"
                role="alert"
                className="flex items-center gap-1.5 text-xs text-rose-600 pt-0.5"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errors.password}</span>
              </p>
            ) : (
              <p
                id="reg-password-hint"
                className={`flex items-center gap-1 text-[11px] pt-0.5 transition-colors ${
                  meetsPasswordLength ? 'text-[#054A50] font-medium' : 'text-slate-500'
                }`}
              >
                <Check
                  className={`w-3 h-3 shrink-0 ${
                    meetsPasswordLength ? 'opacity-100' : 'opacity-40'
                  }`}
                />
                <span>At least {MIN_PASSWORD_LENGTH} characters</span>
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-confirm"
              className="block text-xs font-semibold text-slate-800"
            >
              Confirm Password <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-confirm"
                name="confirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                aria-invalid={Boolean(errors.confirmPassword)}
                aria-describedby={errors.confirmPassword ? 'reg-confirm-error' : undefined}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  clearError('confirmPassword');
                }}
                placeholder="Re-enter password"
                className={`${inputClass('confirmPassword')} pl-10 pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((visible) => !visible)}
                aria-label={
                  showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                }
                aria-pressed={showConfirmPassword}
                className="w-8 h-8 rounded-lg flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                {showConfirmPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
            {errors.confirmPassword && (
              <p
                id="reg-confirm-error"
                role="alert"
                className="flex items-center gap-1.5 text-xs text-rose-600 pt-0.5"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errors.confirmPassword}</span>
              </p>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 mt-2 rounded-xl bg-[#054A50] text-white text-sm font-semibold hover:bg-[#03373C] active:bg-[#022A2E] disabled:opacity-65 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Creating Account...</span>
            </>
          ) : (
            <>
              <span>Create Account</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      <div className="pt-4 border-t border-slate-100 text-center text-xs text-slate-600">
        Already have an account?{' '}
        <Link
          href="/login"
          className="font-semibold text-[#054A50] hover:text-[#03373C] hover:underline whitespace-nowrap"
        >
          Sign in
        </Link>
      </div>
    </AuthLayout>
  );
}
