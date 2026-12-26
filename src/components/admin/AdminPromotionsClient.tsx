'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import {
  AdminBadge,
  AdminButton,
  AdminDrawer,
  AdminFeedbackBanner,
  type AdminBadgeTone,
} from '@/components/admin/ui/AdminUI';
import { useAdmin } from '@/context/AdminContext';
import {
  formatPromotionBenefit,
  type PromotionConflictWarning,
  type PromotionDiscountType,
  type PromotionDto,
  type PromotionPreviewResult,
  type PromotionScheduleStatus,
  type PromotionScope,
  type PromotionTargetVariant,
  type PromotionType,
  type PromotionVisibility,
} from '@/types/promotion';

interface PickerSwatch {
  id: string;
  name: string;
  hex: string;
  price: number;
  imageUrl: string;
}

interface PickerProduct {
  id: string;
  mongoId: string;
  sourceId?: string;
  slug: string;
  name: string;
  price: number;
  categoryTags: string[];
  swatches: PickerSwatch[];
}

interface FormState {
  id: string | null;
  code: string;
  promotionType: PromotionType;
  visibility: PromotionVisibility;
  title: string;
  description: string;
  badgeText: string;
  announcementText: string;
  ctaLabel: string;
  discountType: PromotionDiscountType;
  discountValue: string;
  minSubtotal: string;
  firstOrderOnly: boolean;
  maxRedemptions: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  scope: PromotionScope;
  targetProductIds: string[];
  targetVariants: PromotionTargetVariant[];
  priority: string;
  showInAnnouncementBar: boolean;
}

function toDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function defaultForm(fixedType: PromotionType = 'coupon'): FormState {
  const now = new Date();
  const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return {
    id: null,
    code: '',
    promotionType: fixedType,
    visibility: 'public',
    title: '',
    description: '',
    badgeText: '',
    announcementText: '',
    ctaLabel: 'Shop Now',
    discountType: 'percentage',
    discountValue: '15',
    minSubtotal: '0',
    firstOrderOnly: false,
    maxRedemptions: '',
    startsAt: toDatetimeLocal(now.toISOString()),
    endsAt: toDatetimeLocal(nextMonth.toISOString()),
    isActive: true,
    scope: 'store',
    targetProductIds: [],
    targetVariants: [],
    priority: '0',
    showInAnnouncementBar: false,
  };
}

function fromDto(p: PromotionDto): FormState {
  return {
    id: p.id,
    code: p.code,
    promotionType: p.promotionType,
    visibility: p.visibility,
    title: p.title,
    description: p.description,
    badgeText: p.badgeText,
    announcementText: p.announcementText,
    ctaLabel: p.ctaLabel,
    discountType: p.discountType,
    discountValue: String(p.discountValue),
    minSubtotal: String(p.minSubtotal),
    firstOrderOnly: p.firstOrderOnly,
    maxRedemptions: p.maxRedemptions != null ? String(p.maxRedemptions) : '',
    startsAt: toDatetimeLocal(p.startsAt),
    endsAt: toDatetimeLocal(p.endsAt),
    isActive: p.isActive,
    scope: p.scope,
    targetProductIds: [...p.targetProductIds],
    targetVariants: p.targetVariants.map((v) => ({ ...v })),
    priority: String(p.priority),
    showInAnnouncementBar: p.showInAnnouncementBar,
  };
}

const STATUS_BADGE_TONE: Record<PromotionScheduleStatus, AdminBadgeTone> = {
  active: 'emerald',
  scheduled: 'sky',
  expired: 'slate',
  paused: 'amber',
  exhausted: 'rose',
  archived: 'slate',
};

export type AdminPromotionsMode = 'all' | 'discounts' | 'coupons';

export function AdminPromotionsClient({
  mode = 'all',
}: {
  mode?: AdminPromotionsMode;
}) {
  const { hasHydrated, isAdminAuthenticated } = useAdmin();
  const fixedType: PromotionType | null =
    mode === 'discounts' ? 'automatic' : mode === 'coupons' ? 'coupon' : null;
  const entityLabel =
    mode === 'discounts'
      ? 'Discount'
      : mode === 'coupons'
      ? 'Coupon'
      : 'Promotion';

  const [promotions, setPromotions] = useState<PromotionDto[]>([]);
  const [products, setProducts] = useState<PickerProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | PromotionType>(fixedType ?? 'all');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | PromotionVisibility>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PromotionScheduleStatus>('all');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => defaultForm(fixedType ?? 'coupon'));
  const [productSearch, setProductSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveConflicts, setSaveConflicts] = useState<PromotionConflictWarning[]>([]);

  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<PromotionPreviewResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = fixedType ? `?type=${fixedType}` : '';
      const res = await fetch(`/api/admin/promotions${qs}`, { credentials: 'include' });
      const json = (await res.json()) as {
        success?: boolean;
        data?: { promotions: PromotionDto[]; products: PickerProduct[] };
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error?.message || `Failed to load ${entityLabel.toLowerCase()}s.`);
      }
      setPromotions(json.data.promotions);
      setProducts(json.data.products);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Unable to load ${entityLabel.toLowerCase()}s.`
      );
    } finally {
      setLoading(false);
    }
  }, [fixedType, entityLabel]);

  useEffect(() => {
    if (hasHydrated && isAdminAuthenticated) {
      void loadData();
    }
  }, [hasHydrated, isAdminAuthenticated, loadData]);

  const filteredPromotions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return promotions.filter((p) => {
      if (fixedType && p.promotionType !== fixedType) return false;
      if (!fixedType && typeFilter !== 'all' && p.promotionType !== typeFilter) return false;
      if (visibilityFilter !== 'all' && p.visibility !== visibilityFilter) return false;
      if (statusFilter === 'archived') {
        if (!p.isArchived) return false;
      } else {
        if (!showArchived && p.isArchived) return false;
        if (statusFilter !== 'all' && p.scheduleStatus !== statusFilter) return false;
      }
      if (q) {
        const hay = `${p.code} ${p.title} ${p.description} ${p.badgeText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    promotions,
    searchQuery,
    fixedType,
    typeFilter,
    visibilityFilter,
    statusFilter,
    showArchived,
  ]);

  const stats = useMemo(() => {
    const livePool = promotions.filter((p) => !p.isArchived);
    return {
      active: livePool.filter((p) => p.scheduleStatus === 'active').length,
      scheduled: livePool.filter((p) => p.scheduleStatus === 'scheduled').length,
      paused: livePool.filter((p) => p.scheduleStatus === 'paused').length,
      archived: promotions.filter((p) => p.isArchived).length,
      automatic: livePool.filter((p) => p.promotionType === 'automatic').length,
      coupons: livePool.filter((p) => p.promotionType === 'coupon').length,
      privateCount: livePool.filter((p) => p.visibility === 'private').length,
    };
  }, [promotions]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.swatches.some((s) => s.name.toLowerCase().includes(q))
    );
  }, [products, productSearch]);

  const openCreate = () => {
    setForm(defaultForm(fixedType ?? 'coupon'));
    setSaveError(null);
    setSaveConflicts([]);
    setPreviewData(null);
    setPreviewError(null);
    setProductSearch('');
    setModalOpen(true);
  };

  const openEdit = (p: PromotionDto) => {
    setForm(fromDto(p));
    setSaveError(null);
    setSaveConflicts([]);
    setPreviewData(null);
    setPreviewError(null);
    setProductSearch('');
    setModalOpen(true);
  };

  const toggleProductTarget = (productId: string) => {
    setForm((prev) => {
      const exists = prev.targetProductIds.includes(productId);
      return {
        ...prev,
        targetProductIds: exists
          ? prev.targetProductIds.filter((id) => id !== productId)
          : [...prev.targetProductIds, productId],
      };
    });
  };

  const toggleVariantTarget = (productId: string, swatchId: string) => {
    setForm((prev) => {
      const exists = prev.targetVariants.some(
        (v) => v.productId === productId && v.swatchId === swatchId
      );
      return {
        ...prev,
        targetVariants: exists
          ? prev.targetVariants.filter(
              (v) => !(v.productId === productId && v.swatchId === swatchId)
            )
          : [...prev.targetVariants, { productId, swatchId }],
      };
    });
  };

  const runPreview = async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await fetch('/api/admin/promotions/preview', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(form.id ? { excludeId: form.id } : {}),
          promotionType: form.promotionType,
          visibility: form.visibility,
          discountType: form.discountType,
          discountValue: Number(form.discountValue) || 0,
          minSubtotal: Number(form.minSubtotal) || 0,
          scope: form.scope,
          targetProductIds: form.scope === 'products' ? form.targetProductIds : [],
          targetVariants: form.scope === 'variants' ? form.targetVariants : [],
          startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : undefined,
          endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : undefined,
          isActive: form.isActive,
          priority: Math.max(0, parseInt(form.priority || '0', 10) || 0),
        }),
      });
      const json = (await res.json()) as {
        data?: { preview: PromotionPreviewResult };
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error?.message || 'Unable to generate preview.');
      }
      setPreviewData(json.data.preview);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaveConflicts([]);

    try {
      const payload = {
        ...(form.code.trim() ? { code: form.code.trim().toUpperCase() } : {}),
        promotionType: form.promotionType,
        visibility: form.visibility,
        title: form.title.trim(),
        description: form.description.trim(),
        badgeText: form.badgeText.trim(),
        announcementText: form.announcementText.trim(),
        ctaLabel: form.ctaLabel.trim(),
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        minSubtotal: Number(form.minSubtotal) || 0,
        firstOrderOnly: form.firstOrderOnly,
        maxRedemptions: form.maxRedemptions.trim() ? Number(form.maxRedemptions) : null,
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : '',
        endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : '',
        isActive: form.isActive,
        scope: form.scope,
        targetProductIds: form.scope === 'products' ? form.targetProductIds : [],
        targetVariants: form.scope === 'variants' ? form.targetVariants : [],
        priority: Math.max(0, parseInt(form.priority || '0', 10) || 0),
        showInAnnouncementBar: form.showInAnnouncementBar,
      };

      const endpoint = form.id
        ? `/api/admin/promotions/${form.id}`
        : '/api/admin/promotions';
      const method = form.id ? 'PATCH' : 'POST';

      const res = await fetch(endpoint, {
        method,
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        data?: { promotion: PromotionDto; conflicts?: PromotionConflictWarning[] };
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error?.message || 'Unable to save promotion.');
      }

      if (json.data.conflicts && json.data.conflicts.length > 0) {
        setSaveConflicts(json.data.conflicts);
      }
      setFeedback({
        type: 'success',
        message: form.id
          ? `${entityLabel} updated successfully.`
          : `${entityLabel} created successfully.`,
      });
      await loadData();
      setModalOpen(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (p: PromotionDto) => {
    setTogglingId(p.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/promotions/${p.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ isActive: !p.isActive }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        throw new Error(json.error?.message || `Unable to update ${entityLabel.toLowerCase()} status.`);
      }
      setFeedback({
        type: 'success',
        message: `${p.title || p.code} ${!p.isActive ? 'activated' : 'paused'}.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : `Unable to update ${entityLabel.toLowerCase()} status.`,
      });
    } finally {
      setTogglingId(null);
    }
  };

  const toggleArchive = async (p: PromotionDto) => {
    const nextArchived = !p.isArchived;
    setArchivingId(p.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/promotions/${p.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ isArchived: nextArchived }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        throw new Error(
          json.error?.message ||
            `Unable to ${nextArchived ? 'archive' : 'restore'} ${entityLabel.toLowerCase()}.`
        );
      }
      setFeedback({
        type: 'success',
        message: `${p.title || p.code} ${nextArchived ? 'archived (historical data preserved)' : 'restored as paused'}.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : `Unable to ${nextArchived ? 'archive' : 'restore'} ${entityLabel.toLowerCase()}.`,
      });
    } finally {
      setArchivingId(null);
    }
  };

  return (
    <AdminGuardLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display font-bold text-[26px] leading-tight tracking-[-0.02em] text-[#0B1F22]">
              {mode === 'discounts'
                ? 'Discounts'
                : mode === 'coupons'
                ? 'Coupons'
                : 'Promotions & Coupons'}
            </h1>
            <p className="text-[13px] text-slate-500 mt-1 max-w-2xl leading-relaxed">
              {mode === 'discounts'
                ? 'Automatic offers applied when customers meet eligibility rules. Discounts never stack with coupon codes.'
                : mode === 'coupons'
                ? 'Customer-entered discount codes (such as FF20) and private codes. One coupon applies per order.'
                : 'Configure coupon codes, optional automatic offers, and private discounts. One promotion applies per order; discounts never stack.'}
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-lg bg-[#054A50] text-white text-[13px] font-semibold hover:bg-[#03373C] shadow-[0_1px_2px_rgba(5,74,80,0.18)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New {entityLabel}</span>
          </button>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {(mode === 'all'
            ? [
                { label: 'Active now', value: stats.active, accent: 'text-emerald-700' },
                { label: 'Coupon codes', value: stats.coupons, accent: 'text-[#054A50]' },
                { label: 'Automatic offers', value: stats.automatic, accent: 'text-sky-700' },
                { label: 'Private offers', value: stats.privateCount, accent: 'text-slate-700' },
              ]
            : [
                { label: 'Active now', value: stats.active, accent: 'text-emerald-700' },
                { label: 'Scheduled', value: stats.scheduled, accent: 'text-sky-700' },
                { label: 'Paused', value: stats.paused, accent: 'text-amber-700' },
                { label: 'Archived', value: stats.archived, accent: 'text-slate-600' },
              ]
          ).map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-[#E5EAEA] bg-white p-5 shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.02)]"
            >
              <p className="text-[12.5px] font-medium text-slate-500">{stat.label}</p>
              <p className={`font-display text-[28px] leading-none font-bold mt-2.5 tabular-nums tracking-[-0.025em] ${stat.accent}`}>
                {stat.value}
              </p>
            </div>
          ))}
        </div>

        {feedback && (
          <AdminFeedbackBanner
            type={feedback.type}
            message={feedback.message}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {saveConflicts.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              Saved with overlap notice
            </p>
            <ul className="mt-1.5 list-disc list-inside space-y-0.5 text-xs">
              {saveConflicts.map((c, idx) => (
                <li key={`${c.otherPromotionId}-${idx}`}>{c.message}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Filters */}
        <div className="rounded-2xl border border-[#E5EAEA] bg-white p-4 shadow-[0_1px_2px_rgba(5,25,28,0.03)] flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search code, title, or badge..."
              className="w-full h-10 pl-9 pr-3 text-[13px] rounded-lg border border-[#DCE3E3] focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/12"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {mode === 'all' && (
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | PromotionType)}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              >
                <option value="all">All types</option>
                <option value="coupon">Coupons</option>
                <option value="automatic">Automatic</option>
              </select>
            )}
            <select
              value={visibilityFilter}
              onChange={(e) =>
                setVisibilityFilter(e.target.value as 'all' | PromotionVisibility)
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
            >
              <option value="all">All visibility</option>
              <option value="public">Public</option>
              <option value="private">Private</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | PromotionScheduleStatus)
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="scheduled">Scheduled</option>
              <option value="paused">Paused</option>
              <option value="expired">Expired</option>
              <option value="exhausted">Exhausted</option>
              <option value="archived">Archived</option>
            </select>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded border-slate-300"
              />
              Show archived
            </label>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="rounded-2xl border border-[#E5EAEA] bg-white p-12 flex items-center justify-center gap-2 text-[13px] text-slate-500 shadow-[0_1px_2px_rgba(5,25,28,0.03)]">
            <Loader2 className="w-4 h-4 animate-spin text-[#054A50]" />
            <span>Loading {entityLabel.toLowerCase()}s...</span>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-6 text-[13px] text-rose-700">
            {error}
          </div>
        ) : filteredPromotions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DCE3E3] bg-[#FAFCFC] p-12 text-center">
            {mode === 'discounts' ? (
              <Sparkles className="w-7 h-7 text-slate-300 mx-auto mb-2.5" />
            ) : (
              <Tag className="w-7 h-7 text-slate-300 mx-auto mb-2.5" />
            )}
            <p className="font-display font-semibold text-[#0B1F22]">
              No {entityLabel.toLowerCase()}s found
            </p>
            <p className="text-[13px] text-slate-500 mt-1">
              Adjust your filters or create your first {entityLabel.toLowerCase()}.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E5EAEA] bg-white overflow-x-auto shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.02)]">
            <table className="w-full text-[13px] min-w-[820px]">
              <thead className="bg-[#FAFCFC] border-b border-[#EAEFEF] text-[11px] tracking-[0.02em] text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Offer</th>
                  <th className="text-left px-4 py-3 font-semibold">Type &amp; Visibility</th>
                  <th className="text-left px-4 py-3 font-semibold">Discount &amp; Scope</th>
                  <th className="text-left px-4 py-3 font-semibold">Schedule</th>
                  <th className="text-left px-4 py-3 font-semibold">Status</th>
                  <th className="text-left px-4 py-3 font-semibold">Usage</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPromotions.map((promo) => (
                  <tr key={promo.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-semibold text-slate-900">
                        {promo.title || promo.code}
                      </p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <span className="font-mono text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                          {promo.promotionType === 'automatic' ? 'AUTO' : promo.code}
                        </span>
                        {promo.showInAnnouncementBar && (
                          <span className="text-[11px] font-medium text-[#054A50] bg-[#E3F2F6] px-2 py-0.5 rounded">
                            Banner
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex flex-col gap-1 text-xs">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                          {promo.promotionType === 'automatic' ? (
                            <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                          ) : (
                            <Tag className="w-3.5 h-3.5 text-[#054A50]" />
                          )}
                          {promo.promotionType === 'automatic' ? 'Automatic' : 'Coupon'}
                          {promo.promotionType === 'automatic' && (
                            <span className="text-slate-400">· P{promo.priority}</span>
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          {promo.visibility === 'private' ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          {promo.visibility === 'private' ? 'Private' : 'Public'}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-semibold text-slate-900 tabular-nums">
                        {formatPromotionBenefit(promo.discountType, promo.discountValue)}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {promo.scope === 'store'
                          ? 'Entire store'
                          : promo.scope === 'products'
                          ? `${promo.targetProductIds.length} product(s)`
                          : `${promo.targetVariants.length} variant(s)`}
                        {promo.minSubtotal > 0
                          ? ` · Min $${promo.minSubtotal.toFixed(0)}`
                          : ''}
                        {promo.firstOrderOnly ? ' · First order' : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-slate-600 tabular-nums">
                      <div>{new Date(promo.startsAt).toLocaleDateString()}</div>
                      <div className="text-slate-400">
                        to {new Date(promo.endsAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <AdminBadge tone={STATUS_BADGE_TONE[promo.scheduleStatus]} className="capitalize">
                        {promo.scheduleStatus}
                      </AdminBadge>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-slate-700 tabular-nums">
                      {promo.usageCount}
                      {promo.maxRedemptions != null ? ` / ${promo.maxRedemptions}` : ' / ∞'}
                    </td>
                    <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                      {!promo.isArchived && (
                        <button
                          type="button"
                          disabled={togglingId === promo.id}
                          onClick={() => void toggleActive(promo)}
                          className="px-2.5 py-1.5 mr-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                        >
                          {promo.isActive ? 'Pause' : 'Activate'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(promo)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 mr-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#054A50] hover:bg-[#E3F2F6] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={archivingId === promo.id}
                        onClick={() => void toggleArchive(promo)}
                        title={promo.isArchived ? 'Restore' : 'Archive'}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                      >
                        {promo.isArchived ? (
                          <>
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            Restore
                          </>
                        ) : (
                          <>
                            <Archive className="w-3.5 h-3.5" />
                            Archive
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Drawer */}
      <AdminDrawer
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `Edit ${entityLabel}` : `Create ${entityLabel}`}
        subtitle="Discounts are validated server-side and never stack with other offers."
        width="max-w-3xl"
        footer={
          <>
            <AdminButton variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </AdminButton>
            <AdminButton
              type="submit"
              form="admin-promotion-editor-form"
              variant="primary"
              disabled={saving}
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{form.id ? 'Save Changes' : `Create ${entityLabel}`}</span>
            </AdminButton>
          </>
        }
      >
        <form
          id="admin-promotion-editor-form"
          onSubmit={(e) => void handleSave(e)}
          className="space-y-6 bg-white rounded-2xl border border-[#E5EAEA] p-5 sm:p-6"
        >
          {saveError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
              {saveError}
            </div>
          )}

              {/* Type / Visibility / Code */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Promotion Type
                  <select
                    value={form.promotionType}
                    disabled={Boolean(fixedType)}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        promotionType: e.target.value as PromotionType,
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-500"
                  >
                    <option value="coupon">Coupon Code</option>
                    <option value="automatic">Automatic Discount (Optional)</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Visibility
                  <select
                    value={form.visibility}
                    onChange={(e) => {
                      const nextVis = e.target.value as PromotionVisibility;
                      setForm((prev) => ({
                        ...prev,
                        visibility: nextVis,
                        showInAnnouncementBar:
                          nextVis === 'private' ? false : prev.showInAnnouncementBar,
                      }));
                    }}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                  >
                    <option value="public">Public (Eligible for storefront)</option>
                    <option value="private">Private (Hidden from storefront)</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  {form.promotionType === 'coupon' ? 'Coupon Code *' : 'Internal Code (optional)'}
                  <input
                    type="text"
                    required={form.promotionType === 'coupon'}
                    value={form.code}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))
                    }
                    placeholder={
                      form.promotionType === 'coupon' ? 'e.g. SPRING20' : 'Auto-generated'
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono uppercase"
                  />
                </label>
              </div>

              {/* Discount & Limits */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Discount Type
                  <select
                    value={form.discountType}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        discountType: e.target.value as PromotionDiscountType,
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount ($)</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Value *
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={form.discountType === 'percentage' ? 100 : 10000}
                    required
                    value={form.discountValue}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, discountValue: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Min Subtotal ($)
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.minSubtotal}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, minSubtotal: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Usage Limit
                  <input
                    type="number"
                    step="1"
                    min="1"
                    placeholder="Unlimited"
                    value={form.maxRedemptions}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, maxRedemptions: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                  />
                </label>
              </div>

              {/* Schedule & Priority */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Starts At *
                  <input
                    type="datetime-local"
                    required
                    value={form.startsAt}
                    onChange={(e) => setForm((prev) => ({ ...prev, startsAt: e.target.value }))}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Ends At *
                  <input
                    type="datetime-local"
                    required
                    value={form.endsAt}
                    onChange={(e) => setForm((prev) => ({ ...prev, endsAt: e.target.value }))}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Priority (higher wins for auto)
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="1000"
                    value={form.priority}
                    onChange={(e) => setForm((prev) => ({ ...prev, priority: e.target.value }))}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                  />
                </label>
              </div>

              {/* Marketing Copy */}
              <div className="border-t border-slate-100 pt-5 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Storefront Copy
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="block text-xs font-semibold text-slate-700">
                    Title
                    <input
                      type="text"
                      value={form.title}
                      onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                      placeholder="Friends & Family Event"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Badge Text
                    <input
                      type="text"
                      value={form.badgeText}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, badgeText: e.target.value }))
                      }
                      placeholder="20% OFF"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
                <label className="block text-xs font-semibold text-slate-700">
                  Announcement Bar Message
                  <input
                    type="text"
                    value={form.announcementText}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, announcementText: e.target.value }))
                    }
                    placeholder="Save 20% sitewide with code..."
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <div className="flex flex-wrap gap-5 text-xs font-medium text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, isActive: e.target.checked }))
                      }
                      className="rounded border-slate-300"
                    />
                    Active
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.firstOrderOnly}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, firstOrderOnly: e.target.checked }))
                      }
                      className="rounded border-slate-300"
                    />
                    First order only
                  </label>
                  <label
                    className={`inline-flex items-center gap-2 ${
                      form.visibility === 'private'
                        ? 'opacity-50 cursor-not-allowed'
                        : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={form.visibility === 'private'}
                      checked={form.visibility === 'private' ? false : form.showInAnnouncementBar}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          showInAnnouncementBar: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300"
                    />
                    Show in announcement bar
                    {form.visibility === 'private' ? ' (unavailable for private offers)' : ' (public only)'}
                  </label>
                </div>
              </div>

              {/* Targeting Scope */}
              <div className="border-t border-slate-100 pt-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Discount Scope
                  </h3>
                  <div className="flex gap-2">
                    {(['store', 'products', 'variants'] as PromotionScope[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, scope: s }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                          form.scope === s
                            ? 'bg-[#054A50] text-white border-[#054A50]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {s === 'store'
                          ? 'Entire Store'
                          : s === 'products'
                          ? `Products (${form.targetProductIds.length})`
                          : `Variants (${form.targetVariants.length})`}
                      </button>
                    ))}
                  </div>
                </div>

                {form.scope !== 'store' && (
                  <div className="rounded-xl border border-slate-200 p-3 space-y-3">
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Filter products or color swatches..."
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                    />
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                      {filteredProducts.map((product) => {
                        const prodSelected = form.targetProductIds.includes(product.id);
                        return (
                          <div key={product.id} className="py-2.5">
                            {form.scope === 'products' ? (
                              <label className="flex items-center justify-between gap-3 cursor-pointer">
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={prodSelected}
                                    onChange={() => toggleProductTarget(product.id)}
                                  />
                                  <span className="text-sm font-medium text-slate-900 truncate">
                                    {product.name}
                                  </span>
                                </span>
                                <span className="text-xs text-slate-500 tabular-nums shrink-0">
                                  ${product.price.toFixed(2)} · {product.swatches.length} colors
                                </span>
                              </label>
                            ) : (
                              <div>
                                <p className="text-xs font-semibold text-slate-800 mb-1.5">
                                  {product.name}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {product.swatches.map((swatch) => {
                                    const selected = form.targetVariants.some(
                                      (v) =>
                                        v.productId === product.id && v.swatchId === swatch.id
                                    );
                                    return (
                                      <button
                                        key={`${product.id}-${swatch.id}`}
                                        type="button"
                                        onClick={() =>
                                          toggleVariantTarget(product.id, swatch.id)
                                        }
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border cursor-pointer ${
                                          selected
                                            ? 'bg-[#E3F2F6] border-[#054A50] text-[#054A50] font-semibold'
                                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        <span
                                          className="w-3 h-3 rounded-full border border-slate-300"
                                          style={{ backgroundColor: swatch.hex }}
                                        />
                                        <span>{swatch.name}</span>
                                        <span className="text-[11px] opacity-70 tabular-nums">
                                          ${swatch.price.toFixed(2)}
                                        </span>
                                        {selected && <Check className="w-3 h-3" />}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Preview & Conflict Checker */}
              <div className="border-t border-slate-100 pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Impact Preview &amp; Conflict Check
                  </h3>
                  <button
                    type="button"
                    onClick={() => void runPreview()}
                    disabled={previewLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#054A50] text-xs font-semibold text-[#054A50] hover:bg-[#E3F2F6] cursor-pointer disabled:opacity-50"
                  >
                    {previewLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Run Preview
                  </button>
                </div>

                {previewError && (
                  <p className="text-xs text-rose-700">{previewError}</p>
                )}

                {previewData && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div className="grid grid-cols-3 gap-3 text-xs">
                      <div>
                        <p className="text-slate-500">Eligible Products</p>
                        <p className="text-base font-bold text-slate-950 tabular-nums">
                          {previewData.eligibleProductCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Eligible Variants</p>
                        <p className="text-base font-bold text-slate-950 tabular-nums">
                          {previewData.eligibleVariantCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Sample Savings</p>
                        <p className="text-base font-bold text-emerald-700 tabular-nums">
                          -${previewData.sampleDiscountAmount.toFixed(2)}
                        </p>
                      </div>
                    </div>

                    {previewData.conflicts.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
                        <p className="font-semibold flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Overlap Warnings
                        </p>
                        {previewData.conflicts.map((c, idx) => (
                          <p key={`${c.otherPromotionId}-${idx}`}>{c.message}</p>
                        ))}
                      </div>
                    )}

                    {previewData.affectedItems.length > 0 && (
                      <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg bg-white divide-y divide-slate-100 text-xs">
                        {previewData.affectedItems.slice(0, 12).map((item) => (
                          <div
                            key={`${item.productId}-${item.swatchId}`}
                            className="px-3 py-1.5 flex items-center justify-between gap-2"
                          >
                            <span className="truncate text-slate-700">
                              {item.productName}{' '}
                              <span className="text-slate-400">({item.swatchName})</span>
                            </span>
                            <span className="tabular-nums shrink-0">
                              <span className="line-through text-slate-400 mr-1.5">
                                ${item.basePrice.toFixed(2)}
                              </span>
                              <span className="font-semibold text-emerald-700">
                                ${item.discountedPrice.toFixed(2)}
                              </span>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
        </form>
      </AdminDrawer>
    </AdminGuardLayout>
  );
}
