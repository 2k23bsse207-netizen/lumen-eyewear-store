'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Glasses,
  Lock,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAdmin } from '@/context/AdminContext';

export function AdminLoginClient() {
  const router = useRouter();
  const { currentUser: currentCustomer } = useAuth();
  const {
    adminRedirectPath,
    setAdminRedirectPath,
    signInAdmin,
  } = useAdmin();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    const signInError = await signInAdmin(email.trim(), password);
    setSubmitting(false);
    if (signInError) {
      setError(signInError);
      return;
    }

    const nextRoute = adminRedirectPath && adminRedirectPath !== '/admin/login'
      ? adminRedirectPath
      : '/admin';
    setAdminRedirectPath(null);
    router.replace(nextRoute);
    router.refresh();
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
                placeholder="Enter admin email"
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
                  placeholder="Enter your password"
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
        </div>
      </main>
    </div>
  );
}
