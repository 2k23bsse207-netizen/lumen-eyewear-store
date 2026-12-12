import { useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Info,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { DEMO_DEFAULT_USER } from '../../lib/demoAuth';
import { AuthLayout } from '../../components/auth/AuthLayout';

interface SignInPageProps {
  noticeMessage?: string | null;
  onSignIn: (email: string, password: string) => void;
  onQuickDemoSignIn: () => void;
  onNavigateRegister: () => void;
  onNavigateForgotPassword: () => void;
  onNavigateAdminLogin?: () => void;
  onNavigateHome: () => void;
}

export function SignInPage({
  noticeMessage,
  onSignIn,
  onQuickDemoSignIn,
  onNavigateRegister,
  onNavigateForgotPassword,
  onNavigateAdminLogin,
  onNavigateHome,
}: SignInPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors: { email?: string; password?: string } = {};
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (password.trim().length < 6) {
      nextErrors.password = 'Enter a password of at least 6 characters.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    window.setTimeout(() => {
      setSubmitting(false);
      onSignIn(email, password);
    }, 320);
  };

  return (
    <AuthLayout
      kicker="Customer Account"
      title="Sign in to Lumen"
      subtitle="Access your saved profile, order history, addresses, and wishlist."
      onBackToStore={onNavigateHome}
    >
      {/* Clear Demo Boundary Notice */}
      <div className="rounded-xl border border-sky-200 bg-sky-50/90 px-3.5 py-3 flex items-start gap-2.5 text-xs text-slate-800">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-slate-950">Frontend Demo Authentication</p>
          <p className="mt-0.5 text-slate-700 leading-relaxed">
            This sign-in flow runs locally in your browser. Real authentication will connect to the backend later.
          </p>
        </div>
      </div>

      {noticeMessage && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
          {noticeMessage}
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
              if (errors.email) setErrors((p) => ({ ...p, email: undefined }));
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
            <button
              type="button"
              onClick={onNavigateForgotPassword}
              className="text-xs font-semibold text-[#054A50] hover:underline cursor-pointer"
            >
              Forgot password?
            </button>
          </div>
          <div className="relative">
            <input
              id="signin-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) setErrors((p) => ({ ...p, password: undefined }));
              }}
              placeholder="Enter any 6+ characters"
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

      <div className="relative flex items-center">
        <div className="flex-1 border-t border-gray-200" />
        <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
          Or try instant demo
        </span>
        <div className="flex-1 border-t border-gray-200" />
      </div>

      <button
        type="button"
        onClick={onQuickDemoSignIn}
        className="w-full py-2.5 px-4 rounded-full border border-[#054A50]/30 bg-[#F2F9FA] text-[#054A50] text-xs font-bold hover:bg-[#E3F2F6] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>
          Continue as Demo Customer ({DEMO_DEFAULT_USER.firstName} {DEMO_DEFAULT_USER.lastName})
        </span>
      </button>

      <div className="pt-3 border-t border-gray-100 space-y-2 text-center text-xs text-gray-600">
        <div>
          New to Lumen?{' '}
          <button
            type="button"
            onClick={onNavigateRegister}
            className="font-bold text-[#054A50] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Create an Account</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
        {onNavigateAdminLogin && (
          <div className="pt-1">
            <button
              type="button"
              onClick={onNavigateAdminLogin}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-gray-500 hover:text-[#054A50] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#054A50]" />
              <span>Store team? Open Admin Portal</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
