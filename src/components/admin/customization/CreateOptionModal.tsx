'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Lock, X } from 'lucide-react';
import {
  buildDefaultConfigForGroup,
  getCustomizationGroupMeta,
  type AdminCustomizationCreateInput,
  type AdminCustomizationOptionRecord,
  type AdminCustomizationProductRef,
} from '@/lib/adminCustomizationShared';
import {
  findCompatibilityConflicts,
  OPTION_CODE_REGEX,
  validateCustomizationConfigForGroup,
  type CustomizationCompatibilityRules,
  type CustomizationGroup,
  type CustomizationOptionConfig,
  type CustomizationScopeType,
} from '@/types/customization';
import { OptionGroupFields } from '@/components/admin/customization/OptionGroupFields';
import { OptionCompatibilityEditor } from '@/components/admin/customization/OptionCompatibilityEditor';
import { OptionCustomerPreview } from '@/components/admin/customization/OptionCustomerPreview';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#DCE3E3] bg-white px-3 py-2 text-[13px] text-[#0B1F22] placeholder:text-slate-400 focus:border-[#054A50] focus:outline-none focus:ring-2 focus:ring-[#054A50]/12 transition-[border-color,box-shadow]';
const LABEL_CLASS = 'block text-xs font-semibold text-slate-700 mb-1.5';

function slugifyCode(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export interface CreateOptionModalProps {
  open: boolean;
  group: CustomizationGroup;
  nextDisplayOrder: number;
  allOptions: AdminCustomizationOptionRecord[];
  products: AdminCustomizationProductRef[];
  isSubmitting: boolean;
  onClose: () => void;
  onCreate: (input: AdminCustomizationCreateInput) => Promise<void>;
  onNavigateGroup?: (group: CustomizationGroup) => void;
}

export function CreateOptionModal({
  open,
  group,
  nextDisplayOrder,
  allOptions,
  products,
  isSubmitting,
  onClose,
  onCreate,
  onNavigateGroup,
}: CreateOptionModalProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [badge, setBadge] = useState('');
  const [priceInput, setPriceInput] = useState('0');
  const [displayOrderInput, setDisplayOrderInput] = useState(String(nextDisplayOrder));
  const [isActive, setIsActive] = useState(true);
  const [scopeType, setScopeType] = useState<CustomizationScopeType>('global');
  const [categoryTags, setCategoryTags] = useState<string[]>([]);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [config, setConfig] = useState<CustomizationOptionConfig>(() =>
    buildDefaultConfigForGroup(group)
  );
  const [compatibility, setCompatibility] = useState<CustomizationCompatibilityRules>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setCode('');
    setCodeTouched(false);
    setDescription('');
    setBadge('');
    setPriceInput('0');
    setDisplayOrderInput(String(nextDisplayOrder));
    setIsActive(true);
    setScopeType('global');
    setCategoryTags([]);
    setProductIds([]);
    setConfig(buildDefaultConfigForGroup(group));
    setCompatibility({});
    setError(null);
  }, [open, group, nextDisplayOrder]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, isSubmitting, onClose]);

  if (!open) return null;

  const groupMeta = getCustomizationGroupMeta(group);
  const parsedPrice = Number.parseFloat(priceInput);
  const safePrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const normalizedCode = code.trim().toLowerCase();

    if (!trimmedName) {
      setError('Option name is required.');
      return;
    }
    if (!OPTION_CODE_REGEX.test(normalizedCode)) {
      setError(
        'Code must start with a letter or number and use only lowercase letters, numbers, dots, underscores, or hyphens.'
      );
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || parsedPrice > 10_000) {
      setError('Price adjustment must be a number between $0 and $10,000.');
      return;
    }
    const parsedOrder = Number.parseInt(displayOrderInput, 10);
    if (!Number.isFinite(parsedOrder) || parsedOrder < 0 || parsedOrder > 10_000) {
      setError('Display order must be a whole number between 0 and 10,000.');
      return;
    }
    if (scopeType === 'category' && categoryTags.length === 0) {
      setError('Add at least one category tag when scope is set to specific categories.');
      return;
    }
    if (scopeType === 'product' && productIds.length === 0) {
      setError('Select at least one product when scope is set to specific products.');
      return;
    }

    const configToCheck = structuredClone(config);
    if (group === 'polarization') {
      (configToCheck as { defaultUpcharge: number }).defaultUpcharge =
        Math.round(parsedPrice * 100) / 100;
    }
    if (group === 'lens-type') {
      delete (configToCheck as { polarizedUpcharge?: unknown }).polarizedUpcharge;
    }

    const configCheck = validateCustomizationConfigForGroup(group, configToCheck);
    if (!configCheck.valid || !configCheck.data) {
      setError(configCheck.error || 'Please review the option-specific settings.');
      return;
    }

    const compatConflict = findCompatibilityConflicts(compatibility);
    if (compatConflict) {
      setError(compatConflict);
      return;
    }

    try {
      await onCreate({
        group,
        code: normalizedCode,
        name: trimmedName,
        description: description.trim(),
        ...(badge.trim() ? { badge: badge.trim() } : {}),
        priceAdd: Math.round(parsedPrice * 100) / 100,
        isActive,
        displayOrder: parsedOrder,
        scopeType,
        categoryTags: scopeType === 'category' ? categoryTags : [],
        productIds: scopeType === 'product' ? productIds : [],
        config: configCheck.data,
        compatibility,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create option.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-option-modal-title"
    >
      <div
        className="fixed inset-0 bg-[#07191C]/35 backdrop-blur-[2px]"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_24px_64px_rgba(5,25,28,0.18)] overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#EAEFEF]">
          <div>
            <h2
              id="create-option-modal-title"
              className="font-display text-lg font-bold text-[#0B1F22]"
            >
              Add {groupMeta.label} Option
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{groupMeta.description}</p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 -mr-2 rounded-lg text-slate-400 hover:bg-[#F1F5F5] hover:text-slate-900 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form id="create-customization-option-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Core Identity & Pricing */}
          <section className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Basic Details &amp; Pricing
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="create-opt-name" className={LABEL_CLASS}>
                  Option Name
                </label>
                <input
                  id="create-opt-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setName(nextName);
                    if (!codeTouched) setCode(slugifyCode(nextName));
                  }}
                  placeholder="e.g. Ultra-Thin 1.74"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="create-opt-code" className={LABEL_CLASS}>
                  Immutable Code
                </label>
                <input
                  id="create-opt-code"
                  type="text"
                  required
                  value={code}
                  onChange={(e) => {
                    setCodeTouched(true);
                    setCode(e.target.value.toLowerCase());
                  }}
                  placeholder="e.g. 1.74-ultra-thin"
                  className={`${INPUT_CLASS} font-mono text-xs`}
                />
                <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Permanent after creation to keep order history intact.</span>
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="create-opt-desc" className={LABEL_CLASS}>
                Customer Description
              </label>
              <textarea
                id="create-opt-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Shown beneath the option title in the lens selector."
                className={INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="create-opt-price" className={LABEL_CLASS}>
                  Price Add-On (USD)
                </label>
                <input
                  id="create-opt-price"
                  type="number"
                  min={0}
                  max={10000}
                  step="0.01"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
              <div>
                <label htmlFor="create-opt-order" className={LABEL_CLASS}>
                  Display Order
                </label>
                <input
                  id="create-opt-order"
                  type="number"
                  min={0}
                  max={10000}
                  step={1}
                  value={displayOrderInput}
                  onChange={(e) => setDisplayOrderInput(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
              <div>
                <label htmlFor="create-opt-badge" className={LABEL_CLASS}>
                  Badge Label (optional)
                </label>
                <input
                  id="create-opt-badge"
                  type="text"
                  value={badge}
                  onChange={(e) => setBadge(e.target.value)}
                  placeholder="e.g. Popular"
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
              />
              Active immediately after creation
            </label>
          </section>

          {/* Group Settings */}
          <section className="space-y-4 border-t border-slate-100 pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {groupMeta.shortLabel} Settings
            </h3>
            <OptionGroupFields
              group={group}
              config={config}
              priceAdd={safePrice}
              onChange={setConfig}
              idPrefix="create-opt"
              onNavigateGroup={
                onNavigateGroup
                  ? (nextGroup) => {
                      onClose();
                      onNavigateGroup(nextGroup);
                    }
                  : undefined
              }
            />
          </section>

          {/* Scope & Compatibility */}
          <section className="border-t border-slate-100 pt-5">
            <OptionCompatibilityEditor
              idPrefix="create-opt"
              scopeType={scopeType}
              categoryTags={categoryTags}
              productIds={productIds}
              compatibility={compatibility}
              allOptions={allOptions}
              products={products}
              onScopeChange={(next) => {
                setScopeType(next.scopeType);
                setCategoryTags(next.categoryTags);
                setProductIds(next.productIds);
              }}
              onCompatibilityChange={setCompatibility}
            />
          </section>

          {/* Live Preview */}
          <section className="border-t border-slate-100 pt-5">
            <OptionCustomerPreview
              group={group}
              name={name}
              description={description}
              badge={badge}
              priceAdd={safePrice}
              isActive={isActive}
              config={config}
            />
          </section>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-[#EAEFEF] bg-[#FAFBFB]">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[#DCE3E3] bg-white text-[13px] font-semibold text-slate-700 hover:bg-[#F9FBFC] cursor-pointer transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="create-customization-option-form"
            disabled={isSubmitting}
            className="h-9 px-4 rounded-lg bg-[#054A50] text-[13px] font-semibold text-white hover:bg-[#03373C] disabled:opacity-60 cursor-pointer transition-colors shadow-[0_1px_2px_rgba(5,74,80,0.18)]"
          >
            {isSubmitting ? 'Creating...' : 'Create Option'}
          </button>
        </div>
      </div>
    </div>
  );
}
