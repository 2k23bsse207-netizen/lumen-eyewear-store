'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useAdmin } from '@/context/AdminContext';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import {
  useAdminCustomizationListQuery,
  useCreateCustomizationOptionMutation,
  useReorderCustomizationOptionsMutation,
  useSetCustomizationOptionStatusMutation,
  useUpdateCustomizationOptionMutation,
} from '@/hooks/useAdminCustomization';
import {
  CUSTOMIZATION_GROUP_META,
  formatOptionPrice,
  getCustomizationGroupMeta,
  type AdminCustomizationCreateInput,
  type AdminCustomizationOptionRecord,
  type AdminCustomizationProductRef,
  type AdminCustomizationStatusFilter,
} from '@/lib/adminCustomizationShared';
import {
  findCompatibilityConflicts,
  validateCustomizationConfigForGroup,
  type CustomizationCompatibilityRules,
  type CustomizationGroup,
  type CustomizationOptionConfig,
  type CustomizationScopeType,
} from '@/types/customization';
import { OptionGroupFields } from '@/components/admin/customization/OptionGroupFields';
import { OptionCompatibilityEditor } from '@/components/admin/customization/OptionCompatibilityEditor';
import { OptionCustomerPreview } from '@/components/admin/customization/OptionCustomerPreview';
import { CreateOptionModal } from '@/components/admin/customization/CreateOptionModal';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#DCE3E3] bg-white px-3 py-2 text-[13px] text-[#0B1F22] placeholder:text-slate-400 focus:border-[#054A50] focus:outline-none focus:ring-2 focus:ring-[#054A50]/12 transition-[border-color,box-shadow]';
const LABEL_CLASS = 'block text-xs font-semibold text-slate-700 mb-1.5';

type ScopeFilter = 'all' | CustomizationScopeType;

interface FeedbackBanner {
  tone: 'success' | 'error';
  message: string;
}

interface OptionDraft {
  name: string;
  description: string;
  badge: string;
  priceInput: string;
  displayOrderInput: string;
  scopeType: CustomizationScopeType;
  categoryTags: string[];
  productIds: string[];
  config: CustomizationOptionConfig;
  compatibility: CustomizationCompatibilityRules;
}

function buildDraftFromOption(option: AdminCustomizationOptionRecord): OptionDraft {
  const clonedConfig = structuredClone(option.config);
  if (option.group === 'lens-type' && clonedConfig && typeof clonedConfig === 'object') {
    delete (clonedConfig as { polarizedUpcharge?: unknown }).polarizedUpcharge;
  }
  return {
    name: option.name,
    description: option.description ?? '',
    badge: option.badge ?? '',
    priceInput: String(option.priceAdd ?? 0),
    displayOrderInput: String(option.displayOrder ?? 0),
    scopeType: option.scopeType,
    categoryTags: [...(option.categoryTags ?? [])],
    productIds: [...(option.productIds ?? [])],
    config: clonedConfig,
    compatibility: structuredClone(option.compatibility ?? {}),
  };
}

function formatScopeSummary(option: AdminCustomizationOptionRecord): string {
  if (option.scopeType === 'global') return 'All products';
  if (option.scopeType === 'category') {
    const count = option.categoryTags.length;
    return count === 1 ? `1 category (${option.categoryTags[0]})` : `${count} categories`;
  }
  const count = option.productIds.length;
  return count === 1 ? '1 product' : `${count} products`;
}

function countCompatibilityRules(rules?: CustomizationCompatibilityRules): number {
  if (!rules) return 0;
  let total = 0;
  if (rules.allowedUsageCodes?.length) total += 1;
  if (rules.excludedUsageCodes?.length) total += 1;
  if (rules.allowedLensTypeCodes?.length) total += 1;
  if (rules.excludedLensTypeCodes?.length) total += 1;
  if (rules.allowedLensIndexCodes?.length) total += 1;
  if (rules.excludedLensIndexCodes?.length) total += 1;
  if (rules.allowedCoatingCodes?.length) total += 1;
  if (rules.excludedCoatingCodes?.length) total += 1;
  if (rules.requiresPolarized) total += 1;
  if (rules.requiresRx) total += 1;
  return total;
}

interface OptionCardProps {
  option: AdminCustomizationOptionRecord;
  index: number;
  totalInGroup: number;
  canReorder: boolean;
  reorderDisabledReason: string;
  showGroupLabel: boolean;
  isExpanded: boolean;
  isReordering: boolean;
  isTogglingStatus: boolean;
  isSaving: boolean;
  confirmingDeactivate: boolean;
  allOptions: AdminCustomizationOptionRecord[];
  products: AdminCustomizationProductRef[];
  onToggleExpand: () => void;
  onMove: (direction: 'up' | 'down') => void;
  onNavigateGroup: (group: CustomizationGroup) => void;
  onRequestDeactivate: () => void;
  onCancelDeactivate: () => void;
  onConfirmStatus: (nextActive: boolean) => void;
  onSave: (draft: OptionDraft) => Promise<void>;
}

function OptionCard({
  option,
  index,
  totalInGroup,
  canReorder,
  reorderDisabledReason,
  showGroupLabel,
  isExpanded,
  isReordering,
  isTogglingStatus,
  isSaving,
  confirmingDeactivate,
  allOptions,
  products,
  onToggleExpand,
  onMove,
  onNavigateGroup,
  onRequestDeactivate,
  onCancelDeactivate,
  onConfirmStatus,
  onSave,
}: OptionCardProps) {
  const [draft, setDraft] = useState<OptionDraft>(() => buildDraftFromOption(option));
  const [localError, setLocalError] = useState<string | null>(null);
  const groupMeta = getCustomizationGroupMeta(option.group);

  // Keep collapsed drafts in sync when option updates after save or refetch.
  useEffect(() => {
    if (!isExpanded) {
      setDraft(buildDraftFromOption(option));
      setLocalError(null);
    }
  }, [option, isExpanded]);

  const handleToggle = () => {
    if (!isExpanded) {
      setDraft(buildDraftFromOption(option));
      setLocalError(null);
    }
    onToggleExpand();
  };

  const parsedPrice = Number.parseFloat(draft.priceInput);
  const safePrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0;
  const compatRuleCount = countCompatibilityRules(option.compatibility);

  const handleSave = async () => {
    setLocalError(null);
    const trimmedName = draft.name.trim();
    if (!trimmedName) {
      setLocalError('Option name cannot be empty.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || parsedPrice > 10_000) {
      setLocalError('Price adjustment must be a number between $0 and $10,000.');
      return;
    }
    const parsedOrder = Number.parseInt(draft.displayOrderInput, 10);
    if (!Number.isFinite(parsedOrder) || parsedOrder < 0 || parsedOrder > 10_000) {
      setLocalError('Display order must be a whole number between 0 and 10,000.');
      return;
    }
    if (draft.scopeType === 'category' && draft.categoryTags.length === 0) {
      setLocalError('Add at least one category tag for category-scoped options.');
      return;
    }
    if (draft.scopeType === 'product' && draft.productIds.length === 0) {
      setLocalError('Select at least one product for product-scoped options.');
      return;
    }

    const configToCheck = structuredClone(draft.config);
    if (option.group === 'polarization') {
      (configToCheck as { defaultUpcharge: number }).defaultUpcharge =
        Math.round(parsedPrice * 100) / 100;
    }
    if (option.group === 'lens-type') {
      delete (configToCheck as { polarizedUpcharge?: unknown }).polarizedUpcharge;
    }

    const configCheck = validateCustomizationConfigForGroup(option.group, configToCheck);
    if (!configCheck.valid || !configCheck.data) {
      setLocalError(configCheck.error || 'Please review the option-specific settings.');
      return;
    }

    const conflict = findCompatibilityConflicts(draft.compatibility);
    if (conflict) {
      setLocalError(conflict);
      return;
    }

    try {
      await onSave({
        ...draft,
        name: trimmedName,
        config: configCheck.data,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to save option.');
    }
  };

  return (
    <article
      className={`rounded-2xl border transition-all duration-150 ${
        isExpanded
          ? 'border-[#054A50]/35 bg-white shadow-[0_4px_18px_rgba(5,40,44,0.06)]'
          : option.isActive
          ? 'border-[#E5EAEA] bg-white shadow-[0_1px_2px_rgba(5,25,28,0.025)] hover:border-[#CFDADA]'
          : 'border-[#E8EDED] bg-[#FAFBFB] hover:border-[#CFDADA]'
      }`}
    >
      {/* Collapsed Option Row */}
      <div className="px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
        <div className="min-w-0 space-y-1 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h3
              className={`text-sm font-semibold leading-snug ${
                option.isActive ? 'text-slate-950' : 'text-slate-600'
              }`}
            >
              {option.name}
            </h3>
            <span
              className={`text-[11px] font-semibold ${
                option.isActive ? 'text-[#054A50]' : 'text-slate-500'
              }`}
            >
              {option.isActive ? 'Active' : 'Inactive'}
            </span>
            {option.badge && (
              <span className="text-[11px] font-medium text-slate-500">
                · {option.badge}
              </span>
            )}
          </div>

          {option.description && (
            <p className="text-xs text-slate-500 line-clamp-1 max-w-2xl">
              {option.description}
            </p>
          )}

          <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            {showGroupLabel && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateGroup(option.group)}
                  className="font-semibold text-[#054A50] hover:underline cursor-pointer"
                >
                  {groupMeta.shortLabel}
                </button>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="font-mono text-slate-600">{option.code}</span>
            <span aria-hidden="true">·</span>
            <span>Order {option.displayOrder}</span>
            <span aria-hidden="true">·</span>
            <span>{formatScopeSummary(option)}</span>
            {compatRuleCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {compatRuleCount} rule{compatRuleCount === 1 ? '' : 's'}
                </span>
              </>
            )}
          </p>
        </div>

        {/* Right Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`text-sm font-semibold tabular-nums mr-1 min-w-[74px] text-right ${
              option.priceAdd > 0 ? 'text-slate-950' : 'text-slate-600'
            }`}
          >
            {formatOptionPrice(option.priceAdd)}
          </span>

          {/* Reorder arrows */}
          <div className="flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
            <button
              type="button"
              disabled={!canReorder || isReordering || index === 0}
              onClick={() => onMove('up')}
              aria-label={`Move ${option.name} up`}
              title={canReorder ? 'Move option up' : reorderDisabledReason}
              className="p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-4 bg-slate-200" aria-hidden="true" />
            <button
              type="button"
              disabled={!canReorder || isReordering || index >= totalInGroup - 1}
              onClick={() => onMove('down')}
              aria-label={`Move ${option.name} down`}
              title={canReorder ? 'Move option down' : reorderDisabledReason}
              className="p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Deactivate / Reactivate with inline confirmation */}
          {option.isActive ? (
            confirmingDeactivate ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isTogglingStatus}
                  onClick={() => onConfirmStatus(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {isTogglingStatus ? 'Saving...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  disabled={isTogglingStatus}
                  onClick={onCancelDeactivate}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isTogglingStatus}
                onClick={onRequestDeactivate}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-rose-300 hover:text-rose-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                Deactivate
              </button>
            )
          ) : (
            <button
              type="button"
              disabled={isTogglingStatus}
              onClick={() => onConfirmStatus(true)}
              className="px-3 py-1.5 rounded-lg border border-[#054A50]/30 bg-[#E3F2F6]/60 text-xs font-semibold text-[#054A50] hover:bg-[#E3F2F6] transition-colors cursor-pointer whitespace-nowrap"
            >
              {isTogglingStatus ? 'Saving...' : 'Reactivate'}
            </button>
          )}

          {/* Edit / Close Toggle */}
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={handleToggle}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              isExpanded
                ? 'border-[#054A50] bg-[#054A50] text-white hover:bg-[#03373C]'
                : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <span>{isExpanded ? 'Close' : 'Edit'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expanded Inline Editor */}
      {isExpanded && (
        <div className="border-t border-slate-100 px-4 sm:px-6 py-5 space-y-6 bg-white rounded-b-xl">
          {localError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{localError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_312px] gap-6 xl:gap-8 items-start">
            <div className="space-y-6 min-w-0">
              {/* Section 1: Basic Details & Pricing */}
              <section className="space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Basic Details &amp; Pricing
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor={`opt-${option.id}-name`} className={LABEL_CLASS}>
                      Option Name
                    </label>
                    <input
                      id={`opt-${option.id}-name`}
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <span className={LABEL_CLASS}>Immutable Code</span>
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-600 h-[38px]">
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{option.code}</span>
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor={`opt-${option.id}-desc`} className={LABEL_CLASS}>
                    Customer Description
                  </label>
                  <textarea
                    id={`opt-${option.id}-desc`}
                    rows={2}
                    value={draft.description}
                    onChange={(e) =>
                      setDraft({ ...draft, description: e.target.value })
                    }
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor={`opt-${option.id}-price`} className={LABEL_CLASS}>
                      Price Add-On (USD)
                    </label>
                    <input
                      id={`opt-${option.id}-price`}
                      type="number"
                      min={0}
                      max={10000}
                      step="0.01"
                      value={draft.priceInput}
                      onChange={(e) =>
                        setDraft({ ...draft, priceInput: e.target.value })
                      }
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label htmlFor={`opt-${option.id}-order`} className={LABEL_CLASS}>
                      Display Order
                    </label>
                    <input
                      id={`opt-${option.id}-order`}
                      type="number"
                      min={0}
                      max={10000}
                      step={1}
                      value={draft.displayOrderInput}
                      onChange={(e) =>
                        setDraft({ ...draft, displayOrderInput: e.target.value })
                      }
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label htmlFor={`opt-${option.id}-badge`} className={LABEL_CLASS}>
                      Badge Label (optional)
                    </label>
                    <input
                      id={`opt-${option.id}-badge`}
                      type="text"
                      value={draft.badge}
                      onChange={(e) => setDraft({ ...draft, badge: e.target.value })}
                      placeholder="e.g. Most Popular"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </section>

              {/* Section 2: Group-specific Settings */}
              <section className="space-y-4 border-t border-slate-100 pt-5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {groupMeta.shortLabel} Settings
                </h4>
                <OptionGroupFields
                  group={option.group}
                  config={draft.config}
                  priceAdd={safePrice}
                  onChange={(nextConfig) => setDraft({ ...draft, config: nextConfig })}
                  idPrefix={`opt-${option.id}`}
                  onNavigateGroup={onNavigateGroup}
                />
              </section>

              {/* Section 3: Scope & Compatibility */}
              <section className="border-t border-slate-100 pt-5">
                <OptionCompatibilityEditor
                  idPrefix={`opt-${option.id}`}
                  scopeType={draft.scopeType}
                  categoryTags={draft.categoryTags}
                  productIds={draft.productIds}
                  compatibility={draft.compatibility}
                  allOptions={allOptions}
                  products={products}
                  onScopeChange={(next) =>
                    setDraft({
                      ...draft,
                      scopeType: next.scopeType,
                      categoryTags: next.categoryTags,
                      productIds: next.productIds,
                    })
                  }
                  onCompatibilityChange={(nextCompat) =>
                    setDraft({ ...draft, compatibility: nextCompat })
                  }
                />
              </section>
            </div>

            {/* Right Sidebar: Sticky Live Customer Preview */}
            <aside className="xl:sticky xl:top-24 pt-1">
              <OptionCustomerPreview
                group={option.group}
                name={draft.name}
                description={draft.description}
                badge={draft.badge}
                priceAdd={safePrice}
                isActive={option.isActive}
                config={draft.config}
              />
            </aside>
          </div>

          {/* Save / Cancel Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-[11px] text-slate-500">
              Saving updates pricing and availability immediately across the storefront, cart, and checkout.
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setDraft(buildDraftFromOption(option));
                  setLocalError(null);
                  onToggleExpand();
                }}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className="px-4 py-2 rounded-lg bg-[#054A50] text-xs font-semibold text-white hover:bg-[#03373C] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {isSaving ? 'Saving Changes...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

export function AdminCustomizationClient() {
  const { hasHydrated, isAdminAuthenticated } = useAdmin();
  const listQuery = useAdminCustomizationListQuery({}, hasHydrated && isAdminAuthenticated);

  const createMutation = useCreateCustomizationOptionMutation();
  const updateMutation = useUpdateCustomizationOptionMutation();
  const statusMutation = useSetCustomizationOptionStatusMutation();
  const reorderMutation = useReorderCustomizationOptionsMutation();

  const [activeGroup, setActiveGroup] = useState<CustomizationGroup>('usage');
  const [statusFilter, setStatusFilter] = useState<AdminCustomizationStatusFilter>('all');
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchAllGroups, setSearchAllGroups] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const data = listQuery.data;
  const allOptions = useMemo(() => data?.items ?? [], [data?.items]);
  const products = useMemo(() => data?.products ?? [], [data?.products]);

  const scopedCount = useMemo(
    () => allOptions.filter((item) => item.scopeType !== 'global').length,
    [allOptions]
  );

  const groupOrderIndex = useMemo(() => {
    const map = new Map<CustomizationGroup, number>();
    CUSTOMIZATION_GROUP_META.forEach((meta, idx) => map.set(meta.id, idx));
    return map;
  }, []);

  const groupOptions = useMemo(() => {
    return allOptions
      .filter((item) => item.group === activeGroup)
      .sort((a, b) => a.displayOrder - b.displayOrder || a.code.localeCompare(b.code));
  }, [allOptions, activeGroup]);

  const isFiltered =
    statusFilter !== 'all' ||
    scopeFilter !== 'all' ||
    searchQuery.trim().length > 0 ||
    searchAllGroups;

  const baseOptions = useMemo(() => {
    if (searchAllGroups) {
      return [...allOptions].sort(
        (a, b) =>
          (groupOrderIndex.get(a.group) ?? 99) - (groupOrderIndex.get(b.group) ?? 99) ||
          a.displayOrder - b.displayOrder ||
          a.code.localeCompare(b.code)
      );
    }
    return groupOptions;
  }, [allOptions, groupOptions, groupOrderIndex, searchAllGroups]);

  const visibleOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseOptions.filter((item) => {
      if (statusFilter === 'active' && !item.isActive) return false;
      if (statusFilter === 'inactive' && item.isActive) return false;
      if (scopeFilter !== 'all' && item.scopeType !== scopeFilter) return false;
      if (q) {
        const haystack =
          `${item.name} ${item.code} ${item.description} ${item.badge ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [baseOptions, statusFilter, scopeFilter, searchQuery]);

  // Helpful cross-group hit count when active tab search returns zero results.
  const otherGroupMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (searchAllGroups || !q) return 0;
    return allOptions.filter((item) => {
      if (item.group === activeGroup) return false;
      if (statusFilter === 'active' && !item.isActive) return false;
      if (statusFilter === 'inactive' && item.isActive) return false;
      if (scopeFilter !== 'all' && item.scopeType !== scopeFilter) return false;
      const haystack =
        `${item.name} ${item.code} ${item.description} ${item.badge ?? ''}`.toLowerCase();
      return haystack.includes(q);
    }).length;
  }, [allOptions, activeGroup, searchAllGroups, searchQuery, statusFilter, scopeFilter]);

  const activeGroupMeta = getCustomizationGroupMeta(activeGroup);

  const nextDisplayOrder = useMemo(() => {
    if (groupOptions.length === 0) return 10;
    const maxOrder = Math.max(...groupOptions.map((o) => o.displayOrder ?? 0));
    return Math.ceil((maxOrder + 10) / 10) * 10;
  }, [groupOptions]);

  const showSuccess = (message: string) => setFeedback({ tone: 'success', message });
  const showError = (message: string) => setFeedback({ tone: 'error', message });

  const handleNavigateGroup = (nextGroup: CustomizationGroup) => {
    setActiveGroup(nextGroup);
    setSearchAllGroups(false);
    setExpandedId(null);
    setConfirmDeactivateId(null);
    setSearchQuery('');
    setStatusFilter('all');
    setScopeFilter('all');
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setScopeFilter('all');
    setSearchAllGroups(false);
  };

  const handleCreate = async (input: AdminCustomizationCreateInput) => {
    const result = await createMutation.mutateAsync(input);
    setCreateOpen(false);
    setExpandedId(result.option.id);
    showSuccess(`Created "${result.option.name}" (${result.option.code}).`);
  };

  const handleSave = async (option: AdminCustomizationOptionRecord, draft: OptionDraft) => {
    const priceAdd = Math.round(Number.parseFloat(draft.priceInput) * 100) / 100;
    const displayOrder = Number.parseInt(draft.displayOrderInput, 10);
    const trimmedBadge = draft.badge.trim();

    const result = await updateMutation.mutateAsync({
      id: option.id,
      input: {
        name: draft.name.trim(),
        description: draft.description.trim(),
        badge: trimmedBadge.length > 0 ? trimmedBadge : null,
        priceAdd,
        displayOrder,
        scopeType: draft.scopeType,
        categoryTags: draft.scopeType === 'category' ? draft.categoryTags : [],
        productIds: draft.scopeType === 'product' ? draft.productIds : [],
        config: draft.config,
        compatibility: draft.compatibility,
      },
    });
    setExpandedId(null);
    showSuccess(`Saved changes to "${result.option.name}".`);
  };

  const handleStatusChange = async (
    option: AdminCustomizationOptionRecord,
    nextActive: boolean
  ) => {
    try {
      const result = await statusMutation.mutateAsync({
        id: option.id,
        isActive: nextActive,
      });
      setConfirmDeactivateId(null);
      showSuccess(
        nextActive
          ? `Reactivated "${result.option.name}".`
          : `Deactivated "${result.option.name}". Existing orders remain unchanged.`
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to update option status.');
    }
  };

  const handleMove = async (optionId: string, direction: 'up' | 'down') => {
    if (isFiltered) return;
    const orderedIds = groupOptions.map((o) => o.id);
    const idx = orderedIds.indexOf(optionId);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= orderedIds.length) return;
    const nextOrder = [...orderedIds];
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(targetIdx, 0, moved!);

    try {
      await reorderMutation.mutateAsync({
        group: activeGroup,
        orderedIds: nextOrder,
      });
      showSuccess(`Updated display order for ${activeGroupMeta.label}.`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to reorder options.');
    }
  };

  const summary = data?.summary;
  const reorderDisabledReason = searchAllGroups
    ? 'Switch back to a single group to reorder display order'
    : 'Clear filters to reorder options in this group';

  return (
    <AdminGuardLayout>
      <div className="space-y-6">
        {/* Page Header — aligned with AdminProductsClient / AdminDashboardClient */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display font-bold text-[26px] leading-tight tracking-[-0.02em] text-[#0B1F22]">
              Customization
            </h1>
            <p className="text-[13px] text-slate-500 mt-1 tabular-nums">
              {listQuery.isLoading || !summary
                ? 'Loading lens and customization catalog...'
                : `${summary.total} options across 8 groups · ${summary.active} active · ${summary.inactive} inactive · ${scopedCount} scoped`}
            </p>
          </div>

          <button
            type="button"
            disabled={listQuery.isLoading}
            onClick={() => setCreateOpen(true)}
            className="self-start sm:self-auto inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#054A50] text-[13px] font-semibold text-white hover:bg-[#03373C] shadow-[0_1px_2px_rgba(5,74,80,0.18)] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add {activeGroupMeta.shortLabel} Option</span>
          </button>
        </header>

        {/* Inline Feedback Banner */}
        {feedback && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
              feedback.tone === 'success'
                ? 'border-[#054A50]/25 bg-[#E3F2F6]/70 text-[#054A50]'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <span className="flex items-center gap-2">
              {feedback.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              {feedback.message}
            </span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-semibold underline cursor-pointer shrink-0 whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 8-Group Category Tab Strip */}
        <nav
          role="tablist"
          aria-label="Customization groups"
          className="flex items-center gap-1 overflow-x-auto border-b border-slate-200"
        >
          {CUSTOMIZATION_GROUP_META.map((tab) => {
            const counts = data?.countsByGroup?.[tab.id];
            const isActive = !searchAllGroups && tab.id === activeGroup;
            const hasInactive = Boolean(counts && counts.inactive > 0);
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleNavigateGroup(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2.5 text-sm whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[#054A50] text-[#054A50] font-semibold'
                    : 'border-transparent text-slate-600 font-medium hover:text-slate-950 hover:border-slate-300'
                }`}
              >
                <span>{tab.shortLabel}</span>
                {counts && (
                  <span
                    className={`text-[11px] font-medium tabular-nums ${
                      isActive
                        ? 'text-[#054A50]/80'
                        : hasInactive
                        ? 'text-amber-700'
                        : 'text-slate-400'
                    }`}
                    title={
                      hasInactive
                        ? `${counts.active} active, ${counts.inactive} inactive`
                        : `${counts.active} active`
                    }
                  >
                    {counts.active}/{counts.total}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Unified Section Heading & Filter Toolbar */}
        <section className="rounded-2xl border border-[#E5EAEA] bg-white p-5 shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.02)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B1F22]">
                {searchAllGroups ? 'All Customization Groups' : activeGroupMeta.label}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {searchAllGroups
                  ? 'Searching and filtering across all 8 customization groups.'
                  : activeGroupMeta.description}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer shrink-0 whitespace-nowrap">
              <input
                type="checkbox"
                checked={searchAllGroups}
                onChange={(e) => {
                  setSearchAllGroups(e.target.checked);
                  setExpandedId(null);
                  setConfirmDeactivateId(null);
                }}
                className="rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
              />
              Show all groups
            </label>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    searchAllGroups
                      ? 'Search any option name, code, or badge...'
                      : `Search ${activeGroupMeta.shortLabel.toLowerCase()} options...`
                  }
                  aria-label="Search customization options"
                  className={`${INPUT_CLASS} h-9 pl-9 pr-8 py-1.5 text-xs`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="p-0.5 text-slate-400 hover:text-slate-700 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={scopeFilter}
                onChange={(e) => setScopeFilter(e.target.value as ScopeFilter)}
                aria-label="Filter by availability scope"
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#054A50] focus:outline-none focus:ring-2 focus:ring-[#054A50]/15 cursor-pointer"
              >
                <option value="all">All scopes</option>
                <option value="global">Global (all products)</option>
                <option value="category">Category-scoped</option>
                <option value="product">Product-scoped</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div
                role="group"
                aria-label="Filter by status"
                className="inline-flex rounded-lg border border-slate-200 bg-slate-50/70 p-0.5 shrink-0"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'active', label: 'Active' },
                    { id: 'inactive', label: 'Inactive' },
                  ] as const
                ).map((opt) => {
                  const selected = statusFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setStatusFilter(opt.id)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'bg-[#054A50] text-white'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {isFiltered && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-semibold text-slate-600 hover:text-[#054A50] underline underline-offset-2 cursor-pointer whitespace-nowrap"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Loading State — geometry matched to collapsed option rows */}
        {listQuery.isLoading && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading customization options">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="rounded-xl border border-slate-200 bg-white px-5 py-4 flex items-center justify-between gap-4 animate-pulse"
              >
                <div className="space-y-2 flex-1 max-w-lg">
                  <div className="h-4 w-44 rounded bg-slate-200" />
                  <div className="h-3 w-72 max-w-full rounded bg-slate-100" />
                  <div className="h-3 w-52 rounded bg-slate-100" />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="h-4 w-16 rounded bg-slate-200" />
                  <div className="h-8 w-16 rounded-lg bg-slate-100" />
                  <div className="h-8 w-20 rounded-lg bg-slate-100" />
                  <div className="h-8 w-16 rounded-lg bg-slate-200" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {listQuery.isError && !listQuery.isLoading && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-rose-900">
                Unable to load customization options
              </p>
              <p className="text-xs text-rose-700">
                {listQuery.error instanceof Error
                  ? listQuery.error.message
                  : 'An unexpected error occurred.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void listQuery.refetch()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-rose-300 bg-white text-xs font-semibold text-rose-800 hover:bg-rose-50 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}

        {/* Empty State */}
        {!listQuery.isLoading && !listQuery.isError && visibleOptions.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900">
              {isFiltered
                ? 'No options match your current filters'
                : `No ${activeGroupMeta.label.toLowerCase()} options yet`}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {otherGroupMatches > 0
                ? `${otherGroupMatches} matching option${otherGroupMatches === 1 ? '' : 's'} found in other groups.`
                : isFiltered
                ? 'Try clearing your search query, scope, or status filter.'
                : 'Create your first option in this group to configure pricing and availability.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {otherGroupMatches > 0 && (
                <button
                  type="button"
                  onClick={() => setSearchAllGroups(true)}
                  className="px-4 py-2 rounded-lg bg-[#054A50] text-xs font-semibold text-white hover:bg-[#03373C] cursor-pointer whitespace-nowrap"
                >
                  View all {otherGroupMatches} matches
                </button>
              )}
              {isFiltered ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#054A50] text-xs font-semibold text-white hover:bg-[#03373C] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Option
                </button>
              )}
            </div>
          </div>
        )}

        {/* Option Cards List */}
        {!listQuery.isLoading && !listQuery.isError && visibleOptions.length > 0 && (
          <div className="space-y-3">
            {isFiltered && (
              <p className="text-xs text-slate-500 tabular-nums">
                Showing {visibleOptions.length} of {baseOptions.length} options.{' '}
                {reorderDisabledReason}.
              </p>
            )}
            {visibleOptions.map((option, idx) => (
              <OptionCard
                key={option.id}
                option={option}
                index={idx}
                totalInGroup={visibleOptions.length}
                canReorder={!isFiltered}
                reorderDisabledReason={reorderDisabledReason}
                showGroupLabel={searchAllGroups}
                isExpanded={expandedId === option.id}
                isReordering={reorderMutation.isPending}
                isTogglingStatus={
                  statusMutation.isPending && statusMutation.variables?.id === option.id
                }
                isSaving={
                  updateMutation.isPending && updateMutation.variables?.id === option.id
                }
                confirmingDeactivate={confirmDeactivateId === option.id}
                allOptions={allOptions}
                products={products}
                onToggleExpand={() =>
                  setExpandedId((prev) => (prev === option.id ? null : option.id))
                }
                onMove={(dir) => void handleMove(option.id, dir)}
                onNavigateGroup={handleNavigateGroup}
                onRequestDeactivate={() => setConfirmDeactivateId(option.id)}
                onCancelDeactivate={() => setConfirmDeactivateId(null)}
                onConfirmStatus={(nextActive) => void handleStatusChange(option, nextActive)}
                onSave={(draft) => handleSave(option, draft)}
              />
            ))}
          </div>
        )}

        {/* Create Option Modal */}
        <CreateOptionModal
          open={createOpen}
          group={activeGroup}
          nextDisplayOrder={nextDisplayOrder}
          allOptions={allOptions}
          products={products}
          isSubmitting={createMutation.isPending}
          onClose={() => setCreateOpen(false)}
          onCreate={handleCreate}
          onNavigateGroup={handleNavigateGroup}
        />
      </div>
    </AdminGuardLayout>
  );
}
