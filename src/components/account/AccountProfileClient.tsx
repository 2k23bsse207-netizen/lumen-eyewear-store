'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/context/AuthContext';

export function AccountProfileClient() {
  const { currentUser, updateProfile } = useAuth();
  const [firstName, setFirstName] = useState(currentUser?.firstName || '');
  const [lastName, setLastName] = useState(currentUser?.lastName || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [preferredPd, setPreferredPd] = useState(currentUser?.preferredPd || '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!currentUser) return;
    setFirstName(currentUser.firstName);
    setLastName(currentUser.lastName);
    setEmail(currentUser.email);
    setPhone(currentUser.phone);
    setPreferredPd(currentUser.preferredPd || '');
  }, [currentUser]);

  if (!currentUser) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors: Record<string, string> = {};
    if (!firstName.trim()) nextErrors.firstName = 'First name is required.';
    if (!lastName.trim()) nextErrors.lastName = 'Last name is required.';
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSavedNotice(false);
      return;
    }

    setSubmitting(true);
    setErrors({});
    setSavedNotice(false);
    try {
      await updateProfile({
        ...currentUser,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        preferredPd: preferredPd.trim(),
      });
      setSavedNotice(true);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setErrors({ email: err.message });
      } else {
        setErrors({
          form:
            err instanceof ApiClientError
              ? err.message
              : 'Unable to save profile right now. Please try again.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = (errKey: string) =>
    `w-full h-11 px-3.5 rounded-lg border text-sm text-gray-900 placeholder:text-gray-400 bg-white focus:outline-none focus:ring-2 ${
      errors[errKey]
        ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/15'
        : 'border-gray-300 focus:border-[#054A50] focus:ring-[#054A50]/15'
    }`;

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-8 space-y-6">
      <div className="border-b border-gray-100 pb-4">
        <h2 className="font-display font-extrabold text-xl text-gray-950">
          Profile Details
        </h2>
        <p className="text-xs sm:text-sm text-gray-600 mt-1">
          Update your contact details and optional pupillary distance preference saved to your account.
        </p>
      </div>

      {savedNotice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-[#EBF7F4] px-4 py-3 flex items-center gap-2 text-xs font-semibold text-emerald-900"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>Profile changes saved to your account.</span>
        </div>
      )}

      {errors.form && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          {errors.form}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4 max-w-2xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="profile-firstName"
              className="block text-xs font-semibold text-gray-800 mb-1.5"
            >
              First Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="profile-firstName"
              type="text"
              value={firstName}
              onChange={(e) => {
                setFirstName(e.target.value);
                setSavedNotice(false);
                if (errors.firstName || errors.form) {
                  setErrors((p) => ({ ...p, firstName: '', form: '' }));
                }
              }}
              className={inputClass('firstName')}
            />
            {errors.firstName && (
              <p className="text-xs text-rose-600 mt-1">{errors.firstName}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-lastName"
              className="block text-xs font-semibold text-gray-800 mb-1.5"
            >
              Last Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="profile-lastName"
              type="text"
              value={lastName}
              onChange={(e) => {
                setLastName(e.target.value);
                setSavedNotice(false);
                if (errors.lastName || errors.form) {
                  setErrors((p) => ({ ...p, lastName: '', form: '' }));
                }
              }}
              className={inputClass('lastName')}
            />
            {errors.lastName && (
              <p className="text-xs text-rose-600 mt-1">{errors.lastName}</p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="profile-email"
            className="block text-xs font-semibold text-gray-800 mb-1.5"
          >
            Email Address <span className="text-rose-600">*</span>
          </label>
          <input
            id="profile-email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setSavedNotice(false);
              if (errors.email || errors.form) {
                setErrors((p) => ({ ...p, email: '', form: '' }));
              }
            }}
            className={inputClass('email')}
          />
          {errors.email && (
            <p className="text-xs text-rose-600 mt-1">{errors.email}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="profile-phone"
              className="block text-xs font-semibold text-gray-800 mb-1.5"
            >
              Phone Number
            </label>
            <input
              id="profile-phone"
              type="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setSavedNotice(false);
              }}
              placeholder="(555) 234-5678"
              className={inputClass('phone')}
            />
          </div>

          <div>
            <label
              htmlFor="profile-pd"
              className="block text-xs font-semibold text-gray-800 mb-1.5"
            >
              Saved Pupillary Distance (PD)
            </label>
            <input
              id="profile-pd"
              type="text"
              value={preferredPd}
              onChange={(e) => {
                setPreferredPd(e.target.value);
                setSavedNotice(false);
              }}
              placeholder="e.g. 63 mm or 31.5 / 31.5"
              className={inputClass('preferredPd')}
            />
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#054A50] text-white text-sm font-bold hover:bg-[#03373C] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{submitting ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
