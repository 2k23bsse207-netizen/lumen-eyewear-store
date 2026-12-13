'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Glasses,
  Info,
  Lock,
  Sparkles,
} from 'lucide-react';
import {
  DEMO_ADMIN_USER,
  demoAdminSignIn,
  demoAdminSignInPreset,
} from '@/lib/adminAuth';
import { useAuth } from '@/context/AuthContext';
import { useAdmin } from '@/context/AdminContext';

export function AdminLoginClient() {
  const router = useRouter();
  const { currentUser: currentCustomer } = useAuth();
  const {
    adminRedirectPath,
    setAdminRedirectPath,
    authenticateAdminSession,
  } = useAdmin();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const result = demoAdminSignIn(email, password);
    if (result.error || !result.session) {
      setError(result.error || 'Unable to sign in.');
      return;
    }

    setSubmitting(true);
    window.setTimeout(() => {
      setSubmitting(false);
      authenticateAdminSession(result.session!);
      const nextRoute = adminRedirectPath && adminRedirectPath !== '/admin/login'
        ? adminRedirectPath
        : '/admin';
      setAdminRedirectPath(null);
      router.push(nextRoute);
    }, 240);
  };

  const handleContinueAsDemoAdmin = () => {
    if (submitting) return;
    setError(null);
    const session = demoAdminSignInPreset();
    authenticateAdminSession(session);
    setAdminRedirectPath(null);
    router.push('/admin');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F8F9] text-slate-900">
      {/* Minimal Admin Gate Header */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-[#054A50] whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-[#054A50] text-white flex items-center justify-center">
              <Glasses className="w-4 h-4" />
            </span>
            <span className="font-display font-extrabold text-lg tracking-[0.12em] text-slate-950">
              LUMEN
            </span>
            <span className="text-xs font-medium text-slate-400">· Admin Portal</span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-[#054A50] hover:text-[#054A50] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Store</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[460px] rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#054A50]">
              Protected Admin Access
            </p>
            <h1 className="font-display font-extrabold text-2xl text-slate-950">
              Sign in to Admin Console
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Manage Lumen frames, inventory, pricing, and customer eyewear orders.
            </p>
          </div>

          {currentCustomer && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 flex items-start gap-2.5 text-xs text-amber-950">
              <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Customer Session Isolated</p>
                <p className="mt-0.5 text-amber-900 leading-relaxed">
                  You are signed in as customer <strong>{currentCustomer.email}</strong>. Ordinary customer accounts cannot access admin pages without separate admin sign-in.
                </p>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-sky-200 bg-sky-50/90 px-3.5 py-3 flex items-start gap-2.5 text-xs text-slate-800">
            <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-slate-950">Demo-Only Admin Authentication</p>
              <p className="mt-0.5 text-slate-700 leading-relaxed">
                Frontend demonstration access only. Server-side role-based authorization will be connected in a future phase.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Admin Email
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={DEMO_ADMIN_USER.email}
                className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-sm text-slate-950 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Admin Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter 6+ characters for demo sign-in"
                  className="w-full h-11 pl-3.5 pr-10 rounded-lg border border-slate-300 text-sm text-slate-950 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-full bg-[#054A50] text-white text-sm font-bold hover:bg-[#03373C] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? 'Signing In...' : 'Sign In to Admin'}
            </button>
          </form>

          <div className="relative flex items-center pt-1">
            <div className="flex-1 border-t border-slate-200" />
            <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Or instant demo access
            </span>
            <div className="flex-1 border-t border-slate-200" />
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={handleContinueAsDemoAdmin}
              disabled={submitting}
              className="w-full py-3 px-4 rounded-full border-2 border-[#054A50] bg-[#F2F9FA] text-[#054A50] text-sm font-bold hover:bg-[#E3F2F6] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Continue as Demo Admin</span>
            </button>
            <p className="text-[11px] text-center text-slate-600 leading-relaxed">
              Demo access only — signs in immediately as {DEMO_ADMIN_USER.name} without email or password (not secure production auth).
            </p>
            <p className="text-[11px] text-center text-slate-500">
              Demo mode: enter any valid email &amp; 6+ char password, or click Continue as Demo Admin.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
