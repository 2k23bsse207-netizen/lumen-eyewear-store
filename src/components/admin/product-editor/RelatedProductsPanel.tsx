'use client';

import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  ChevronDown,
  Loader2,
  Pin,
  Search,
  X,
} from 'lucide-react';
import type { EyewearProduct, ProductRelatedProductsConfig } from '@/types/eyewear';
import { useAdminProductsQuery } from '@/hooks/useAdminProducts';
import { EditorSectionCard } from '@/components/admin/product-editor/EditorSectionCard';

interface RelatedProductsPanelProps {
  currentProductId?: string | null;
  currentProductSlug?: string | null;
  value: ProductRelatedProductsConfig;
  onChange: (next: ProductRelatedProductsConfig) => void;
  hasError?: boolean;
  errorMessage?: string;
}

function summarizeRelated(config: ProductRelatedProductsConfig): string {
  const pinned = config.pinnedProductIds?.length ?? 0;
  const excluded = config.excludedProductIds?.length ?? 0;
  const fill = config.fillRemaining !== false;
  if (pinned === 0 && excluded === 0 && fill) return 'Automatic';
  const parts: string[] = [];
  if (pinned > 0) parts.push(`${pinned} pinned`);
  if (excluded > 0) parts.push(`${excluded} excluded`);
  if (!fill) parts.push('Manual only');
  return parts.join(' · ');
}

export function RelatedProductsPanel({
  currentProductId,
  currentProductSlug,
  value,
  onChange,
  hasError = false,
  errorMessage,
}: RelatedProductsPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const catalogQuery = useAdminProductsQuery(
    { status: 'all', sort: 'name-asc', limit: 100 },
    expanded
  );

  const allProducts = useMemo(
    () => catalogQuery.data?.items ?? [],
    [catalogQuery.data?.items]
  );

  const selfIds = useMemo(() => {
    const s = new Set<string>();
    if (currentProductId) s.add(currentProductId);
    if (currentProductSlug) s.add(currentProductSlug);
    return s;
  }, [currentProductId, currentProductSlug]);

  const productMap = useMemo(() => {
    const map = new Map<string, EyewearProduct>();
    for (const p of allProducts) {
      map.set(p.id, p);
      map.set(p.slug, p);
    }
    return map;
  }, [allProducts]);

  const pinnedIds = value.pinnedProductIds ?? [];
  const excludedIds = value.excludedProductIds ?? [];
  const fillRemaining = value.fillRemaining !== false;

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allProducts
      .filter((p) => !selfIds.has(p.id) && !selfIds.has(p.slug))
      .filter((p) => !pinnedIds.includes(p.id) && !excludedIds.includes(p.id))
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.shape.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [allProducts, selfIds, pinnedIds, excludedIds, searchQuery]);

  const pinProduct = (id: string) => {
    if (selfIds.has(id) || pinnedIds.includes(id)) return;
    onChange({
      pinnedProductIds: [...pinnedIds, id],
      excludedProductIds: excludedIds.filter((ex) => ex !== id),
      fillRemaining,
    });
  };

  const unpinProduct = (id: string) => {
    onChange({
      pinnedProductIds: pinnedIds.filter((p) => p !== id),
      excludedProductIds: excludedIds,
      fillRemaining,
    });
  };

  const movePin = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pinnedIds.length) return;
    const next = [...pinnedIds];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved!);
    onChange({
      pinnedProductIds: next,
      excludedProductIds: excludedIds,
      fillRemaining,
    });
  };

  const excludeProduct = (id: string) => {
    if (selfIds.has(id) || excludedIds.includes(id)) return;
    onChange({
      pinnedProductIds: pinnedIds.filter((p) => p !== id),
      excludedProductIds: [...excludedIds, id],
      fillRemaining,
    });
  };

  const unexcludeProduct = (id: string) => {
    onChange({
      pinnedProductIds: pinnedIds,
      excludedProductIds: excludedIds.filter((ex) => ex !== id),
      fillRemaining,
    });
  };

  const summaryText = summarizeRelated(value);
  const hasCustomRules = summaryText !== 'Automatic';

  return (
    <EditorSectionCard
      id="section-related"
      number="09"
      title="Related Products"
      description="Pin featured pairings, exclude frames, or keep automatic shape and tag recommendations."
      hasError={hasError}
      action={
        <div className="flex items-center gap-2">
          <span
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg ${
              hasCustomRules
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
        <p className="text-xs text-slate-500">
          {hasCustomRules
            ? `Custom pairing rules active (${summaryText}).`
            : 'Using automatic recommendations scored by matching frame shape and shared category tags.'}
        </p>
      ) : catalogQuery.isLoading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#054A50]" />
          <span>Loading catalog frames…</span>
        </div>
      ) : catalogQuery.isError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          Unable to load catalog products right now.
        </div>
      ) : (
        <div className="space-y-5">
          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
              {errorMessage}
            </div>
          )}

          {/* Fill remaining toggle */}
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F8FAFB] border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={fillRemaining}
              onChange={(e) =>
                onChange({
                  pinnedProductIds: pinnedIds,
                  excludedProductIds: excludedIds,
                  fillRemaining: e.target.checked,
                })
              }
              className="mt-0.5 h-4 w-4 accent-[#054A50] rounded"
            />
            <div>
              <p className="text-xs font-bold text-slate-900">
                Fill remaining slots with automatic recommendations
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                When off, only your manually pinned active products will appear on this frame&rsquo;s page.
              </p>
            </div>
          </label>

          {/* Pinned list */}
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Pinned Related Products ({pinnedIds.length})
            </p>
            {pinnedIds.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No pinned products yet.</p>
            ) : (
              <div className="space-y-1.5">
                {pinnedIds.map((id, idx) => {
                  const prod = productMap.get(id);
                  const isHidden = Boolean(prod?.status && prod.status !== 'active');
                  const statusLabel = prod?.status
                    ? `${prod.status.charAt(0).toUpperCase()}${prod.status.slice(1)}`
                    : '';
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#054A50]/25 bg-[#E3F2F6]/35"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <Pin className="w-3.5 h-3.5 text-[#054A50] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {prod?.name ?? id}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {prod ? `${prod.sku} · $${prod.price.toFixed(2)}` : 'Unavailable ID'}
                            {isHidden && (
                              <span className="ml-1.5 font-semibold text-amber-700">
                                ({statusLabel} — hidden on storefront)
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          aria-label={`Move ${prod?.name ?? id} up`}
                          onClick={() => movePin(idx, -1)}
                          className="p-1 rounded-md text-slate-500 hover:text-[#054A50] hover:bg-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pinnedIds.length - 1}
                          aria-label={`Move ${prod?.name ?? id} down`}
                          onClick={() => movePin(idx, 1)}
                          className="p-1 rounded-md text-slate-500 hover:text-[#054A50] hover:bg-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Unpin ${prod?.name ?? id}`}
                          onClick={() => unpinProduct(id)}
                          className="p-1 rounded-md text-slate-500 hover:text-rose-700 hover:bg-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Excluded list */}
          {excludedIds.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Excluded Products ({excludedIds.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {excludedIds.map((id) => {
                  const prod = productMap.get(id);
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800"
                    >
                      <Ban className="w-3 h-3 shrink-0" />
                      <span>{prod?.name ?? id}</span>
                      <button
                        type="button"
                        aria-label={`Remove exclusion for ${prod?.name ?? id}`}
                        onClick={() => unexcludeProduct(id)}
                        className="p-0.5 rounded hover:bg-rose-100 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Searchable picker */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="relative max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search frames to pin or exclude…"
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#054A50]"
              />
            </div>

            {filteredCandidates.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">No other matching frames found.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredCandidates.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {p.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {p.sku} · {p.shape}
                        {p.status && p.status !== 'active' && (
                          <span className="ml-1 text-amber-700 font-semibold">
                            ({`${p.status.charAt(0).toUpperCase()}${p.status.slice(1)}`})
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => pinProduct(p.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#054A50]/30 bg-[#E3F2F6]/50 text-[11px] font-bold text-[#054A50] hover:bg-[#054A50] hover:text-white cursor-pointer transition-colors"
                      >
                        <Pin className="w-3 h-3" />
                        Pin
                      </button>
                      <button
                        type="button"
                        onClick={() => excludeProduct(p.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 hover:border-rose-300 hover:text-rose-700 cursor-pointer transition-colors"
                      >
                        <Ban className="w-3 h-3" />
                        Exclude
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </EditorSectionCard>
  );
}
