import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Info, UserPlus } from 'lucide-react';
import { AuthLayout } from '../../components/auth/AuthLayout';

interface CreateAccountPageProps {
  onCreateAccount: (input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
  }) => void;
  onNavigateSignIn: () => void;
  onNavigateHome: () => void;
}

export function CreateAccountPage({
  onCreateAccount,
  onNavigateSignIn,
  onNavigateHome,
}: CreateAccountPageProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors: Record<string, string> = {};
    if (!firstName.trim()) nextErrors.firstName = 'First name is required.';
    if (!lastName.trim()) nextErrors.lastName = 'Last name is required.';
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (password.trim().length < 6) {
      nextErrors.password = 'Password must be at least 6 characters.';
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    window.setTimeout(() => {
      setSubmitting(false);
      onCreateAccount({
        firstName,
        lastName,
        email,
        phone,
      });
    }, 350);
  };

  const inputClass = (errKey: string) =>
    `w-full h-11 px-3.5 rounded-lg border text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 transition-colors ${
      errors[errKey]
        ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/15'
        : 'border-gray-300 focus:border-[#054A50] focus:ring-[#054A50]/15'
    }`;

  return (
    <AuthLayout
      kicker="Create Demo Account"
      title="Join Lumen Eyewear"
      subtitle="Save shipping addresses, manage preferences, and track your demo eyewear orders."
      onBackToStore={onNavigateHome}
    >
      <div className="rounded-xl border border-sky-200 bg-sky-50/90 px-3.5 py-3 flex items-start gap-2.5 text-xs text-slate-800">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-slate-950">Frontend Demo Account Setup</p>
          <p className="mt-0.5 text-slate-700 leading-relaxed">
            Profile data is saved locally in your browser. Passwords are validated in-memory for demo purposes only.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="reg-first"
              className="block text-xs font-semibold text-gray-800 mb-1.5"
            >
              First Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="reg-first"
              type="text"
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => {
                setFirstName(e.target.value);
                clearError('firstName');
              }}
              placeholder="Alex"
              className={inputClass('firstName')}
            />
            {errors.firstName && (
              <p className="text-xs text-rose-600 mt-1">{errors.firstName}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="reg-last"
              className="block text-xs font-semibold text-gray-800 mb-1.5"
            >
              Last Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="reg-last"
              type="text"
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => {
                setLastName(e.target.value);
                clearError('lastName');
              }}
              placeholder="Morgan"
              className={inputClass('lastName')}
            />
            {errors.lastName && (
              <p className="text-xs text-rose-600 mt-1">{errors.lastName}</p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="reg-email"
            className="block text-xs font-semibold text-gray-800 mb-1.5"
          >
            Email Address <span className="text-rose-600">*</span>
          </label>
          <input
            id="reg-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearError('email');
            }}
            placeholder="alex@example.com"
            className={inputClass('email')}
          />
          {errors.email && (
            <p className="text-xs text-rose-600 mt-1">{errors.email}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="reg-phone"
            className="block text-xs font-semibold text-gray-800 mb-1.5"
          >
            Phone Number <span className="text-gray-400 font-normal">(optional)</span>
          </label>
          <input
            id="reg-phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(555) 234-5678"
            className={inputClass('phone')}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="reg-password"
              className="block text-xs font-semibold text-gray-800 mb-1.5"
            >
              Password <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearError('password');
                }}
                placeholder="6+ characters"
                className={`${inputClass('password')} pr-10`}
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

          <div>
            <label
              htmlFor="reg-confirm"
              className="block text-xs font-semibold text-gray-800 mb-1.5"
            >
              Confirm Password <span className="text-rose-600">*</span>
            </label>
            <input
              id="reg-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                clearError('confirmPassword');
              }}
              placeholder="Re-enter password"
              className={inputClass('confirmPassword')}
            />
            {errors.confirmPassword && (
              <p className="text-xs text-rose-600 mt-1">{errors.confirmPassword}</p>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-full bg-[#054A50] text-white text-sm font-bold hover:bg-[#03373C] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
        </button>
      </form>

      <div className="pt-3 border-t border-gray-100 text-center text-xs text-gray-600">
        <button
          type="button"
          onClick={onNavigateSignIn}
          className="inline-flex items-center gap-1.5 font-bold text-[#054A50] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Already have an account? Sign In</span>
        </button>
      </div>
    </AuthLayout>
  );
}
