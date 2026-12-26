'use client';

import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type {
  AdminCustomizationOptionRecord,
  AdminCustomizationProductRef,
} from '@/lib/adminCustomizationShared';
import type {
  CustomizationCompatibilityRules,
  CustomizationScopeType,
} from '@/types/customization';

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#054A50] focus:outline-none focus:ring-2 focus:ring-[#054A50]/15';

export interface OptionCompatibilityEditorProps {
  idPrefix: string;
  scopeType: CustomizationScopeType;
  categoryTags: string[];
  productIds: string[];
  compatibility: CustomizationCompatibilityRules;
  allOptions: AdminCustomizationOptionRecord[];
  products: AdminCustomizationProductRef[];
  onScopeChange: (next: {
    scopeType: CustomizationScopeType;
    categoryTags: string[];
    productIds: string[];
  }) => void;
  onCompatibilityChange: (next: CustomizationCompatibilityRules) => void;
}

type CompatibilityDimension = {
  label: string;
  group: 'usage' | 'lens-type' | 'lens-index' | 'coating';
  allowedKey:
    | 'allowedUsageCodes'
    | 'allowedLensTypeCodes'
    | 'allowedLensIndexCodes'
    | 'allowedCoatingCodes';
  excludedKey:
    | 'excludedUsageCodes'
    | 'excludedLensTypeCodes'
    | 'excludedLensIndexCodes'
    | 'excludedCoatingCodes';
};

const DIMENSIONS: CompatibilityDimension[] = [
  {
    label: 'Lens Usage',
    group: 'usage',
    allowedKey: 'allowedUsageCodes',
    excludedKey: 'excludedUsageCodes',
  },
  {
    label: 'Lens Types',
    group: 'lens-type',
    allowedKey: 'allowedLensTypeCodes',
    excludedKey: 'excludedLensTypeCodes',
  },
  {
    label: 'Materials & Index',
    group: 'lens-index',
    allowedKey: 'allowedLensIndexCodes',
    excludedKey: 'excludedLensIndexCodes',
  },
  {
    label: 'Coatings',
    group: 'coating',
    allowedKey: 'allowedCoatingCodes',
    excludedKey: 'excludedCoatingCodes',
  },
];

export function OptionCompatibilityEditor({
  idPrefix,
  scopeType,
  categoryTags,
  productIds,
  compatibility,
  allOptions,
  products,
  onScopeChange,
  onCompatibilityChange,
}: OptionCompatibilityEditorProps) {
  const [tagInput, setTagInput] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [ruleSearch, setRuleSearch] = useState('');

  const availableCategoryTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      for (const tag of p.categoryTags) {
        if (tag.trim()) set.add(tag.trim().toLowerCase());
      }
    }
    return Array.from(set).sort();
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const list = q
      ? products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.slug.toLowerCase().includes(q) ||
            p.id.toLowerCase().includes(q)
        )
      : products;
    return list.slice(0, 40);
  }, [products, productSearch]);

  const addCategoryTag = (raw: string) => {
    const tag = raw.trim().toLowerCase();
    if (!tag || categoryTags.includes(tag)) return;
    onScopeChange({
      scopeType,
      categoryTags: [...categoryTags, tag],
      productIds,
    });
    setTagInput('');
  };

  const toggleProduct = (id: string) => {
    const exists = productIds.includes(id);
    onScopeChange({
      scopeType,
      categoryTags,
      productIds: exists ? productIds.filter((pid) => pid !== id) : [...productIds, id],
    });
  };

  const toggleRuleCode = (
    dim: CompatibilityDimension,
    mode: 'allow' | 'exclude',
    code: string
  ) => {
    const allowed = [...(compatibility[dim.allowedKey] ?? [])];
    const excluded = [...(compatibility[dim.excludedKey] ?? [])];

    if (mode === 'allow') {
      const nextAllowed = allowed.includes(code)
        ? allowed.filter((c) => c !== code)
        : [...allowed, code];
      // Prevent same-code allow + exclude conflict automatically.
      const nextExcluded = excluded.filter((c) => c !== code);
      onCompatibilityChange({
        ...compatibility,
        [dim.allowedKey]: nextAllowed.length > 0 ? nextAllowed : undefined,
        [dim.excludedKey]: nextExcluded.length > 0 ? nextExcluded : undefined,
      });
    } else {
      const nextExcluded = excluded.includes(code)
        ? excluded.filter((c) => c !== code)
        : [...excluded, code];
      const nextAllowed = allowed.filter((c) => c !== code);
      onCompatibilityChange({
        ...compatibility,
        [dim.allowedKey]: nextAllowed.length > 0 ? nextAllowed : undefined,
        [dim.excludedKey]: nextExcluded.length > 0 ? nextExcluded : undefined,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Scope / Availability */}
      <div className="space-y-3">
        <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
          Availability Scope
        </span>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'global', label: 'All products' },
              { id: 'category', label: 'Specific categories' },
              { id: 'product', label: 'Specific products' },
            ] as const
          ).map((mode) => {
            const active = scopeType === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onScopeChange({
                    scopeType: mode.id,
                    categoryTags,
                    productIds,
                  })
                }
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-[#054A50] bg-[#E3F2F6] text-[#054A50]'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        {scopeType === 'category' && (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center gap-2">
              <input
                id={`${idPrefix}-tag-input`}
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCategoryTag(tagInput);
                  }
                }}
                placeholder="Type category tag (e.g. sunglasses) and press Enter"
                className={INPUT_CLASS}
              />
              <button
                type="button"
                onClick={() => addCategoryTag(tagInput)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
              >
                Add
              </button>
            </div>

            {categoryTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {categoryTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      onScopeChange({
                        scopeType,
                        categoryTags: categoryTags.filter((t) => t !== tag),
                        productIds,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#054A50]/25 bg-[#E3F2F6]/70 text-xs font-medium text-[#054A50] cursor-pointer"
                  >
                    <span>{tag}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}

            {availableCategoryTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                <span>Catalog tags:</span>
                {availableCategoryTags.map((tag) => {
                  const selected = categoryTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={selected}
                      onClick={() => addCategoryTag(tag)}
                      className={`px-2 py-0.5 rounded border text-[11px] transition-colors ${
                        selected
                          ? 'border-slate-200 text-slate-400 cursor-default'
                          : 'border-slate-200 text-slate-600 hover:border-[#054A50] hover:text-[#054A50] cursor-pointer'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {scopeType === 'product' && (
          <div className="space-y-2.5 pt-1">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search products by name or slug..."
                className={`${INPUT_CLASS} pl-9`}
              />
            </div>

            {productIds.length > 0 && (
              <p className="text-xs text-slate-600 tabular-nums">
                {productIds.length} product{productIds.length === 1 ? '' : 's'} selected
              </p>
            )}

            <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {filteredProducts.length === 0 ? (
                <p className="px-3 py-4 text-xs text-slate-500 text-center">
                  No matching products found.
                </p>
              ) : (
                filteredProducts.map((product) => {
                  const checked = productIds.includes(product.id);
                  return (
                    <label
                      key={product.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProduct(product.id)}
                          className="rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
                        />
                        <span className="font-medium text-slate-800 truncate">
                          {product.name}
                        </span>
                      </span>
                      <span className="text-slate-400 shrink-0 truncate max-w-[160px]">
                        {product.slug}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Compatibility Rules */}
      <div className="space-y-4 border-t border-slate-100 pt-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Compatibility Rules
            </span>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Leave blank to allow all combinations. Setting Allow limits availability to those selections only.
            </p>
          </div>
          <div className="relative w-full sm:w-52 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={ruleSearch}
              onChange={(e) => setRuleSearch(e.target.value)}
              placeholder="Filter rules..."
              aria-label="Filter compatibility options"
              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#054A50] focus:outline-none focus:ring-2 focus:ring-[#054A50]/15"
            />
            {ruleSearch && (
              <button
                type="button"
                aria-label="Clear compatibility filter"
                onClick={() => setRuleSearch('')}
                className="p-0.5 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-5">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(compatibility.requiresPolarized)}
              onChange={(e) =>
                onCompatibilityChange({
                  ...compatibility,
                  requiresPolarized: e.target.checked ? true : undefined,
                })
              }
              className="rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
            />
            Requires polarized lenses
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(compatibility.requiresRx)}
              onChange={(e) =>
                onCompatibilityChange({
                  ...compatibility,
                  requiresRx: e.target.checked ? true : undefined,
                })
              }
              className="rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
            />
            Requires prescription usage
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {DIMENSIONS.map((dim) => {
            const groupAll = allOptions.filter((o) => o.group === dim.group);
            if (groupAll.length === 0) return null;
            const q = ruleSearch.trim().toLowerCase();
            const options = q
              ? groupAll.filter(
                  (o) =>
                    o.name.toLowerCase().includes(q) || o.code.toLowerCase().includes(q)
                )
              : groupAll;
            const allowed = compatibility[dim.allowedKey] ?? [];
            const excluded = compatibility[dim.excludedKey] ?? [];
            const configuredCount = allowed.length + excluded.length;

            return (
              <div
                key={dim.group}
                className="rounded-lg border border-slate-200 bg-white overflow-hidden"
              >
                <div className="px-3 py-2 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800">{dim.label}</p>
                  {configuredCount > 0 && (
                    <span className="text-[11px] font-medium text-[#054A50] tabular-nums">
                      {configuredCount} set
                    </span>
                  )}
                </div>
                <div className="p-3 space-y-1.5 max-h-56 overflow-y-auto">
                  {options.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2 text-center">
                      No matches for &ldquo;{ruleSearch.trim()}&rdquo;
                    </p>
                  ) : (
                    options.map((opt) => {
                      const isAllowed = allowed.includes(opt.code);
                      const isExcluded = excluded.includes(opt.code);
                      return (
                        <div
                          key={opt.code}
                          className="flex items-center justify-between gap-2 text-xs py-0.5"
                        >
                          <span className="text-slate-700 truncate" title={opt.code}>
                            {opt.name}
                            {!opt.isActive && (
                              <span className="text-slate-400"> (inactive)</span>
                            )}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-pressed={isAllowed}
                              onClick={() => toggleRuleCode(dim, 'allow', opt.code)}
                              className={`px-2 py-0.5 rounded border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                isAllowed
                                  ? 'border-[#054A50] bg-[#054A50] text-white'
                                  : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                              }`}
                            >
                              Allow
                            </button>
                            <button
                              type="button"
                              aria-pressed={isExcluded}
                              onClick={() => toggleRuleCode(dim, 'exclude', opt.code)}
                              className={`px-2 py-0.5 rounded border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                isExcluded
                                  ? 'border-rose-700 bg-rose-700 text-white'
                                  : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                              }`}
                            >
                              Exclude
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
