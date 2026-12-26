'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Eye, EyeOff, Glasses, Lock } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAdmin } from '@/context/AdminContext';
import { ADMIN_INPUT_CLASS, AdminButton } from '@/components/admin/ui/AdminUI';

export function AdminLoginClient() {
  const router = useRouter();
  const { currentUser: currentCustomer } = useAuth();
  const { adminRedirectPath, setAdminRedirectPath, signInAdmin } = useAdmin();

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

    const nextRoute =
      adminRedirectPath && adminRedirectPath !== '/admin/login'
        ? adminRedirectPath
        : '/admin';
    setAdminRedirectPath(null);
    router.replace(nextRoute);
    router.refresh();
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9F9] text-[#0B1F22]">
      <header className="bg-white border-b border-[#E5EAEA]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-[64px] flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-[#054A50] text-white flex items-center justify-center">
              <Glasses className="w-4 h-4" />
            </span>
            <span className="font-display font-bold text-[15px] tracking-[0.16em] text-[#0B1F22]">
              LUMEN
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#DCE3E3] bg-white text-xs font-semibold text-slate-700 hover:border-[#054A50] hover:text-[#054A50] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Store</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-[420px] rounded-2xl border border-[#E5EAEA] bg-white p-7 sm:p-8 shadow-[0_8px_32px_rgba(5,25,28,0.05)] space-y-6">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#054A50]">Admin Console</p>
            <h1 className="font-display font-bold text-[24px] tracking-[-0.02em] text-[#0B1F22]">
              Sign in to manage Lumen
            </h1>
            <p className="text-[13px] text-slate-500 leading-relaxed">
              Manage frames, customization, promotions, inventory, and customer orders.
            </p>
          </div>

          {currentCustomer && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-3 flex items-start gap-2.5 text-xs text-amber-950">
              <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Customer session active</p>
                <p className="mt-0.5 text-amber-900 leading-relaxed">
                  Signed in as <strong>{currentCustomer.email}</strong>. Sign in with an
                  admin account to continue.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Admin email
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter admin email"
                className={`${ADMIN_INPUT_CLASS} h-11`}
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className={`${ADMIN_INPUT_CLASS} h-11 pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <AdminButton
              type="submit"
              variant="primary"
              disabled={submitting}
              className="w-full h-11"
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </AdminButton>
          </form>
        </div>
      </main>
    </div>
  );
}
