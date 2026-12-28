'use client';

import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  GripVertical,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { COLLECTIONS } from '@/lib/data';
import { ADMIN_CATEGORY_TAG_OPTIONS } from '@/lib/adminCollections';
import { resolveCampaignProducts } from '@/lib/campaignProducts';
import { resolveProductCoverImage } from '@/lib/productMedia';
import {
  CAMPAIGN_AUTO_RULE_META,
  CAMPAIGN_AUTO_RULES,
  CAMPAIGN_AUTO_SORTS,
  CAMPAIGN_AUTO_SORT_LABELS,
  CAMPAIGN_MAX_PRODUCTS,
  CAMPAIGN_MIN_PRODUCTS,
  formatFocalPoint,
  type CampaignAutoRule,
  type CampaignAutoSort,
  type CampaignDeviceImage,
  type CampaignDisplayMode,
  type CampaignPlacement,
  type CampaignProductSelectionMethod,
  type CampaignThemeVariant,
} from '@/types/campaign';
import type { EyewearProduct } from '@/types/eyewear';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import {
  ADMIN_INPUT_CLASS,
  ADMIN_LABEL_CLASS,
  ADMIN_SELECT_CLASS,
  AdminBadge,
  AdminSegmentedControl,
} from '@/components/admin/ui/AdminUI';

export interface CampaignProductsEditorValue {
  displayMode: CampaignDisplayMode;
  productSelectionMethod: CampaignProductSelectionMethod;
  productCollectionSlug: string;
  featuredProductIds: string[];
  automaticRule: CampaignAutoRule;
  automaticSort: CampaignAutoSort;
  maxProducts: number;
}

interface CampaignProductsEditorProps {
  value: CampaignProductsEditorValue;
  onChange: (patch: Partial<CampaignProductsEditorValue>) => void;
  allProducts: EyewearProduct[];
  /** Keeps product selection visible even when homepage displayMode is banner_only (e.g. Campaign Landing Page link type). */
  forceShowSelection?: boolean;
  /** Optional dedicated campaign landing route preview, e.g. /campaigns/summer-collection. */
  landingPath?: string | null;
  bannerPreview: {
    placement: CampaignPlacement;
    title: string;
    eyebrow: string;
    subtitle: string;
    description: string;
    ctaLabel: string;
    themeVariant: CampaignThemeVariant;
    image: CampaignDeviceImage;
  };
}

function getProductThumb(product: EyewearProduct): string | undefined {
  return (
    resolveProductCoverImage(product) ??
    product.imageUrl ??
    product.galleryImages?.[0]?.url
  );
}

function ProductThumb({
  product,
  className = 'w-11 h-8',
}: {
  product: EyewearProduct;
  className?: string;
}) {
  const url = getProductThumb(product);
  return (
    <div
      className={`${className} rounded-lg border border-[#E5EAEA] bg-[#F5F9FA] flex items-center justify-center overflow-hidden shrink-0`}
    >
      {url ? (
        <img
          src={url}
          alt={product.name}
          className="w-full h-full object-contain p-0.5"
        />
      ) : product.swatches?.[0] ? (
        <EyewearFrameSVG
          shape={product.shape}
          swatch={product.swatches[0]}
          lensType={product.lensType}
          className="w-9 h-5"
        />
      ) : (
        <ImageIcon className="w-4 h-4 text-slate-300" />
      )}
    </div>
  );
}

const CATEGORY_FILTER_OPTIONS = ADMIN_CATEGORY_TAG_OPTIONS.filter(
  (opt) => opt.group === 'category'
);

export function CampaignProductsEditor({
  value,
  onChange,
  allProducts,
  forceShowSelection = false,
  landingPath = null,
  bannerPreview,
}: CampaignProductsEditorProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [collectionFilter, setCollectionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'inactive'>('active');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const productByKey = useMemo(() => {
    const map = new Map<string, EyewearProduct>();
    for (const p of allProducts) {
      map.set(p.id, p);
      if (p.slug) map.set(p.slug, p);
    }
    return map;
  }, [allProducts]);

  const selectedEntries = useMemo(() => {
    return value.featuredProductIds.map((key) => ({
      key,
      product: productByKey.get(key) ?? null,
    }));
  }, [value.featuredProductIds, productByKey]);

  const selectedProductIdsSet = useMemo(() => {
    const set = new Set<string>();
    for (const entry of selectedEntries) {
      set.add(entry.key);
      if (entry.product) {
        set.add(entry.product.id);
        set.add(entry.product.slug);
      }
    }
    return set;
  }, [selectedEntries]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filterCollection =
      collectionFilter !== 'all'
        ? COLLECTIONS.find((c) => c.slug === collectionFilter)
        : undefined;

    return allProducts.filter((p) => {
      if (statusFilter === 'active' && p.status && p.status !== 'active') return false;
      if (statusFilter === 'inactive' && (!p.status || p.status === 'active')) return false;

      if (categoryFilter !== 'all') {
        const hasCat =
          p.categoryTags.includes(categoryFilter) || p.shape === categoryFilter;
        if (!hasCat) return false;
      }

      if (filterCollection) {
        if (filterCollection.onlyDiscounted) {
          const isDisc =
            (typeof p.originalPrice === 'number' && p.originalPrice > p.price) ||
            p.categoryTags.includes('on-sale');
          if (!isDisc) return false;
        }
        if (filterCollection.shapeFilter && p.shape !== filterCollection.shapeFilter) {
          return false;
        }
        if (
          typeof filterCollection.maxPrice === 'number' &&
          p.price > filterCollection.maxPrice
        ) {
          return false;
        }
        if (
          filterCollection.lensTypes &&
          filterCollection.lensTypes.length > 0 &&
          (!p.lensType || !filterCollection.lensTypes.includes(p.lensType))
        ) {
          return false;
        }
        if (filterCollection.requiredTags && filterCollection.requiredTags.length > 0) {
          const matchesAny = filterCollection.requiredTags.some(
            (t) => p.categoryTags.includes(t) || p.shape === t
          );
          if (!matchesAny) return false;
        }
      }

      if (q) {
        const hay = `${p.name} ${p.slug} ${p.sku} ${p.brandLine}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allProducts, search, categoryFilter, collectionFilter, statusFilter]);

  const showSelection =
    value.displayMode === 'banner_and_products' || forceShowSelection;

  const resolvedPreviewProducts = useMemo(() => {
    return resolveCampaignProducts(
      showSelection ? { ...value, displayMode: 'banner_and_products' } : value,
      allProducts
    );
  }, [value, allProducts, showSelection]);

  const selectedCollectionCount = useMemo(() => {
    if (!value.productCollectionSlug) return 0;
    return resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'collection',
        productCollectionSlug: value.productCollectionSlug,
        maxProducts: 100,
      },
      allProducts
    ).length;
  }, [value.productCollectionSlug, allProducts]);

  const addProduct = (product: EyewearProduct) => {
    if (product.status && product.status !== 'active') return;
    if (selectedProductIdsSet.has(product.id) || selectedProductIdsSet.has(product.slug)) {
      return;
    }
    if (value.featuredProductIds.length >= CAMPAIGN_MAX_PRODUCTS) return;
    onChange({
      featuredProductIds: [...value.featuredProductIds, product.slug],
    });
  };

  const removeProductAt = (index: number) => {
    const next = [...value.featuredProductIds];
    next.splice(index, 1);
    onChange({ featuredProductIds: next });
  };

  const moveProduct = (from: number, to: number) => {
    if (from === to || to < 0 || to >= value.featuredProductIds.length) return;
    const next = [...value.featuredProductIds];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    onChange({ featuredProductIds: next });
  };

  const isBannerAndProducts = value.displayMode === 'banner_and_products';

  return (
    <div className="border-t border-[#EAEFEF] pt-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-[#0B1F22]">
            Campaign Display &amp; Products
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {forceShowSelection && !isBannerAndProducts
              ? `Selected products appear on the dedicated campaign page${landingPath ? ` (${landingPath})` : ''} while keeping the homepage banner clean.`
              : 'Choose whether this campaign shows only its banner on the homepage or pairs it with a curated product showcase.'}
          </p>
        </div>
        {showSelection && (
          <AdminBadge tone="teal">
            {resolvedPreviewProducts.length} active{' '}
            {resolvedPreviewProducts.length === 1 ? 'product' : 'products'} shown
          </AdminBadge>
        )}
      </div>

      {/* Display Mode Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Campaign display mode">
        <button
          type="button"
          role="radio"
          aria-checked={value.displayMode === 'banner_only'}
          onClick={() => onChange({ displayMode: 'banner_only' })}
          className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer flex items-start gap-3 ${
            value.displayMode === 'banner_only'
              ? 'border-[#054A50] bg-[#EDF5F6]/70 ring-1 ring-[#054A50]/20'
              : 'border-[#DCE3E3] bg-white hover:border-[#B9C9CB]'
          }`}
        >
          <span
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              value.displayMode === 'banner_only'
                ? 'bg-[#054A50] text-white'
                : 'bg-[#F3F6F6] text-slate-500'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[#0B1F22]">Banner Only</p>
            <p className="text-[11.5px] text-slate-500 mt-0.5 leading-snug">
              Image, heading, description, and CTA button only. No product cards rendered.
            </p>
          </div>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={value.displayMode === 'banner_and_products'}
          onClick={() => onChange({ displayMode: 'banner_and_products' })}
          className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer flex items-start gap-3 ${
            value.displayMode === 'banner_and_products'
              ? 'border-[#054A50] bg-[#EDF5F6]/70 ring-1 ring-[#054A50]/20'
              : 'border-[#DCE3E3] bg-white hover:border-[#B9C9CB]'
          }`}
        >
          <span
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              value.displayMode === 'banner_and_products'
                ? 'bg-[#054A50] text-white'
                : 'bg-[#F3F6F6] text-slate-500'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[#0B1F22]">Banner + Products</p>
            <p className="text-[11.5px] text-slate-500 mt-0.5 leading-snug">
              Display active frames in a responsive carousel below the campaign banner.
            </p>
          </div>
        </button>
      </div>

      {/* Conditional Product Selection Configuration */}
      {showSelection && (
        <div className="space-y-5 rounded-2xl border border-[#E5EAEA] bg-white p-4 sm:p-5">
          {forceShowSelection && !isBannerAndProducts && (
            <p className="text-[11.5px] text-[#054A50] bg-[#EDF5F6] border border-[#CFE1E4] rounded-lg px-3 py-2 leading-snug">
              Homepage stays <strong>Banner Only</strong>. Clicking the banner or CTA opens{' '}
              <span className="font-mono font-semibold">
                {landingPath ?? '/campaigns/<slug>'}
              </span>{' '}
              displaying the products configured below.
            </p>
          )}
          {isBannerAndProducts &&
            (bannerPreview.placement === 'hero' ||
              bannerPreview.placement === 'dual_feature') && (
              <p className="text-[11.5px] text-[#054A50] bg-[#EDF5F6] border border-[#CFE1E4] rounded-lg px-3 py-2 leading-snug">
                Editorial placement tip: the product showcase renders cleanly as a separate
                strip below the banner so hero and dual-feature photography stay balanced.
              </p>
            )}

          {/* Method + Max Products */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className={ADMIN_LABEL_CLASS}>Product Selection Method</span>
              <AdminSegmentedControl<CampaignProductSelectionMethod>
                ariaLabel="Product selection method"
                value={value.productSelectionMethod}
                onChange={(method) => onChange({ productSelectionMethod: method })}
                options={[
                  { id: 'manual', label: 'Manual', count: value.featuredProductIds.length },
                  { id: 'collection', label: 'Collection' },
                  { id: 'automatic', label: 'Automatic' },
                ]}
              />
            </div>

            <div className="w-full sm:w-36 shrink-0">
              <label className={ADMIN_LABEL_CLASS} htmlFor="campaign-max-products">
                Max Products
              </label>
              <input
                id="campaign-max-products"
                type="number"
                min={CAMPAIGN_MIN_PRODUCTS}
                max={CAMPAIGN_MAX_PRODUCTS}
                value={value.maxProducts}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  onChange({
                    maxProducts: Number.isFinite(parsed)
                      ? Math.max(CAMPAIGN_MIN_PRODUCTS, Math.min(CAMPAIGN_MAX_PRODUCTS, parsed))
                      : 8,
                  });
                }}
                className={`${ADMIN_INPUT_CLASS} tabular-nums font-semibold`}
              />
            </div>
          </div>

          {/* A. Manual Selection */}
          {value.productSelectionMethod === 'manual' && (
            <div className="space-y-4">
              {/* Selected Products List (drag & drop + move buttons) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Selected Products ({selectedEntries.length})
                  </span>
                  {selectedEntries.length > 1 && (
                    <span className="text-[11px] text-slate-500">
                      Drag rows or use arrows to reorder
                    </span>
                  )}
                </div>

                {selectedEntries.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#DCE3E3] bg-[#FAFCFC] px-4 py-6 text-center text-xs text-slate-500">
                    No products selected yet. Use the search and filters below to add frames.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {selectedEntries.map(({ key, product }, idx) => {
                      const isInactive = Boolean(product?.status && product.status !== 'active');
                      const nonActiveLabel = product?.status
                        ? `${product.status.charAt(0).toUpperCase()}${product.status.slice(1)}`
                        : 'Inactive';
                      const isMissing = !product;
                      const isDragging = dragIndex === idx;
                      const isOver = dragOverIndex === idx && dragIndex !== idx;
                      return (
                        <li
                          key={key}
                          draggable
                          onDragStart={() => setDragIndex(idx)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverIndex !== idx) setDragOverIndex(idx);
                          }}
                          onDragLeave={() => {
                            if (dragOverIndex === idx) setDragOverIndex(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (dragIndex !== null && dragIndex !== idx) {
                              moveProduct(dragIndex, idx);
                            }
                            setDragIndex(null);
                            setDragOverIndex(null);
                          }}
                          onDragEnd={() => {
                            setDragIndex(null);
                            setDragOverIndex(null);
                          }}
                          className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 bg-white transition-all ${
                            isOver
                              ? 'border-[#054A50] ring-2 ring-[#054A50]/20 bg-[#EDF5F6]/40'
                              : isDragging
                              ? 'opacity-50 border-[#054A50]'
                              : 'border-[#E5EAEA] hover:border-[#C7D6D8]'
                          }`}
                        >
                          <span
                            className="text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                            title="Drag to reorder"
                            aria-hidden="true"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>

                          <span className="text-[11px] font-bold text-slate-400 w-5 text-center tabular-nums shrink-0">
                            {idx + 1}
                          </span>

                          {product ? (
                            <ProductThumb product={product} />
                          ) : (
                            <div className="w-11 h-8 rounded-lg border border-dashed border-rose-200 bg-rose-50 flex items-center justify-center shrink-0">
                              <ImageIcon className="w-4 h-4 text-rose-400" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-[13px] font-semibold text-[#0B1F22] truncate">
                                {product ? product.name : key}
                              </p>
                              {isInactive && <AdminBadge tone="amber">{nonActiveLabel} · Hidden</AdminBadge>}
                              {isMissing && <AdminBadge tone="rose">Missing · Hidden</AdminBadge>}
                              {!isInactive && !isMissing && idx >= value.maxProducts && (
                                <AdminBadge tone="slate">Over max limit</AdminBadge>
                              )}
                            </div>
                            <p className="text-[11.5px] text-slate-500 truncate tabular-nums">
                              {product
                                ? `$${product.price.toFixed(2)} · /products/${product.slug}`
                                : 'Product not found in catalog'}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveProduct(idx, idx - 1)}
                              aria-label={`Move ${product?.name ?? key} up`}
                              className="p-1.5 rounded-lg border border-[#E5EAEA] text-slate-600 hover:bg-[#F1F5F5] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === selectedEntries.length - 1}
                              onClick={() => moveProduct(idx, idx + 1)}
                              aria-label={`Move ${product?.name ?? key} down`}
                              className="p-1.5 rounded-lg border border-[#E5EAEA] text-slate-600 hover:bg-[#F1F5F5] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeProductAt(idx)}
                              aria-label={`Remove ${product?.name ?? key}`}
                              className="p-1.5 rounded-lg border border-transparent text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Search & Filter Picker */}
              <div className="space-y-2.5 pt-2 border-t border-[#F0F4F4]">
                <span className="text-xs font-semibold text-slate-700 block">
                  Add Products from Catalog
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="relative sm:col-span-5">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, SKU, slug..."
                      className={`${ADMIN_INPUT_CLASS} pl-8 h-9 text-xs`}
                    />
                  </div>
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Filter products by category"
                    className={`${ADMIN_SELECT_CLASS} sm:col-span-3 h-9 text-xs`}
                  >
                    <option value="all">All categories</option>
                    {CATEGORY_FILTER_OPTIONS.map((opt) => (
                      <option key={opt.tag} value={opt.tag}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={collectionFilter}
                    onChange={(e) => setCollectionFilter(e.target.value)}
                    aria-label="Filter products by collection"
                    className={`${ADMIN_SELECT_CLASS} sm:col-span-2 h-9 text-xs`}
                  >
                    <option value="all">All collections</option>
                    {COLLECTIONS.map((col) => (
                      <option key={col.slug} value={col.slug}>
                        {col.title}
                      </option>
                    ))}
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as 'active' | 'all' | 'inactive')
                    }
                    aria-label="Filter products by status"
                    className={`${ADMIN_SELECT_CLASS} sm:col-span-2 h-9 text-xs`}
                  >
                    <option value="active">Active</option>
                    <option value="all">All statuses</option>
                    <option value="inactive">Non-active</option>
                  </select>
                </div>

                <div className="max-h-56 overflow-y-auto rounded-xl border border-[#E5EAEA] divide-y divide-[#F0F4F4] bg-[#FAFCFC]">
                  {filteredCatalog.length === 0 ? (
                    <p className="p-5 text-center text-xs text-slate-500">
                      No products match your search or filters.
                    </p>
                  ) : (
                    filteredCatalog.map((prod) => {
                      const alreadySelected =
                        selectedProductIdsSet.has(prod.id) ||
                        selectedProductIdsSet.has(prod.slug);
                      const isInactive = Boolean(prod.status && prod.status !== 'active');
                      const nonActiveLabel = prod.status
                        ? `${prod.status.charAt(0).toUpperCase()}${prod.status.slice(1)}`
                        : 'Inactive';
                      return (
                        <div
                          key={prod.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 bg-white hover:bg-[#F7FAFA] transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ProductThumb product={prod} className="w-10 h-7" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold text-[#0B1F22] truncate">
                                  {prod.name}
                                </p>
                                {isInactive && <AdminBadge tone="amber">{nonActiveLabel}</AdminBadge>}
                              </div>
                              <p className="text-[11px] text-slate-500 truncate tabular-nums">
                                ${prod.price.toFixed(2)} · {prod.sku}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={
                              alreadySelected ||
                              isInactive ||
                              value.featuredProductIds.length >= CAMPAIGN_MAX_PRODUCTS
                            }
                            onClick={() => addProduct(prod)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors shrink-0 ${
                              alreadySelected
                                ? 'border-[#CFE1E4] bg-[#EDF5F6] text-[#054A50] cursor-default'
                                : isInactive
                                ? 'border-[#E5EAEA] bg-slate-50 text-slate-400 cursor-not-allowed'
                                : 'border-[#DCE3E3] bg-white text-[#0B1F22] hover:border-[#054A50] hover:text-[#054A50] cursor-pointer'
                            }`}
                          >
                            {alreadySelected ? (
                              'Added'
                            ) : isInactive ? (
                              'Inactive'
                            ) : (
                              <>
                                <Plus className="w-3 h-3" />
                                Add
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* B. Collection-Based Selection */}
          {value.productSelectionMethod === 'collection' && (
            <div className="space-y-3">
              <div>
                <label className={ADMIN_LABEL_CLASS} htmlFor="campaign-product-collection">
                  Product Collection *
                </label>
                <div className="relative">
                  <select
                    id="campaign-product-collection"
                    value={value.productCollectionSlug}
                    onChange={(e) => onChange({ productCollectionSlug: e.target.value })}
                    className={`${ADMIN_SELECT_CLASS} w-full`}
                  >
                    <option value="">Select a collection...</option>
                    {COLLECTIONS.map((col) => (
                      <option key={col.slug} value={col.slug}>
                        {col.title} (/collections/{col.slug})
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[11.5px] text-slate-500 mt-1.5 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#054A50] shrink-0" />
                  {value.productCollectionSlug ? (
                    <span>
                      {selectedCollectionCount} eligible active{' '}
                      {selectedCollectionCount === 1 ? 'product' : 'products'} currently in
                      this collection. Ordering and updates sync automatically.
                    </span>
                  ) : (
                    <span>
                      Select a storefront collection to automatically show its active frames.
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* C. Automatic Selection */}
          {value.productSelectionMethod === 'automatic' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={ADMIN_LABEL_CLASS} htmlFor="campaign-auto-rule">
                  Selection Rule
                </label>
                <select
                  id="campaign-auto-rule"
                  value={value.automaticRule}
                  onChange={(e) =>
                    onChange({ automaticRule: e.target.value as CampaignAutoRule })
                  }
                  className={`${ADMIN_SELECT_CLASS} w-full`}
                >
                  {CAMPAIGN_AUTO_RULES.map((rule) => (
                    <option key={rule} value={rule}>
                      {CAMPAIGN_AUTO_RULE_META[rule].label}
                    </option>
                  ))}
                </select>
                <p className="text-[11.5px] text-slate-500 mt-1.5 flex items-start gap-1.5 leading-snug">
                  <Sparkles className="w-3.5 h-3.5 text-[#054A50] shrink-0 mt-0.5" />
                  <span>{CAMPAIGN_AUTO_RULE_META[value.automaticRule].description}</span>
                </p>
              </div>

              <div>
                <label className={ADMIN_LABEL_CLASS} htmlFor="campaign-auto-sort">
                  Ordering
                </label>
                <select
                  id="campaign-auto-sort"
                  value={value.automaticSort}
                  onChange={(e) =>
                    onChange({ automaticSort: e.target.value as CampaignAutoSort })
                  }
                  className={`${ADMIN_SELECT_CLASS} w-full`}
                >
                  {CAMPAIGN_AUTO_SORTS.map((s) => (
                    <option key={s} value={s}>
                      {CAMPAIGN_AUTO_SORT_LABELS[s]}
                    </option>
                  ))}
                </select>
                <p className="text-[11.5px] text-slate-500 mt-1.5 leading-snug">
                  Inactive products are automatically excluded and duplicates are removed.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Live Storefront Preview */}
      <div className="rounded-2xl border border-[#E5EAEA] bg-[#FAFCFC] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-slate-500 flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-[#054A50]" />
            Live Homepage Preview
          </span>
          <span className="text-[11px] text-slate-500">
            {isBannerAndProducts ? 'Banner + Products' : 'Banner Only'}
          </span>
        </div>

        {/* Mini Banner Preview */}
        <div
          className={`rounded-xl overflow-hidden grid grid-cols-12 items-stretch min-h-[116px] ${
            bannerPreview.themeVariant === 'teal' || bannerPreview.themeVariant === 'dark'
              ? 'bg-[#054A50] text-white'
              : 'bg-[#DCEFF5] text-[#0B1F22]'
          }`}
        >
          <div className="col-span-7 p-4 flex flex-col justify-center gap-1 min-w-0">
            {bannerPreview.eyebrow && (
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] opacity-75 truncate">
                {bannerPreview.eyebrow}
              </p>
            )}
            <p className="font-display font-bold text-base leading-tight truncate">
              {bannerPreview.title || 'Campaign Heading'}
            </p>
            {(bannerPreview.subtitle || bannerPreview.description) && (
              <p className="text-[11px] opacity-80 line-clamp-2">
                {bannerPreview.subtitle || bannerPreview.description}
              </p>
            )}
            <span
              className={`mt-1.5 inline-flex w-fit px-3 py-1 rounded-full text-[10px] font-semibold ${
                bannerPreview.themeVariant === 'teal' ||
                bannerPreview.themeVariant === 'dark'
                  ? 'bg-white text-slate-900'
                  : 'bg-slate-950 text-white'
              }`}
            >
              {bannerPreview.ctaLabel || 'Shop now'}
            </span>
          </div>
          <div className="col-span-5 relative bg-black/10 overflow-hidden">
            {bannerPreview.image.url ? (
              <img
                src={bannerPreview.image.url}
                alt={bannerPreview.image.alt || bannerPreview.title || 'Preview'}
                className="w-full h-full object-cover"
                style={{ objectPosition: formatFocalPoint(bannerPreview.image) }}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center opacity-40">
                <ImageIcon className="w-6 h-6" />
              </div>
            )}
          </div>
        </div>

        {/* Mini Product Showcase Preview */}
        {isBannerAndProducts && (
          resolvedPreviewProducts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DCE3E3] bg-white px-4 py-4 text-center text-[11.5px] text-slate-500">
              No eligible active products match this configuration yet. The banner will still
              render cleanly on the homepage with the product strip hidden.
            </div>
          ) : (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {resolvedPreviewProducts.slice(0, 6).map((prod) => (
                <div
                  key={prod.id}
                  className="w-[128px] shrink-0 rounded-xl border border-[#E5EAEA] bg-white p-2.5 space-y-1.5"
                >
                  <ProductThumb product={prod} className="w-full h-14" />
                  <p className="text-[11px] font-semibold text-[#0B1F22] truncate">
                    {prod.name}
                  </p>
                  <p className="text-[11px] font-bold text-[#054A50] tabular-nums">
                    ${prod.price.toFixed(2)}
                  </p>
                </div>
              ))}
              {resolvedPreviewProducts.length > 6 && (
                <div className="w-[96px] shrink-0 rounded-xl border border-dashed border-[#DCE3E3] bg-white flex items-center justify-center text-[11px] font-semibold text-slate-500 tabular-nums">
                  +{resolvedPreviewProducts.length - 6} more
                </div>
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
}
