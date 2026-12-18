'use client';

import { useState } from 'react';
import { Check, Edit3, MapPin, Plus, Trash2 } from 'lucide-react';
import { ApiClientError } from '@/lib/api/client';
import { SHIPPING_COUNTRIES } from '@/lib/checkout';
import { useAuth } from '@/context/AuthContext';
import type { SavedAddress } from '@/types/eyewear';

interface AddressFormState {
  label: string;
  recipientName: string;
  phone: string;
  country: string;
  street: string;
  apartment: string;
  city: string;
  state: string;
  zipCode: string;
  isDefault: boolean;
}

export function AccountAddressesClient() {
  const {
    currentUser,
    activeUserAddresses: addresses,
    addAddress,
    updateAddress,
    deleteAddress,
    selectDefaultAddress,
  } = useAuth();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyAddressId, setBusyAddressId] = useState<string | null>(null);

  const defaultRecipientName = currentUser
    ? `${currentUser.firstName} ${currentUser.lastName}`.trim()
    : '';
  const defaultPhone = currentUser?.phone || '';

  const emptyForm = (): AddressFormState => ({
    label: 'Home',
    recipientName: defaultRecipientName,
    phone: defaultPhone,
    country: 'United States',
    street: '',
    apartment: '',
    city: '',
    state: '',
    zipCode: '',
    isDefault: addresses.length === 0,
  });

  const [form, setForm] = useState<AddressFormState>(emptyForm);

  if (!currentUser) return null;

  const openNewForm = () => {
    setEditingId(null);
    setForm(emptyForm());
    setErrors({});
    setActionError(null);
    setFormOpen(true);
  };

  const openEditForm = (addr: SavedAddress) => {
    setEditingId(addr.id);
    setForm({
      label: addr.label,
      recipientName: addr.recipientName,
      phone: addr.phone,
      country: addr.country,
      street: addr.street,
      apartment: addr.apartment,
      city: addr.city,
      state: addr.state,
      zipCode: addr.zipCode,
      isDefault: addr.isDefault,
    });
    setErrors({});
    setActionError(null);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors: Record<string, string> = {};
    if (!form.label.trim()) nextErrors.label = 'Address label is required.';
    if (!form.recipientName.trim()) nextErrors.recipientName = 'Recipient name is required.';
    if (!form.street.trim()) nextErrors.street = 'Street address is required.';
    if (!form.city.trim()) nextErrors.city = 'City is required.';
    if (!form.state.trim()) nextErrors.state = 'State or region is required.';
    if (form.zipCode.trim().length < 3) nextErrors.zipCode = 'Postal/ZIP code is required.';

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const cleanData = {
      label: form.label.trim(),
      recipientName: form.recipientName.trim(),
      phone: form.phone.trim(),
      country: form.country.trim(),
      street: form.street.trim(),
      apartment: form.apartment.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      zipCode: form.zipCode.trim(),
      isDefault: form.isDefault,
    };

    setSubmitting(true);
    setErrors({});
    setActionError(null);
    try {
      if (editingId) {
        await updateAddress({ id: editingId, ...cleanData });
      } else {
        await addAddress(cleanData);
      }
      setFormOpen(false);
      setEditingId(null);
    } catch (err) {
      setErrors({
        form:
          err instanceof ApiClientError
            ? err.message
            : 'Unable to save address right now. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (addressId: string) => {
    if (busyAddressId) return;
    setBusyAddressId(addressId);
    setActionError(null);
    try {
      await deleteAddress(addressId);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to delete address right now.'
      );
    } finally {
      setBusyAddressId(null);
    }
  };

  const handleSelectDefault = async (addressId: string) => {
    if (busyAddressId) return;
    setBusyAddressId(addressId);
    setActionError(null);
    try {
      await selectDefaultAddress(addressId);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to update default address right now.'
      );
    } finally {
      setBusyAddressId(null);
    }
  };

  const inputClass = (errKey: string) =>
    `w-full h-10 px-3.5 rounded-lg border text-sm text-gray-900 placeholder:text-gray-400 bg-white focus:outline-none focus:ring-2 ${
      errors[errKey]
        ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/15'
        : 'border-gray-300 focus:border-[#054A50] focus:ring-[#054A50]/15'
    }`;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-gray-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-extrabold text-xl text-gray-950">
            Saved Addresses
          </h2>
          <p className="text-xs sm:text-sm text-gray-600 mt-1">
            Add, edit, delete, and choose a default shipping address for checkout.
          </p>
        </div>

        {!formOpen && (
          <button
            type="button"
            onClick={openNewForm}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Address</span>
          </button>
        )}
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          {actionError}
        </div>
      )}

      {/* Add / Edit Address Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-2xl border border-[#054A50]/30 bg-white p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h3 className="font-display font-extrabold text-base text-gray-950">
              {editingId ? 'Edit Saved Address' : 'Add New Address'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-xs font-semibold text-gray-500 hover:text-gray-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          {errors.form && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
            >
              {errors.form}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="addr-label"
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                Label <span className="text-rose-600">*</span>
              </label>
              <input
                id="addr-label"
                type="text"
                value={form.label}
                onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))}
                placeholder="Home, Office..."
                className={inputClass('label')}
              />
              {errors.label && (
                <p className="text-xs text-rose-600 mt-1">{errors.label}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="addr-recipient"
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                Recipient Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="addr-recipient"
                type="text"
                value={form.recipientName}
                onChange={(e) => setForm((p) => ({ ...p, recipientName: e.target.value }))}
                placeholder="Full name"
                className={inputClass('recipientName')}
              />
              {errors.recipientName && (
                <p className="text-xs text-rose-600 mt-1">{errors.recipientName}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="addr-phone"
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                Phone Number
              </label>
              <input
                id="addr-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="(555) 234-5678"
                className={inputClass('phone')}
              />
            </div>

            <div className="sm:col-span-6">
              <label
                htmlFor="addr-country"
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                Country / Region
              </label>
              <select
                id="addr-country"
                value={form.country}
                onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
                className={inputClass('country')}
              >
                {SHIPPING_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="addr-street"
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                Street Address <span className="text-rose-600">*</span>
              </label>
              <input
                id="addr-street"
                type="text"
                value={form.street}
                onChange={(e) => setForm((p) => ({ ...p, street: e.target.value }))}
                placeholder="742 Evergreen Terrace"
                className={inputClass('street')}
              />
              {errors.street && (
                <p className="text-xs text-rose-600 mt-1">{errors.street}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="addr-apt"
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                Apt / Suite (optional)
              </label>
              <input
                id="addr-apt"
                type="text"
                value={form.apartment}
                onChange={(e) => setForm((p) => ({ ...p, apartment: e.target.value }))}
                placeholder="Apt 4B"
                className={inputClass('apartment')}
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="addr-city"
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                City <span className="text-rose-600">*</span>
              </label>
              <input
                id="addr-city"
                type="text"
                value={form.city}
                onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                placeholder="San Francisco"
                className={inputClass('city')}
              />
              {errors.city && (
                <p className="text-xs text-rose-600 mt-1">{errors.city}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="addr-state"
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                State / Region <span className="text-rose-600">*</span>
              </label>
              <input
                id="addr-state"
                type="text"
                value={form.state}
                onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))}
                placeholder="CA"
                className={inputClass('state')}
              />
              {errors.state && (
                <p className="text-xs text-rose-600 mt-1">{errors.state}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="addr-zip"
                className="block text-xs font-semibold text-gray-800 mb-1"
              >
                Postal / ZIP <span className="text-rose-600">*</span>
              </label>
              <input
                id="addr-zip"
                type="text"
                value={form.zipCode}
                onChange={(e) => setForm((p) => ({ ...p, zipCode: e.target.value }))}
                placeholder="94107"
                className={inputClass('zipCode')}
              />
              {errors.zipCode && (
                <p className="text-xs text-rose-600 mt-1">{errors.zipCode}</p>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-gray-800 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.isDefault}
              onChange={(e) => setForm((p) => ({ ...p, isDefault: e.target.checked }))}
              className="w-4 h-4 accent-[#054A50] cursor-pointer"
            />
            <span>Set as my default shipping address</span>
          </label>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Save Address'}
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-5 py-2.5 rounded-full border border-gray-300 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Saved Addresses Grid */}
      {addresses.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center space-y-3">
          <MapPin className="w-10 h-10 text-gray-300 mx-auto" />
          <div>
            <h3 className="font-display font-extrabold text-lg text-gray-950">
              No saved addresses
            </h3>
            <p className="text-xs text-gray-500 mt-1">
              Add an address to prefill your shipping details during checkout.
            </p>
          </div>
          {!formOpen && (
            <button
              type="button"
              onClick={openNewForm}
              className="px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer"
            >
              Add First Address
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((addr) => {
            const busy = busyAddressId === addr.id;
            return (
              <article
                key={addr.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 bg-white ${
                  addr.isDefault ? 'border-[#054A50]' : 'border-gray-200'
                }`}
              >
                <div className="space-y-1.5 text-xs text-gray-700">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
                    <span className="font-display font-extrabold text-sm text-gray-950">
                      {addr.label}
                    </span>
                    {addr.isDefault && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#054A50]">
                        <Check className="w-3.5 h-3.5" />
                        <span>Default Address</span>
                      </span>
                    )}
                  </div>
                  <p className="font-bold text-gray-950 pt-1">{addr.recipientName}</p>
                  <p>{addr.street}</p>
                  {addr.apartment && <p>{addr.apartment}</p>}
                  <p>
                    {addr.city}, {addr.state} {addr.zipCode}
                  </p>
                  <p>{addr.country}</p>
                  {addr.phone && <p className="text-gray-500 pt-1">{addr.phone}</p>}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-100 text-xs">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEditForm(addr)}
                      className="inline-flex items-center gap-1 font-semibold text-gray-700 hover:text-[#054A50] disabled:opacity-50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(addr.id)}
                      className="inline-flex items-center gap-1 font-semibold text-gray-500 hover:text-rose-600 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>

                  {!addr.isDefault && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSelectDefault(addr.id)}
                      className="font-bold text-[#054A50] hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      Set as Default
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
