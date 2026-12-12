import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Info, Mail } from 'lucide-react';
import { demoRequestPasswordReset } from '../../lib/demoAuth';
import { AuthLayout } from '../../components/auth/AuthLayout';

interface ForgotPasswordPageProps {
  onNavigateSignIn: () => void;
  onNavigateRegister: () => void;
  onNavigateHome: () => void;
}

export function ForgotPasswordPage({
  onNavigateSignIn,
  onNavigateRegister,
  onNavigateHome,
}: ForgotPasswordPageProps) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter the email address associated with your account.');
      return;
    }

    setSubmitting(true);
    window.setTimeout(() => {
      setSubmitting(false);
      const result = demoRequestPasswordReset(email);
      setConfirmationMessage(result.message);
    }, 320);
  };

  return (
    <AuthLayout
      kicker="Account Recovery"
      title="Reset your password"
      subtitle="Enter your email address to simulate receiving a password recovery link."
      onBackToStore={onNavigateHome}
    >
      <div className="rounded-xl border border-sky-200 bg-sky-50/90 px-3.5 py-3 flex items-start gap-2.5 text-xs text-slate-800">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-slate-950">Frontend Demo Password Reset</p>
          <p className="mt-0.5 text-slate-700 leading-relaxed">
            No email is sent in this frontend demonstration. Backend email recovery will be connected later.
          </p>
        </div>
      </div>

      {confirmationMessage ? (
        <div className="rounded-xl border border-emerald-200 bg-[#EBF7F4] p-4 space-y-3 text-xs text-emerald-950">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Reset Flow Simulated</p>
              <p className="mt-1 leading-relaxed text-emerald-900">
                {confirmationMessage}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateSignIn}
            className="w-full py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer"
          >
            Return to Sign In
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="forgot-email"
              className="block text-xs font-semibold text-gray-800 mb-1.5"
            >
              Email Address
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              placeholder="you@example.com"
              className={`w-full h-11 px-3.5 rounded-lg border text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 transition-colors ${
                error
                  ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/15'
                  : 'border-gray-300 focus:border-[#054A50] focus:ring-[#054A50]/15'
              }`}
            />
            {error && <p className="text-xs text-rose-600 mt-1">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-full bg-[#054A50] text-white text-sm font-bold hover:bg-[#03373C] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Mail className="w-4 h-4" />
            <span>{submitting ? 'Preparing Link...' : 'Send Reset Link'}</span>
          </button>
        </form>
      )}

      <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
        <button
          type="button"
          onClick={onNavigateSignIn}
          className="inline-flex items-center gap-1.5 font-bold text-[#054A50] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Sign In</span>
        </button>

        <button
          type="button"
          onClick={onNavigateRegister}
          className="font-semibold text-gray-700 hover:text-[#054A50] hover:underline cursor-pointer"
        >
          Create an Account
        </button>
      </div>
    </AuthLayout>
  );
}
