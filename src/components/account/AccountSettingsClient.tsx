'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Lock,
  LogOut,
  Save,
  User as UserIcon,
} from 'lucide-react';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/context/AuthContext';
import { useStore } from '@/context/StoreContext';
import type { CustomerAccountSettings } from '@/types/eyewear';

const MIN_PASSWORD_LENGTH = 10;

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
    passwordUpdatedAt,
    updateProfile,
    updateSettings,
    changePassword,
    signOutCustomer,
  } = useAuth();
  const { showToast } = useStore();

  const [firstName, setFirstName] = useState(currentUser?.firstName || '');
  const [lastName, setLastName] = useState(currentUser?.lastName || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileSaved, setProfileSaved] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [communication, setCommunication] = useState(settings.communication);
  const [preferences, setPreferences] = useState(settings.preferences);
  const [prefsSaved, setPrefsSaved] = useState(false);
  const [prefsError, setPrefsError] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);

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

  const handleSavePersonalInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;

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

    setSavingProfile(true);
    setProfileErrors({});
    setProfileSaved(false);
    try {
      await updateProfile({
        ...currentUser,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: phone.trim(),
      });
      setProfileSaved(true);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setProfileErrors({ email: err.message });
      } else {
        setProfileErrors({
          form:
            err instanceof ApiClientError
              ? err.message
              : 'Unable to update personal information right now.',
        });
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;

    const errs: Record<string, string> = {};
    if (!currentPassword) {
      errs.currentPassword = 'Enter your current password.';
    }
    if (newPassword.trim().length < MIN_PASSWORD_LENGTH) {
      errs.newPassword = `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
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

    setSavingPassword(true);
    setPasswordErrors({});
    setPasswordSaved(false);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSaved(true);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to update password right now. Please try again.';
      setPasswordErrors({ form: msg });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleToggleCommunication = async (
    key: keyof CustomerAccountSettings['communication']
  ) => {
    const previous = communication;
    const nextCommunication = {
      ...communication,
      [key]: !communication[key],
    };
    setCommunication(nextCommunication);
    setPrefsSaved(false);
    setPrefsError(null);
    try {
      await updateSettings({
        communication: nextCommunication,
        preferences,
      });
    } catch (err) {
      setCommunication(previous);
      setPrefsError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to update notification preferences.'
      );
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPrefs) return;
    setSavingPrefs(true);
    setPrefsSaved(false);
    setPrefsError(null);
    try {
      await updateSettings({
        communication,
        preferences,
      });
      setPrefsSaved(true);
    } catch (err) {
      setPrefsError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to save preferences right now.'
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSignOut = async () => {
    await signOutCustomer();
    showToast('Signed out of your account');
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
          Manage your personal details, password security, notification toggles, and regional preferences.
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
            <span>Personal information updated and saved.</span>
          </div>
        )}

        {profileErrors.form && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
          >
            {profileErrors.form}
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
                  if (profileErrors.firstName || profileErrors.form) {
                    setProfileErrors((p) => ({ ...p, firstName: '', form: '' }));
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
                  if (profileErrors.lastName || profileErrors.form) {
                    setProfileErrors((p) => ({ ...p, lastName: '', form: '' }));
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
                  if (profileErrors.email || profileErrors.form) {
                    setProfileErrors((p) => ({ ...p, email: '', form: '' }));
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
              disabled={savingProfile}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingProfile ? 'Saving...' : 'Save Personal Info'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* 2. Password & Security */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-7 space-y-5">
        <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3.5">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#054A50]" />
            <div>
              <h3 className="font-display font-extrabold text-base text-gray-950">
                Password &amp; Security
              </h3>
              <p className="text-xs text-gray-500">
                Verify your current password to set a new 10+ character password
              </p>
            </div>
          </div>
          {passwordUpdatedAt && (
            <span className="text-[11px] text-gray-500">
              Last updated: {passwordUpdatedAt}
            </span>
          )}
        </div>

        {passwordSaved && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-[#EBF7F4] px-4 py-3 flex items-center gap-2 text-xs font-semibold text-emerald-900"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Your password has been updated.</span>
          </div>
        )}

        {passwordErrors.form && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
          >
            {passwordErrors.form}
          </div>
        )}

        <form onSubmit={handlePasswordSubmit} noValidate className="space-y-4 max-w-2xl">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="settings-current-pw"
                className="block text-xs font-semibold text-gray-800"
              >
                Current Password <span className="text-rose-600">*</span>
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
                if (passwordErrors.currentPassword || passwordErrors.form) {
                  setPasswordErrors((p) => ({
                    ...p,
                    currentPassword: '',
                    form: '',
                  }));
                }
              }}
              placeholder="Enter current password"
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
                New Password <span className="text-rose-600">*</span>
              </label>
              <input
                id="settings-new-pw"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setPasswordSaved(false);
                  if (passwordErrors.newPassword || passwordErrors.form) {
                    setPasswordErrors((p) => ({ ...p, newPassword: '', form: '' }));
                  }
                }}
                placeholder="At least 10 characters"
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
                  if (passwordErrors.confirmPassword || passwordErrors.form) {
                    setPasswordErrors((p) => ({
                      ...p,
                      confirmPassword: '',
                      form: '',
                    }));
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
              disabled={savingPassword}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-gray-300 bg-white text-xs font-bold text-gray-900 hover:border-[#054A50] hover:text-[#054A50] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{savingPassword ? 'Updating...' : 'Update Password'}</span>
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
                  Saved to your customer account
                </p>
              </div>
            </div>

            {prefsSaved && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-[#EBF7F4] px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-emerald-900"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Preferences saved to your account.</span>
              </div>
            )}

            {prefsError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
              >
                {prefsError}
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
              disabled={savingPrefs}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingPrefs ? 'Saving...' : 'Save Preferences'}</span>
            </button>
          </div>
        </section>
      </form>

      {/* 4. Account Management */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-7 space-y-4">
        <div className="border-b border-gray-100 pb-3.5">
          <h3 className="font-display font-extrabold text-base text-gray-950">
            Account Session
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Sign out and end your active session on this browser.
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
        </div>
      </section>
    </div>
  );
}
