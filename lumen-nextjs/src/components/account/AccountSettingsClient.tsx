'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Info,
  Lock,
  LogOut,
  RotateCcw,
  Save,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useStore } from '@/context/StoreContext';
import type { CustomerAccountSettings } from '@/types/eyewear';

const CURRENCIES: CustomerAccountSettings['preferences']['currency'][] = [
  'USD',
  'CAD',
  'EUR',
  'GBP',
];

const LANGUAGES: CustomerAccountSettings['preferences']['language'][] = [
  'English (US)',
  'English (UK)',
  'French',
  'Spanish',
];

export function AccountSettingsClient() {
  const router = useRouter();
  const {
    currentUser,
    activeUserSettings: settings,
    updateProfile,
    updateSettings,
    signOutCustomer,
    resetDemoAccount,
  } = useAuth();
  const { showToast } = useStore();

  const [firstName, setFirstName] = useState(currentUser?.firstName || '');
  const [lastName, setLastName] = useState(currentUser?.lastName || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileSaved, setProfileSaved] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordSaved, setPasswordSaved] = useState(false);

  const [communication, setCommunication] = useState(settings.communication);
  const [preferences, setPreferences] = useState(settings.preferences);
  const [prefsSaved, setPrefsSaved] = useState(false);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  useEffect(() => {
    if (!currentUser) return;
    setFirstName(currentUser.firstName);
    setLastName(currentUser.lastName);
    setEmail(currentUser.email);
    setPhone(currentUser.phone);
  }, [currentUser]);

  useEffect(() => {
    setCommunication(settings.communication);
    setPreferences(settings.preferences);
  }, [settings]);

  if (!currentUser) return null;

  const handleSavePersonalInfo = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!firstName.trim()) errs.firstName = 'First name is required.';
    if (!lastName.trim()) errs.lastName = 'Last name is required.';
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errs.email = 'Enter a valid email address.';
    }

    if (Object.keys(errs).length > 0) {
      setProfileErrors(errs);
      setProfileSaved(false);
      return;
    }

    updateProfile({
      ...currentUser,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      phone: phone.trim(),
    });
    setProfileSaved(true);
  };

  const handleDemoPasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (currentPassword.trim().length < 6) {
      errs.currentPassword = 'Enter your current demo password (6+ characters).';
    }
    if (newPassword.trim().length < 6) {
      errs.newPassword = 'New password must be at least 6 characters.';
    } else if (newPassword === currentPassword) {
      errs.newPassword = 'New password must differ from current password.';
    }
    if (confirmPassword !== newPassword) {
      errs.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(errs).length > 0) {
      setPasswordErrors(errs);
      setPasswordSaved(false);
      return;
    }

    const updatedAt = new Date().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });

    updateSettings({
      ...settings,
      communication,
      preferences,
      demoPasswordUpdatedAt: updatedAt,
    });

    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordErrors({});
    setPasswordSaved(true);
  };

  const handleToggleCommunication = (
    key: keyof CustomerAccountSettings['communication']
  ) => {
    const nextCommunication = {
      ...communication,
      [key]: !communication[key],
    };
    setCommunication(nextCommunication);
    setPrefsSaved(false);
    updateSettings({
      ...settings,
      communication: nextCommunication,
      preferences,
    });
  };

  const handleSavePreferences = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      ...settings,
      communication,
      preferences,
    });
    setPrefsSaved(true);
  };

  const handleSignOut = () => {
    signOutCustomer();
    showToast('Signed out of demo account');
    router.push('/');
  };

  const inputClass = (hasErr: boolean) =>
    `w-full h-11 px-3.5 rounded-lg border text-sm text-gray-900 placeholder:text-gray-400 bg-white focus:outline-none focus:ring-2 transition-colors ${
      hasErr
        ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/15'
        : 'border-gray-300 focus:border-[#054A50] focus:ring-[#054A50]/15'
    }`;

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="font-display font-extrabold text-xl text-gray-950">
          Account Settings
        </h2>
        <p className="text-xs sm:text-sm text-gray-600 mt-1">
          Manage your personal details, demo security preferences, notifications, and regional settings. Changes persist locally per demo customer.
        </p>
      </div>

      {/* 1. Personal Information */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-7 space-y-5">
        <div className="flex items-center gap-2 border-b border-gray-100 pb-3.5">
          <UserIcon className="w-4 h-4 text-[#054A50]" />
          <div>
            <h3 className="font-display font-extrabold text-base text-gray-950">
              Personal Information
            </h3>
            <p className="text-xs text-gray-500">
              Synchronized automatically with your Customer Profile.
            </p>
          </div>
        </div>

        {profileSaved && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-[#EBF7F4] px-4 py-3 flex items-center gap-2 text-xs font-semibold text-emerald-900"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Personal information updated and saved locally.</span>
          </div>
        )}

        <form onSubmit={handleSavePersonalInfo} noValidate className="space-y-4 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-firstName"
                className="block text-xs font-semibold text-gray-800 mb-1.5"
              >
                First Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="settings-firstName"
                type="text"
                value={firstName}
                onChange={(e) => {
                  setFirstName(e.target.value);
                  setProfileSaved(false);
                  if (profileErrors.firstName) {
                    setProfileErrors((p) => ({ ...p, firstName: '' }));
                  }
                }}
                className={inputClass(Boolean(profileErrors.firstName))}
              />
              {profileErrors.firstName && (
                <p className="text-xs text-rose-600 mt-1">{profileErrors.firstName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="settings-lastName"
                className="block text-xs font-semibold text-gray-800 mb-1.5"
              >
                Last Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="settings-lastName"
                type="text"
                value={lastName}
                onChange={(e) => {
                  setLastName(e.target.value);
                  setProfileSaved(false);
                  if (profileErrors.lastName) {
                    setProfileErrors((p) => ({ ...p, lastName: '' }));
                  }
                }}
                className={inputClass(Boolean(profileErrors.lastName))}
              />
              {profileErrors.lastName && (
                <p className="text-xs text-rose-600 mt-1">{profileErrors.lastName}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-email"
                className="block text-xs font-semibold text-gray-800 mb-1.5"
              >
                Email Address <span className="text-rose-600">*</span>
              </label>
              <input
                id="settings-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setProfileSaved(false);
                  if (profileErrors.email) {
                    setProfileErrors((p) => ({ ...p, email: '' }));
                  }
                }}
                className={inputClass(Boolean(profileErrors.email))}
              />
              {profileErrors.email && (
                <p className="text-xs text-rose-600 mt-1">{profileErrors.email}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="settings-phone"
                className="block text-xs font-semibold text-gray-800 mb-1.5"
              >
                Phone Number
              </label>
              <input
                id="settings-phone"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setProfileSaved(false);
                }}
                placeholder="(555) 234-5678"
                className={inputClass(false)}
              />
            </div>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Personal Info</span>
            </button>
          </div>
        </form>
      </section>

      {/* 2. Password & Security (Frontend Demo) */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-7 space-y-5">
        <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3.5">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#054A50]" />
            <div>
              <h3 className="font-display font-extrabold text-base text-gray-950">
                Password &amp; Security
              </h3>
              <p className="text-xs text-gray-500">
                Frontend demonstration password validation only
              </p>
            </div>
          </div>
          {settings.demoPasswordUpdatedAt && (
            <span className="text-[11px] text-gray-500">
              Last updated (demo): {settings.demoPasswordUpdatedAt}
            </span>
          )}
        </div>

        <div className="rounded-xl border border-sky-200 bg-sky-50/90 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-800">
          <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-slate-950">Not Real Server-Side Authentication</p>
            <p className="mt-0.5 text-slate-700 leading-relaxed">
              This password form validates input rules locally for demonstration. Passwords are not hashed, transmitted, or stored on a backend server.
            </p>
          </div>
        </div>

        {passwordSaved && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-[#EBF7F4] px-4 py-3 flex items-center gap-2 text-xs font-semibold text-emerald-900"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Demo password check completed and update timestamp recorded.</span>
          </div>
        )}

        <form onSubmit={handleDemoPasswordSubmit} noValidate className="space-y-4 max-w-2xl">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="settings-current-pw"
                className="block text-xs font-semibold text-gray-800"
              >
                Current Password (Demo) <span className="text-rose-600">*</span>
              </label>
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#054A50] hover:underline cursor-pointer"
              >
                {showPasswords ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Hide</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Show</span>
                  </>
                )}
              </button>
            </div>
            <input
              id="settings-current-pw"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                setPasswordSaved(false);
                if (passwordErrors.currentPassword) {
                  setPasswordErrors((p) => ({ ...p, currentPassword: '' }));
                }
              }}
              placeholder="Enter any 6+ characters"
              className={inputClass(Boolean(passwordErrors.currentPassword))}
            />
            {passwordErrors.currentPassword && (
              <p className="text-xs text-rose-600 mt-1">
                {passwordErrors.currentPassword}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-new-pw"
                className="block text-xs font-semibold text-gray-800 mb-1.5"
              >
                New Password (Demo) <span className="text-rose-600">*</span>
              </label>
              <input
                id="settings-new-pw"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setPasswordSaved(false);
                  if (passwordErrors.newPassword) {
                    setPasswordErrors((p) => ({ ...p, newPassword: '' }));
                  }
                }}
                placeholder="At least 6 characters"
                className={inputClass(Boolean(passwordErrors.newPassword))}
              />
              {passwordErrors.newPassword && (
                <p className="text-xs text-rose-600 mt-1">
                  {passwordErrors.newPassword}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="settings-confirm-pw"
                className="block text-xs font-semibold text-gray-800 mb-1.5"
              >
                Confirm New Password <span className="text-rose-600">*</span>
              </label>
              <input
                id="settings-confirm-pw"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setPasswordSaved(false);
                  if (passwordErrors.confirmPassword) {
                    setPasswordErrors((p) => ({ ...p, confirmPassword: '' }));
                  }
                }}
                placeholder="Re-enter new password"
                className={inputClass(Boolean(passwordErrors.confirmPassword))}
              />
              {passwordErrors.confirmPassword && (
                <p className="text-xs text-rose-600 mt-1">
                  {passwordErrors.confirmPassword}
                </p>
              )}
            </div>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-gray-300 bg-white text-xs font-bold text-gray-900 hover:border-[#054A50] hover:text-[#054A50] transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Update Demo Password</span>
            </button>
          </div>
        </form>
      </section>

      {/* 3. Communication & Account Preferences */}
      <form
        onSubmit={handleSavePreferences}
        className="grid grid-cols-1 xl:grid-cols-2 gap-6"
      >
        {/* Communication Preferences */}
        <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
            <Bell className="w-4 h-4 text-[#054A50]" />
            <div>
              <h3 className="font-display font-extrabold text-base text-gray-950">
                Communication Preferences
              </h3>
              <p className="text-xs text-gray-500">
                Choose which updates you want to receive
              </p>
            </div>
          </div>

          <div className="divide-y divide-gray-100">
            {[
              {
                key: 'marketingEmails' as const,
                title: 'Marketing Emails',
                desc: 'Seasonal frame drops, style guides, and new arrivals.',
              },
              {
                key: 'orderUpdates' as const,
                title: 'Order Updates',
                desc: 'Prescription verification, lab crafting, and delivery alerts.',
              },
              {
                key: 'promotionalNotifications' as const,
                title: 'Promotional Notifications',
                desc: 'Friends & Family promo codes and limited-time eyewear offers.',
              },
            ].map((item) => {
              const checked = communication[item.key];
              return (
                <div
                  key={item.key}
                  className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-gray-950">{item.title}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={item.title}
                    onClick={() => handleToggleCommunication(item.key)}
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                      checked ? 'bg-[#054A50]' : 'bg-gray-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        checked ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Regional Account Preferences */}
        <section className="rounded-2xl border border-gray-200 bg-white p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
              <Globe className="w-4 h-4 text-[#054A50]" />
              <div>
                <h3 className="font-display font-extrabold text-base text-gray-950">
                  Account Preferences
                </h3>
                <p className="text-xs text-gray-500">
                  Saved locally for your account
                </p>
              </div>
            </div>

            {prefsSaved && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-[#EBF7F4] px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-emerald-900"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Preferences saved to localStorage.</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="settings-currency"
                  className="block text-xs font-semibold text-gray-800 mb-1.5"
                >
                  Preferred Currency
                </label>
                <select
                  id="settings-currency"
                  value={preferences.currency}
                  onChange={(e) => {
                    setPreferences((p) => ({
                      ...p,
                      currency: e.target.value as CustomerAccountSettings['preferences']['currency'],
                    }));
                    setPrefsSaved(false);
                  }}
                  className={inputClass(false)}
                >
                  {CURRENCIES.map((cur) => (
                    <option key={cur} value={cur}>
                      {cur}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="settings-language"
                  className="block text-xs font-semibold text-gray-800 mb-1.5"
                >
                  Preferred Language
                </label>
                <select
                  id="settings-language"
                  value={preferences.language}
                  onChange={(e) => {
                    setPreferences((p) => ({
                      ...p,
                      language: e.target.value as CustomerAccountSettings['preferences']['language'],
                    }));
                    setPrefsSaved(false);
                  }}
                  className={inputClass(false)}
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Preferences</span>
            </button>
          </div>
        </section>
      </form>

      {/* 4. Account Management */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-7 space-y-4">
        <div className="border-b border-gray-100 pb-3.5">
          <h3 className="font-display font-extrabold text-base text-gray-950">
            Account Management
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Sign out of your session or reset this demo customer&apos;s saved data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-gray-300 bg-white text-xs font-bold text-gray-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>

          {!confirmResetOpen && (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-rose-200 bg-rose-50/70 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Demo Account</span>
            </button>
          )}
        </div>

        {confirmResetOpen && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-2.5 text-xs text-rose-950">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Confirm Demo Account Reset</p>
                <p className="text-rose-800 mt-0.5">
                  This restores default settings and addresses for {currentUser.firstName} {currentUser.lastName}. Order history will remain intact.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-4 py-2 rounded-full border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  resetDemoAccount();
                  setConfirmResetOpen(false);
                }}
                className="px-4 py-2 rounded-full bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
