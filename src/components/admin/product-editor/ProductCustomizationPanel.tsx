'use client';

import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CUSTOMIZATION_GROUPS,
  type CustomizationGroup,
  type CustomizationOptionDTO,
} from '@/types/customization';
import type {
  ProductCustomizationDefaults,
  ProductCustomizationRecommendedUpgrades,
  ProductCustomizationSettings,
} from '@/types/eyewear';
import { useAdminCustomizationListQuery } from '@/hooks/useAdminCustomization';
import { EditorSectionCard } from '@/components/admin/product-editor/EditorSectionCard';

const GROUP_LABELS: Record<CustomizationGroup, string> = {
  usage: 'Lens Usage',
  'lens-type': 'Lens Types & Tints',
  'lens-index': 'Lens Materials & Index',
  coating: 'Coatings',
  polarization: 'Polarization',
  addon: 'Accessories & Add-Ons',
  engraving: 'Engraving',
  'quick-select': 'Quick-Select Packages',
};

const RECOMMENDED_GROUPS: ReadonlyArray<{
  key: keyof ProductCustomizationRecommendedUpgrades;
  group: CustomizationGroup;
  label: string;
}> = [
  { key: 'quickSelectCodes', group: 'quick-select', label: 'Quick-Select Packages' },
  { key: 'lensTypeCodes', group: 'lens-type', label: 'Lens Types' },
  { key: 'lensIndexCodes', group: 'lens-index', label: 'Materials & Index' },
  { key: 'coatingCodes', group: 'coating', label: 'Coatings' },
  { key: 'addonCodes', group: 'addon', label: 'Accessories & Add-Ons' },
];

interface ProductCustomizationPanelProps {
  value: ProductCustomizationSettings;
  onChange: (next: ProductCustomizationSettings) => void;
  hasError?: boolean;
  errorMessage?: string;
}

function summarizeSettings(settings: ProductCustomizationSettings): string {
  let restrictionCount = 0;
  for (const group of CUSTOMIZATION_GROUPS) {
    restrictionCount += settings.disabledOptions?.[group]?.length ?? 0;
    if ((settings.allowedOptions?.[group]?.length ?? 0) > 0) restrictionCount += 1;
  }
  const defaultCount = settings.defaults
    ? Object.values(settings.defaults).filter((v) => v !== undefined && v !== '').length
    : 0;
  const recCount = settings.recommendedUpgrades
    ? Object.values(settings.recommendedUpgrades).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0
      )
    : 0;

  if (restrictionCount === 0 && defaultCount === 0 && recCount === 0) {
    return 'Global defaults';
  }
  const parts: string[] = [];
  if (restrictionCount > 0) {
    parts.push(`${restrictionCount} override${restrictionCount === 1 ? '' : 's'}`);
  }
  if (defaultCount > 0) {
    parts.push(`${defaultCount} default${defaultCount === 1 ? '' : 's'}`);
  }
  if (recCount > 0) {
    parts.push(`${recCount} recommended`);
  }
  return parts.join(' · ');
}

function formatPrice(priceAdd: number): string {
  if (!Number.isFinite(priceAdd) || priceAdd <= 0) return 'Included';
  return `+$${priceAdd.toFixed(2)}`;
}

function pruneEmptyGroupMap(
  map: Partial<Record<CustomizationGroup, string[]>>
): Partial<Record<CustomizationGroup, string[]>> | undefined {
  const out: Partial<Record<CustomizationGroup, string[]>> = {};
  let hasAny = false;
  for (const group of CUSTOMIZATION_GROUPS) {
    const arr = map[group];
    if (arr && arr.length > 0) {
      out[group] = Array.from(new Set(arr));
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function pruneDefaultsIfDisabled(
  defaults: ProductCustomizationDefaults | undefined,
  group: CustomizationGroup,
  isEnabledFn: (g: CustomizationGroup, code: string) => boolean
): ProductCustomizationDefaults | undefined {
  if (!defaults) return undefined;
  const next: ProductCustomizationDefaults = { ...defaults };
  if (group === 'quick-select' && next.quickSelectCode && !isEnabledFn(group, next.quickSelectCode)) {
    delete next.quickSelectCode;
  }
  if (group === 'usage' && next.usageCode && !isEnabledFn(group, next.usageCode)) {
    delete next.usageCode;
  }
  if (group === 'lens-type' && next.lensTypeCode && !isEnabledFn(group, next.lensTypeCode)) {
    delete next.lensTypeCode;
  }
  if (group === 'lens-index' && next.lensIndexCode && !isEnabledFn(group, next.lensIndexCode)) {
    delete next.lensIndexCode;
  }
  if (group === 'coating' && next.coatingCode && !isEnabledFn(group, next.coatingCode)) {
    delete next.coatingCode;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

export function ProductCustomizationPanel({
  value,
  onChange,
  hasError = false,
  errorMessage,
}: ProductCustomizationPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [openAvailability, setOpenAvailability] = useState(true);
  const [openDefaults, setOpenDefaults] = useState(false);
  const [openRecommended, setOpenRecommended] = useState(false);
  const [activeGroup, setActiveGroup] = useState<CustomizationGroup>('lens-type');
  const [searchQuery, setSearchQuery] = useState('');
  const [recSearchQuery, setRecSearchQuery] = useState('');

  const optionsQuery = useAdminCustomizationListQuery({}, expanded);
  const allOptions = useMemo(
    () => optionsQuery.data?.items ?? [],
    [optionsQuery.data?.items]
  );

  const optionsByGroup = useMemo(() => {
    const map = new Map<CustomizationGroup, CustomizationOptionDTO[]>();
    for (const g of CUSTOMIZATION_GROUPS) map.set(g, []);
    for (const opt of allOptions) {
      map.get(opt.group)?.push(opt);
    }
    return map;
  }, [allOptions]);

  const isOptionEnabled = (group: CustomizationGroup, code: string): boolean => {
    const allowed = value.allowedOptions?.[group];
    if (allowed && allowed.length > 0 && !allowed.includes(code)) return false;
    const disabled = value.disabledOptions?.[group];
    if (disabled && disabled.includes(code)) return false;
    return true;
  };

  const getGroupMode = (group: CustomizationGroup): 'all' | 'restrict' => {
    const allowed = value.allowedOptions?.[group];
    return allowed && allowed.length > 0 ? 'restrict' : 'all';
  };

  const handleSetGroupMode = (group: CustomizationGroup, mode: 'all' | 'restrict') => {
    const nextAllowed: Partial<Record<CustomizationGroup, string[]>> = {
      ...(value.allowedOptions ?? {}),
    };
    const nextDisabled: Partial<Record<CustomizationGroup, string[]>> = {
      ...(value.disabledOptions ?? {}),
    };
    if (mode === 'all') {
      delete nextAllowed[group];
    } else {
      const groupOpts = (optionsByGroup.get(group) ?? []).filter((o) => o.isActive);
      const currentlyEnabled = groupOpts
        .filter((o) => !nextDisabled[group]?.includes(o.code))
        .map((o) => o.code);
      if (currentlyEnabled.length > 0) {
        nextAllowed[group] = currentlyEnabled;
      }
      delete nextDisabled[group];
    }
    const cleanAllowed = pruneEmptyGroupMap(nextAllowed);
    const cleanDisabled = pruneEmptyGroupMap(nextDisabled);
    onChange({
      ...value,
      ...(cleanAllowed ? { allowedOptions: cleanAllowed } : { allowedOptions: undefined }),
      ...(cleanDisabled ? { disabledOptions: cleanDisabled } : { disabledOptions: undefined }),
    });
  };

  const handleToggleOption = (group: CustomizationGroup, code: string) => {
    const mode = getGroupMode(group);
    const nextAllowed: Partial<Record<CustomizationGroup, string[]>> = {
      ...(value.allowedOptions ?? {}),
    };
    const nextDisabled: Partial<Record<CustomizationGroup, string[]>> = {
      ...(value.disabledOptions ?? {}),
    };

    if (mode === 'restrict') {
      const current = new Set(nextAllowed[group] ?? []);
      if (current.has(code)) current.delete(code);
      else current.add(code);
      if (current.size > 0) {
        nextAllowed[group] = Array.from(current);
      } else {
        delete nextAllowed[group];
      }
    } else {
      const current = new Set(nextDisabled[group] ?? []);
      if (current.has(code)) current.delete(code);
      else current.add(code);
      if (current.size > 0) {
        nextDisabled[group] = Array.from(current);
      } else {
        delete nextDisabled[group];
      }
    }

    const cleanAllowed = pruneEmptyGroupMap(nextAllowed);
    const cleanDisabled = pruneEmptyGroupMap(nextDisabled);
    const checkEnabled = (g: CustomizationGroup, c: string) => {
      const allow = cleanAllowed?.[g];
      if (allow && allow.length > 0 && !allow.includes(c)) return false;
      const dis = cleanDisabled?.[g];
      if (dis && dis.includes(c)) return false;
      return true;
    };
    const nextDefaults = pruneDefaultsIfDisabled(value.defaults, group, checkEnabled);

    onChange({
      ...value,
      allowedOptions: cleanAllowed,
      disabledOptions: cleanDisabled,
      defaults: nextDefaults,
    });
  };

  const handleDefaultChange = <K extends keyof ProductCustomizationDefaults>(
    key: K,
    val: ProductCustomizationDefaults[K]
  ) => {
    const next: ProductCustomizationDefaults = { ...(value.defaults ?? {}) };
    if (val === undefined || val === '') {
      delete next[key];
    } else {
      next[key] = val;
    }
    onChange({
      ...value,
      defaults: Object.keys(next).length > 0 ? next : undefined,
    });
  };

  const handleToggleRecommended = (
    key: keyof ProductCustomizationRecommendedUpgrades,
    code: string
  ) => {
    const current = new Set(value.recommendedUpgrades?.[key] ?? []);
    if (current.has(code)) current.delete(code);
    else current.add(code);
    const nextRec: ProductCustomizationRecommendedUpgrades = {
      ...(value.recommendedUpgrades ?? {}),
    };
    if (current.size > 0) {
      nextRec[key] = Array.from(current);
    } else {
      delete nextRec[key];
    }
    onChange({
      ...value,
      recommendedUpgrades: Object.keys(nextRec).length > 0 ? nextRec : undefined,
    });
  };

  const handleResetAll = () => {
    onChange({});
  };

  const activeGroupOptions = useMemo(() => {
    const list = optionsByGroup.get(activeGroup) ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (opt) =>
        opt.name.toLowerCase().includes(q) ||
        opt.code.toLowerCase().includes(q) ||
        opt.description.toLowerCase().includes(q)
    );
  }, [optionsByGroup, activeGroup, searchQuery]);

  const summaryText = summarizeSettings(value);
  const hasAnyOverrides = summaryText !== 'Global defaults';

  const selectClass =
    'w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F8FAFB] text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15 transition-colors';

  const enabledOptionsForGroup = (group: CustomizationGroup) =>
    (optionsByGroup.get(group) ?? []).filter(
      (opt) => opt.isActive && isOptionEnabled(group, opt.code)
    );

  return (
    <EditorSectionCard
      id="section-customization"
      number="08"
      title="Customization & Defaults"
      description="Optional per-product lens overrides, default selections, and recommended upgrades."
      hasError={hasError}
      action={
        <div className="flex items-center gap-2">
          <span
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg ${
              hasAnyOverrides
                ? 'bg-[#E3F2F6] text-[#054A50]'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {summaryText}
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-[#054A50] hover:text-[#054A50] cursor-pointer transition-colors"
          >
            <span>{expanded ? 'Collapse' : 'Configure'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      }
    >
      {!expanded ? (
        <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#054A50] shrink-0" />
            <span>
              {hasAnyOverrides
                ? 'Custom lens availability, defaults, or recommended upgrades are active for this frame.'
                : 'Using all active global customization options from /admin/customization.'}
            </span>
          </div>
          {hasAnyOverrides && (
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-rose-700 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset to Global
            </button>
          )}
        </div>
      ) : optionsQuery.isLoading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#054A50]" />
          <span>Loading customization options…</span>
        </div>
      ) : optionsQuery.isError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          Unable to load customization catalog right now. Please try again.
        </div>
      ) : (
        <div className="space-y-4">
          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
              {errorMessage}
            </div>
          )}

          {hasAnyOverrides && (
            <div className="flex items-center justify-between rounded-xl bg-[#E3F2F6]/60 border border-[#054A50]/15 px-4 py-2.5 text-xs text-[#054A50]">
              <span className="font-medium">
                Product-specific overrides active: <strong>{summaryText}</strong>
              </span>
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1 font-bold hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset all to global
              </button>
            </div>
          )}

          {/* 1. Lens & Customization Availability */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <button
              type="button"
              aria-expanded={openAvailability}
              onClick={() => setOpenAvailability((p) => !p)}
              className="w-full px-4 py-3 bg-[#F8FAFB] flex items-center justify-between text-left cursor-pointer hover:bg-slate-100/70 transition-colors"
            >
              <div>
                <p className="font-display font-bold text-sm text-slate-900">
                  Lens &amp; Customization Availability
                </p>
                <p className="text-[11px] text-slate-500">
                  Enable or disable individual options, or restrict a group to selected options only.
                </p>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                  openAvailability ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openAvailability && (
              <div className="p-4 space-y-4 border-t border-slate-200">
                <div className="flex flex-wrap gap-1.5">
                  {CUSTOMIZATION_GROUPS.map((group) => {
                    const disabledCount = value.disabledOptions?.[group]?.length ?? 0;
                    const restrictedCount = value.allowedOptions?.[group]?.length ?? 0;
                    const hasMod = disabledCount > 0 || restrictedCount > 0;
                    const selected = activeGroup === group;
                    return (
                      <button
                        key={group}
                        type="button"
                        onClick={() => {
                          setActiveGroup(group);
                          setSearchQuery('');
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          selected
                            ? 'bg-[#054A50] text-white border-[#054A50]'
                            : hasMod
                              ? 'bg-[#E3F2F6] text-[#054A50] border-[#054A50]/30'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-[#054A50]/50'
                        }`}
                      >
                        <span>{GROUP_LABELS[group]}</span>
                        {hasMod && (
                          <span
                            className={`text-[10px] font-bold px-1 rounded tabular-nums ${
                              selected ? 'bg-white/20 text-white' : 'bg-[#054A50] text-white'
                            }`}
                          >
                            {restrictedCount > 0 ? `${restrictedCount} only` : `-${disabledCount}`}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                  <div className="relative flex-1 max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Search ${GROUP_LABELS[activeGroup].toLowerCase()}…`}
                      className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#054A50]"
                    />
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSetGroupMode(activeGroup, 'all')}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                        getGroupMode(activeGroup) === 'all'
                          ? 'bg-white text-[#054A50] shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      All global options
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetGroupMode(activeGroup, 'restrict')}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                        getGroupMode(activeGroup) === 'restrict'
                          ? 'bg-white text-[#054A50] shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Selected only
                    </button>
                  </div>
                </div>

                {activeGroupOptions.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">
                    No matching options found in {GROUP_LABELS[activeGroup]}.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeGroupOptions.map((opt) => {
                      const enabled = isOptionEnabled(activeGroup, opt.code);
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => handleToggleOption(activeGroup, opt.code)}
                          disabled={!opt.isActive}
                          className={`text-left p-3 rounded-xl border transition-colors flex items-start justify-between gap-2.5 ${
                            !opt.isActive
                              ? 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
                              : enabled
                                ? 'border-[#054A50]/40 bg-[#E3F2F6]/35 hover:border-[#054A50] cursor-pointer'
                                : 'border-slate-200 bg-white hover:border-slate-300 cursor-pointer'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {opt.name}
                              </span>
                              {!opt.isActive && (
                                <span className="text-[10px] font-bold uppercase text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                                  Global inactive
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {opt.code} · {formatPrice(opt.priceAdd)}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-md ${
                              !opt.isActive
                                ? 'bg-slate-200 text-slate-600'
                                : enabled
                                  ? 'bg-[#054A50] text-white'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {opt.isActive && enabled && <Check className="w-3 h-3" />}
                            {!opt.isActive ? 'Off globally' : enabled ? 'Enabled' : 'Disabled'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. Default Selections */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <button
              type="button"
              aria-expanded={openDefaults}
              onClick={() => setOpenDefaults((p) => !p)}
              className="w-full px-4 py-3 bg-[#F8FAFB] flex items-center justify-between text-left cursor-pointer hover:bg-slate-100/70 transition-colors"
            >
              <div>
                <p className="font-display font-bold text-sm text-slate-900">
                  Default Selections
                </p>
                <p className="text-[11px] text-slate-500">
                  Pre-selected lens options shown first on PDP, Quick View, and the Lens Customizer.
                </p>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                  openDefaults ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openDefaults && (
              <div className="p-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Quick-Select Package
                  </label>
                  <select
                    value={value.defaults?.quickSelectCode ?? ''}
                    onChange={(e) =>
                      handleDefaultChange('quickSelectCode', e.target.value || undefined)
                    }
                    className={selectClass}
                  >
                    <option value="">Use catalog default</option>
                    {enabledOptionsForGroup('quick-select').map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.name} ({formatPrice(opt.priceAdd)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Lens Usage
                  </label>
                  <select
                    value={value.defaults?.usageCode ?? ''}
                    onChange={(e) =>
                      handleDefaultChange('usageCode', e.target.value || undefined)
                    }
                    className={selectClass}
                  >
                    <option value="">Use catalog default</option>
                    {enabledOptionsForGroup('usage').map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.name} ({formatPrice(opt.priceAdd)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Lens Type
                  </label>
                  <select
                    value={value.defaults?.lensTypeCode ?? ''}
                    onChange={(e) =>
                      handleDefaultChange('lensTypeCode', e.target.value || undefined)
                    }
                    className={selectClass}
                  >
                    <option value="">Use frame default</option>
                    {enabledOptionsForGroup('lens-type').map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.name} ({formatPrice(opt.priceAdd)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Material &amp; Index
                  </label>
                  <select
                    value={value.defaults?.lensIndexCode ?? ''}
                    onChange={(e) =>
                      handleDefaultChange('lensIndexCode', e.target.value || undefined)
                    }
                    className={selectClass}
                  >
                    <option value="">Use catalog default</option>
                    {enabledOptionsForGroup('lens-index').map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.name} ({formatPrice(opt.priceAdd)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Lens Coating
                  </label>
                  <select
                    value={value.defaults?.coatingCode ?? ''}
                    onChange={(e) =>
                      handleDefaultChange('coatingCode', e.target.value || undefined)
                    }
                    className={selectClass}
                  >
                    <option value="">Use catalog default</option>
                    {enabledOptionsForGroup('coating').map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.name} ({formatPrice(opt.priceAdd)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Polarization Default
                  </label>
                  <select
                    value={
                      value.defaults?.isPolarized === undefined
                        ? ''
                        : value.defaults.isPolarized
                          ? 'yes'
                          : 'no'
                    }
                    onChange={(e) =>
                      handleDefaultChange(
                        'isPolarized',
                        e.target.value === '' ? undefined : e.target.value === 'yes'
                      )
                    }
                    className={selectClass}
                  >
                    <option value="">Use lens type default</option>
                    <option value="yes">Polarized on by default</option>
                    <option value="no">Polarized off by default</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* 3. Recommended Upgrades */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <button
              type="button"
              aria-expanded={openRecommended}
              onClick={() => setOpenRecommended((p) => !p)}
              className="w-full px-4 py-3 bg-[#F8FAFB] flex items-center justify-between text-left cursor-pointer hover:bg-slate-100/70 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#054A50] shrink-0" />
                <div>
                  <p className="font-display font-bold text-sm text-slate-900">
                    Recommended Upgrades
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Highlight specific upgrades with a &ldquo;Recommended&rdquo; badge for this frame.
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                  openRecommended ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openRecommended && (
              <div className="p-4 border-t border-slate-200 space-y-4">
                <div className="relative max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={recSearchQuery}
                    onChange={(e) => setRecSearchQuery(e.target.value)}
                    placeholder="Filter upgrade options…"
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#054A50]"
                  />
                </div>

                {RECOMMENDED_GROUPS.map(({ key, group, label }) => {
                  const selectedCodes = value.recommendedUpgrades?.[key] ?? [];
                  const q = recSearchQuery.trim().toLowerCase();
                  const opts = enabledOptionsForGroup(group).filter(
                    (o) =>
                      !q ||
                      o.name.toLowerCase().includes(q) ||
                      o.code.toLowerCase().includes(q)
                  );
                  if (opts.length === 0) return null;
                  return (
                    <div key={key} className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {label}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {opts.map((opt) => {
                          const isSelected = selectedCodes.includes(opt.code);
                          return (
                            <button
                              key={opt.code}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => handleToggleRecommended(key, opt.code)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                                isSelected
                                  ? 'bg-[#054A50] text-white border-[#054A50]'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-[#054A50]/50'
                              }`}
                            >
                              {isSelected ? (
                                <X className="w-3 h-3" />
                              ) : (
                                <Sparkles className="w-3 h-3 opacity-60" />
                              )}
                              <span>{opt.name}</span>
                              <span className="text-[10px] opacity-75">
                                {formatPrice(opt.priceAdd)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </EditorSectionCard>
  );
}
