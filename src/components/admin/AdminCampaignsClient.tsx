'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Image as ImageIcon,
  ImageOff,
  Loader2,
  Megaphone,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  Smartphone,
  Tablet,
  Upload,
} from 'lucide-react';
import { COLLECTIONS } from '@/lib/data';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import { CampaignProductsEditor } from '@/components/admin/CampaignProductsEditor';
import {
  AdminBadge,
  AdminButton,
  AdminDrawer,
  AdminFeedbackBanner,
} from '@/components/admin/ui/AdminUI';
import { useAdmin } from '@/context/AdminContext';
import {
  CAMPAIGN_AUTO_RULE_META,
  CAMPAIGN_DEFAULT_MAX_PRODUCTS,
  CAMPAIGN_IMAGE_ASPECTS,
  CAMPAIGN_LINK_TYPES,
  CAMPAIGN_PLACEMENTS,
  CAMPAIGN_PLACEMENT_META,
  CAMPAIGN_THEME_VARIANTS,
  formatFocalPoint,
  getCampaignLandingPath,
  type CampaignAutoRule,
  type CampaignAutoSort,
  type CampaignDeviceImage,
  type CampaignDisplayMode,
  type CampaignDto,
  type CampaignImageAspect,
  type CampaignLinkType,
  type CampaignPlacement,
  type CampaignProductSelectionMethod,
  type CampaignThemeVariant,
} from '@/types/campaign';
import type { EyewearProduct } from '@/types/eyewear';
import type { PromotionDto } from '@/types/promotion';

type DeviceKey = 'desktop' | 'tablet' | 'mobile';

interface CampaignFormState {
  id: string | null;
  slug: string;
  placement: CampaignPlacement;
  title: string;
  eyebrow: string;
  subtitle: string;
  description: string;
  badgeText: string;
  ctaLabel: string;
  ctaHref: string;
  themeVariant: CampaignThemeVariant;
  linkType: CampaignLinkType;
  promotionId: string;
  collectionSlug: string;
  featuredProductIds: string[];
  displayMode: CampaignDisplayMode;
  productSelectionMethod: CampaignProductSelectionMethod;
  productCollectionSlug: string;
  automaticRule: CampaignAutoRule;
  automaticSort: CampaignAutoSort;
  maxProducts: number;
  desktop: CampaignDeviceImage;
  tablet: CampaignDeviceImage | null;
  mobile: CampaignDeviceImage | null;
  displayOrder: number;
  isActive: boolean;
  showOnStorefront: boolean;
  startsAt: string;
  endsAt: string;
}

const KNOWN_COLLECTIONS = COLLECTIONS.map((c) => c.slug);

function emptyImage(aspectRatio: CampaignImageAspect = '4/3'): CampaignDeviceImage {
  return { url: '', alt: '', focalX: 50, focalY: 50, aspectRatio };
}

function toLocalDatetime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function defaultCampaignForm(placement: CampaignPlacement, order: number): CampaignFormState {
  return {
    id: null,
    slug: '',
    placement,
    title: '',
    eyebrow: '',
    subtitle: '',
    description: '',
    badgeText: '',
    ctaLabel: 'Shop Now',
    ctaHref: '',
    themeVariant: placement === 'hero' ? 'ice' : 'light',
    linkType: 'collection',
    promotionId: '',
    collectionSlug: 'all-frames',
    featuredProductIds: [],
    displayMode: 'banner_only',
    productSelectionMethod: 'manual',
    productCollectionSlug: '',
    automaticRule: 'new_arrivals',
    automaticSort: 'default',
    maxProducts: CAMPAIGN_DEFAULT_MAX_PRODUCTS,
    desktop: emptyImage(placement === 'hero' ? '16/9' : '4/3'),
    tablet: null,
    mobile: null,
    displayOrder: order,
    isActive: true,
    showOnStorefront: true,
    startsAt: '',
    endsAt: '',
  };
}

function fromCampaignDto(c: CampaignDto): CampaignFormState {
  return {
    id: c.id,
    slug: c.slug,
    placement: c.placement,
    title: c.title,
    eyebrow: c.eyebrow,
    subtitle: c.subtitle,
    description: c.description,
    badgeText: c.badgeText,
    ctaLabel: c.ctaLabel,
    ctaHref: c.ctaHref,
    themeVariant: c.themeVariant,
    linkType: c.linkType,
    promotionId: c.promotionId ?? '',
    collectionSlug: c.collectionSlug,
    featuredProductIds: [...c.featuredProductIds],
    displayMode: c.displayMode ?? 'banner_only',
    productSelectionMethod: c.productSelectionMethod ?? 'manual',
    productCollectionSlug: c.productCollectionSlug ?? '',
    automaticRule: c.automaticRule ?? 'new_arrivals',
    automaticSort: c.automaticSort ?? 'default',
    maxProducts: c.maxProducts ?? CAMPAIGN_DEFAULT_MAX_PRODUCTS,
    desktop: { ...c.media.desktop },
    tablet: c.media.tablet ? { ...c.media.tablet } : null,
    mobile: c.media.mobile ? { ...c.media.mobile } : null,
    displayOrder: c.displayOrder,
    isActive: c.isActive,
    showOnStorefront: c.showOnStorefront,
    startsAt: toLocalDatetime(c.startsAt),
    endsAt: toLocalDatetime(c.endsAt),
  };
}

const ASPECT_STYLE_CLASS: Record<CampaignImageAspect, string> = {
  auto: 'aspect-[4/3]',
  '16/9': 'aspect-[16/9]',
  '16/10': 'aspect-[16/10]',
  '4/3': 'aspect-[4/3]',
  '3/2': 'aspect-[3/2]',
  '1/1': 'aspect-square',
  '4/5': 'aspect-[4/5]',
};

export function AdminCampaignsClient() {
  const { hasHydrated, isAdminAuthenticated } = useAdmin();
  const [campaigns, setCampaigns] = useState<CampaignDto[]>([]);
  const [promotions, setPromotions] = useState<PromotionDto[]>([]);
  const [products, setProducts] = useState<EyewearProduct[]>([]);
  const [mediaUploadConfigured, setMediaUploadConfigured] = useState(false);
  const [missingDefaultCount, setMissingDefaultCount] = useState(0);
  const [activePlacement, setActivePlacement] = useState<CampaignPlacement>('hero');
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<CampaignFormState>(() => defaultCampaignForm('hero', 0));
  const [activeDevice, setActiveDevice] = useState<DeviceKey>('desktop');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [uploadingDevice, setUploadingDevice] = useState<DeviceKey | null>(null);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [failedPreviewUrls, setFailedPreviewUrls] = useState<Record<string, true>>({});
  const [reordering, setReordering] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [syncingDefaults, setSyncingDefaults] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, pRes, prodRes] = await Promise.all([
        fetch('/api/admin/campaigns', { credentials: 'include' }),
        fetch('/api/admin/promotions', { credentials: 'include' }),
        fetch('/api/admin/products?limit=100&status=all&sort=name-asc', {
          credentials: 'include',
        }),
      ]);
      const cJson = (await cRes.json()) as {
        data?: {
          campaigns: CampaignDto[];
          mediaUploadConfigured: boolean;
          missingDefaultCount?: number;
        };
        error?: { message?: string };
      };
      if (!cRes.ok || !cJson.data) {
        throw new Error(cJson.error?.message || 'Unable to load campaigns.');
      }
      setCampaigns(cJson.data.campaigns);
      setMediaUploadConfigured(Boolean(cJson.data.mediaUploadConfigured));
      setMissingDefaultCount(cJson.data.missingDefaultCount ?? 0);

      if (pRes.ok) {
        const pJson = (await pRes.json()) as {
          data?: {
            promotions: PromotionDto[];
          };
        };
        setPromotions((pJson.data?.promotions ?? []).filter((p) => !p.isArchived));
      }

      if (prodRes.ok) {
        const prodJson = (await prodRes.json()) as {
          data?: { items?: EyewearProduct[] };
        };
        setProducts(prodJson.data?.items ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load campaigns.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasHydrated && isAdminAuthenticated) {
      void loadData();
    }
  }, [hasHydrated, isAdminAuthenticated, loadData]);

  const placementItems = useMemo(
    () =>
      campaigns
        .filter((c) => c.placement === activePlacement && (showArchived || !c.isArchived))
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [campaigns, activePlacement, showArchived]
  );

  const archivedCountInPlacement = useMemo(
    () => campaigns.filter((c) => c.placement === activePlacement && c.isArchived).length,
    [campaigns, activePlacement]
  );

  const openCreate = () => {
    setForm(defaultCampaignForm(activePlacement, placementItems.length));
    setActiveDevice('desktop');
    setSaveError(null);
    setUploadMessage(null);
    setModalOpen(true);
  };

  const openEdit = (c: CampaignDto) => {
    setForm(fromCampaignDto(c));
    setActiveDevice('desktop');
    setSaveError(null);
    setUploadMessage(null);
    setModalOpen(true);
  };

  const updateDeviceImage = (
    device: DeviceKey,
    patch: Partial<CampaignDeviceImage>
  ) => {
    setForm((prev) => {
      if (device === 'desktop') {
        return { ...prev, desktop: { ...prev.desktop, ...patch } };
      }
      const existing = prev[device] ?? {
        ...emptyImage(device === 'mobile' ? '4/3' : '16/10'),
        url: prev.desktop.url,
        alt: prev.desktop.alt,
      };
      return { ...prev, [device]: { ...existing, ...patch } };
    });
  };

  const handleFocalClick = (
    e: React.MouseEvent<HTMLDivElement>,
    device: DeviceKey
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const focalX = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const focalY = Math.max(0, Math.min(100, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    updateDeviceImage(device, { focalX, focalY });
  };

  const handleFileUpload = async (device: DeviceKey, file: File | null) => {
    if (!file) return;
    setUploadingDevice(device);
    setUploadMessage(null);
    try {
      const fd = new FormData();
      fd.set('device', device);
      fd.set('file', file);
      const res = await fetch('/api/admin/campaigns/media', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const json = (await res.json()) as {
        data?: { asset: { url: string; width: number | null; height: number | null; storageKey: string; mimeType: string; fileSize: number } };
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error?.message || 'Upload failed.');
      }
      updateDeviceImage(device, {
        url: json.data.asset.url,
        width: json.data.asset.width,
        height: json.data.asset.height,
        storageKey: json.data.asset.storageKey,
        mimeType: json.data.asset.mimeType,
        fileSize: json.data.asset.fileSize,
      });
      setUploadMessage(`Uploaded ${device} image successfully.`);
    } catch (err) {
      setUploadMessage(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingDevice(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const mediaPayload = {
        desktop: form.desktop,
        tablet: form.tablet?.url ? form.tablet : null,
        mobile: form.mobile?.url ? form.mobile : null,
      };
      const base = {
        placement: form.placement,
        title: form.title.trim(),
        eyebrow: form.eyebrow.trim(),
        subtitle: form.subtitle.trim(),
        description: form.description.trim(),
        badgeText: form.badgeText.trim(),
        ctaLabel: form.ctaLabel.trim(),
        ctaHref: form.ctaHref.trim(),
        themeVariant: form.themeVariant,
        linkType: form.linkType,
        promotionId: form.linkType === 'promotion' && form.promotionId ? form.promotionId : null,
        collectionSlug: form.linkType === 'collection' ? form.collectionSlug : '',
        featuredProductIds: form.featuredProductIds,
        displayMode: form.displayMode,
        productSelectionMethod: form.productSelectionMethod,
        productCollectionSlug: form.productCollectionSlug,
        automaticRule: form.automaticRule,
        automaticSort: form.automaticSort,
        maxProducts: form.maxProducts,
        media: mediaPayload,
        displayOrder: form.displayOrder,
        isActive: form.isActive,
        showOnStorefront: form.showOnStorefront,
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
        endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
      };
      const endpoint = form.id
        ? `/api/admin/campaigns/${form.id}`
        : '/api/admin/campaigns';
      const res = await fetch(endpoint, {
        method: form.id ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(form.id ? base : { slug: form.slug.trim().toLowerCase(), ...base }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        throw new Error(json.error?.message || 'Unable to save campaign.');
      }
      setFeedback({
        type: 'success',
        message: form.id ? 'Campaign saved successfully.' : 'Campaign created successfully.',
      });
      await loadData();
      setModalOpen(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncDefaults = async () => {
    setSyncingDefaults(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/campaigns/sync-defaults', {
        method: 'POST',
        credentials: 'include',
      });
      const json = (await res.json()) as {
        data?: { inserted: number; skipped: number };
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error?.message || 'Unable to sync homepage campaigns.');
      }
      setFeedback({
        type: 'success',
        message: `Synced homepage campaigns (${json.data.inserted} imported, ${json.data.skipped} already present).`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Unable to sync homepage campaigns.',
      });
    } finally {
      setSyncingDefaults(false);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= placementItems.length) return;
    const reordered = [...placementItems];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setReordering(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/campaigns/reorder', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          placement: activePlacement,
          orderedIds: reordered.map((c) => c.id),
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        throw new Error(json.error?.message || 'Unable to reorder campaigns.');
      }
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to reorder campaigns.',
      });
    } finally {
      setReordering(false);
    }
  };

  const handleToggleActive = async (item: CampaignDto) => {
    setTogglingId(item.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/campaigns/${item.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        throw new Error(json.error?.message || 'Unable to update campaign status.');
      }
      setFeedback({
        type: 'success',
        message: `"${item.title}" ${!item.isActive ? 'activated' : 'paused'}.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update campaign status.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleToggleArchive = async (item: CampaignDto) => {
    const nextArchived = !item.isArchived;
    setArchivingId(item.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/campaigns/${item.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ isArchived: nextArchived }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        throw new Error(
          json.error?.message ||
            `Unable to ${nextArchived ? 'archive' : 'restore'} campaign.`
        );
      }
      setFeedback({
        type: 'success',
        message: `"${item.title}" ${nextArchived ? 'archived (hidden from storefront, history preserved)' : 'restored as paused'}.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : `Unable to ${nextArchived ? 'archive' : 'restore'} campaign.`,
      });
    } finally {
      setArchivingId(null);
    }
  };

  // Product selection state is managed via CampaignProductsEditor.

  const activeDeviceImage =
    activeDevice === 'desktop'
      ? form.desktop
      : form[activeDevice] ?? null;

  const previewImage = activeDeviceImage?.url ? activeDeviceImage : form.desktop;
  const meta = CAMPAIGN_PLACEMENT_META[activePlacement];

  return (
    <AdminGuardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display font-bold text-[26px] leading-tight tracking-[-0.02em] text-[#0B1F22]">
              Campaigns
            </h1>
            <p className="text-[13px] text-slate-500 mt-1 max-w-2xl leading-relaxed">
              Manage Hero, Seasonal Promo, Lens Defense, and Dual Feature placements with
              responsive desktop, tablet, and mobile imagery plus focal controls.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {missingDefaultCount > 0 && (
              <button
                type="button"
                disabled={syncingDefaults}
                onClick={() => void handleSyncDefaults()}
                className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-lg border border-[#054A50] bg-white text-[#054A50] text-[13px] font-semibold hover:bg-[#EDF5F6] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {syncingDefaults ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>Sync Homepage Defaults ({missingDefaultCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-lg bg-[#054A50] text-white text-[13px] font-semibold hover:bg-[#03373C] shadow-[0_1px_2px_rgba(5,74,80,0.18)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New campaign</span>
            </button>
          </div>
        </div>

        {feedback && (
          <AdminFeedbackBanner
            type={feedback.type}
            message={feedback.message}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {/* Placement Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap gap-2">
            {CAMPAIGN_PLACEMENTS.map((p) => {
              const count = campaigns.filter(
                (c) => c.placement === p && (showArchived || !c.isArchived)
              ).length;
              const selected = activePlacement === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setActivePlacement(p)}
                  className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#E3F2F6] text-[#054A50]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {CAMPAIGN_PLACEMENT_META[p].label}{' '}
                  <span className="ml-1 text-xs opacity-70 tabular-nums">({count})</span>
                </button>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-slate-300"
            />
            Show archived{archivedCountInPlacement > 0 ? ` (${archivedCountInPlacement})` : ''}
          </label>
        </div>

        <p className="text-xs text-slate-500">{meta.description}</p>

        {loading ? (
          <div className="rounded-2xl border border-[#E5EAEA] bg-white p-12 flex items-center justify-center gap-2 text-[13px] text-slate-500 shadow-[0_1px_2px_rgba(5,25,28,0.03)]">
            <Loader2 className="w-4 h-4 animate-spin text-[#054A50]" />
            <span>Loading campaigns...</span>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-6 text-[13px] text-rose-700">
            {error}
          </div>
        ) : placementItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DCE3E3] bg-[#FAFCFC] p-12 text-center">
            <Megaphone className="w-7 h-7 text-slate-300 mx-auto mb-2.5" />
            <p className="font-display font-semibold text-[#0B1F22]">
              No active campaigns in {meta.label}
            </p>
            <p className="text-[13px] text-slate-500 mt-1 max-w-md mx-auto">
              {archivedCountInPlacement > 0
                ? 'All campaigns in this placement are archived. Storefront hides this section until a campaign is restored or added.'
                : 'Sync homepage defaults or create a campaign to manage this section here.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {placementItems.map((item, idx) => (
              <div
                key={item.id}
                className="rounded-2xl border border-[#E5EAEA] bg-white overflow-hidden flex flex-col sm:flex-row shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.02)] hover:border-[#C7D6D8] transition-colors"
              >
                <div className="sm:w-44 aspect-[4/3] sm:aspect-auto bg-slate-100 relative shrink-0">
                  <img
                    src={item.media.desktop.url}
                    alt={item.media.desktop.alt || item.title}
                    className="w-full h-full object-cover"
                    style={{ objectPosition: formatFocalPoint(item.media.desktop) }}
                  />
                </div>
                <div className="p-4 flex-1 min-w-0 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-950 truncate">{item.title}</h3>
                      <AdminBadge
                        tone={item.scheduleStatus === 'active' ? 'emerald' : 'amber'}
                        className="capitalize shrink-0"
                      >
                        {item.scheduleStatus}
                      </AdminBadge>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                      {item.subtitle || item.description || item.slug}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-2.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        <Monitor className="w-3 h-3" /> Desktop
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded ${
                          item.media.tablet?.url
                            ? 'bg-[#E3F2F6] text-[#054A50]'
                            : 'bg-slate-50 text-slate-400'
                        }`}
                      >
                        <Tablet className="w-3 h-3" />{' '}
                        {item.media.tablet?.url ? 'Custom' : 'Fallback'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded ${
                          item.media.mobile?.url
                            ? 'bg-[#E3F2F6] text-[#054A50]'
                            : 'bg-slate-50 text-slate-400'
                        }`}
                      >
                        <Smartphone className="w-3 h-3" />{' '}
                        {item.media.mobile?.url ? 'Custom' : 'Fallback'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium ${
                          item.displayMode === 'banner_and_products'
                            ? 'bg-[#EDF5F6] text-[#054A50] border border-[#CFE1E4]'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.displayMode === 'banner_and_products'
                          ? item.productSelectionMethod === 'collection'
                            ? `Products · Collection`
                            : item.productSelectionMethod === 'automatic'
                            ? `Products · ${CAMPAIGN_AUTO_RULE_META[item.automaticRule ?? 'new_arrivals'].label}`
                            : `Products · Manual (${item.featuredProductIds.length})`
                          : 'Banner Only'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0 || reordering}
                        onClick={() => void handleMove(idx, -1)}
                        className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                        aria-label="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === placementItems.length - 1 || reordering}
                        onClick={() => void handleMove(idx, 1)}
                        className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                        aria-label="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!item.isArchived && (
                        <button
                          type="button"
                          disabled={togglingId === item.id}
                          onClick={() => void handleToggleActive(item)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                            item.isActive
                              ? 'border-amber-200 text-amber-800 hover:bg-amber-50'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {item.isActive ? 'Pause' : 'Activate'}
                        </button>
                      )}
                      {!item.isArchived &&
                        item.scheduleStatus === 'active' &&
                        (item.linkType === 'campaign' ||
                          item.displayMode === 'banner_and_products') &&
                        getCampaignLandingPath(item.slug) && (
                          <Link
                            href={getCampaignLandingPath(item.slug)!}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#CFE1E4] bg-[#EDF5F6] text-xs font-semibold text-[#054A50] hover:bg-[#DCEEEF]"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            View page
                          </Link>
                        )}
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#054A50] hover:bg-[#E3F2F6] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={archivingId === item.id}
                        onClick={() => void handleToggleArchive(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                      >
                        {item.isArchived ? (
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
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Campaign Editor Drawer */}
      <AdminDrawer
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Campaign' : 'Create Campaign'}
        subtitle="Missing tablet or mobile images automatically fall back to desktop."
        width="max-w-3xl"
        footer={
          <>
            <AdminButton variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </AdminButton>
            <AdminButton
              type="submit"
              form="admin-campaign-editor-form"
              variant="primary"
              disabled={saving}
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{form.id ? 'Save Campaign' : 'Create Campaign'}</span>
            </AdminButton>
          </>
        }
      >
        <form
          id="admin-campaign-editor-form"
          onSubmit={(e) => void handleSave(e)}
          className="space-y-6 bg-white rounded-2xl border border-[#E5EAEA] p-5 sm:p-6"
        >
          {saveError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
              {saveError}
            </div>
          )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Placement
                  <select
                    value={form.placement}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        placement: e.target.value as CampaignPlacement,
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                  >
                    {CAMPAIGN_PLACEMENTS.map((p) => (
                      <option key={p} value={p}>
                        {CAMPAIGN_PLACEMENT_META[p].label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Slug *
                  <input
                    type="text"
                    required
                    disabled={Boolean(form.id)}
                    value={form.slug}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, slug: e.target.value.toLowerCase() }))
                    }
                    placeholder="night-driving-clarity"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Theme Variant
                  <select
                    value={form.themeVariant}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        themeVariant: e.target.value as CampaignThemeVariant,
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white capitalize"
                  >
                    {CAMPAIGN_THEME_VARIANTS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Title *
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Eyebrow
                  <input
                    type="text"
                    value={form.eyebrow}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, eyebrow: e.target.value }))
                    }
                    placeholder="LUMEN EYEWEAR"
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
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Subtitle
                  <textarea
                    rows={2}
                    value={form.subtitle}
                    onChange={(e) => setForm((prev) => ({ ...prev, subtitle: e.target.value }))}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Description (Hero / Feature detail)
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, description: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
              </div>

              {/* Linking */}
              <div className="border-t border-slate-100 pt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Link Type
                  <select
                    value={form.linkType}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        linkType: e.target.value as CampaignLinkType,
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white capitalize"
                  >
                    {CAMPAIGN_LINK_TYPES.map((lt) => (
                      <option key={lt} value={lt}>
                        {lt === 'campaign'
                          ? 'Campaign landing page'
                          : lt.replace('_', ' ')}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  CTA Label
                  <input
                    type="text"
                    value={form.ctaLabel}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, ctaLabel: e.target.value }))
                    }
                    placeholder="Shop Summer Collection"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>

                {form.linkType === 'promotion' && (
                  <label className="block text-xs font-semibold text-slate-700">
                    Linked Promotion
                    <select
                      value={form.promotionId}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, promotionId: e.target.value }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                    >
                      <option value="">Select promotion...</option>
                      {promotions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title || p.code} ({p.promotionType})
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {form.linkType === 'collection' && (
                  <label className="block text-xs font-semibold text-slate-700">
                    Collection Slug
                    <select
                      value={form.collectionSlug}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, collectionSlug: e.target.value }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                    >
                      {form.collectionSlug &&
                        !KNOWN_COLLECTIONS.includes(form.collectionSlug) && (
                          <option value={form.collectionSlug}>
                            /collections/{form.collectionSlug}
                          </option>
                        )}
                      {KNOWN_COLLECTIONS.map((slug) => (
                        <option key={slug} value={slug}>
                          /collections/{slug}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {form.linkType === 'custom_url' && (
                  <label className="block text-xs font-semibold text-slate-700">
                    Destination URL
                    <input
                      type="text"
                      value={form.ctaHref}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, ctaHref: e.target.value }))
                      }
                      placeholder="/collections/all-frames"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </label>
                )}

                {form.linkType === 'campaign' && (
                  <div className="md:col-span-3 rounded-xl border border-[#CFE1E4] bg-[#EDF5F6]/70 px-4 py-3 text-xs text-[#0B1F22] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      Clicking the banner or CTA opens{' '}
                      <span className="font-mono font-semibold text-[#054A50]">
                        {getCampaignLandingPath(form.slug) ?? '/campaigns/<slug>'}
                      </span>{' '}
                      showing the products selected in{' '}
                      <strong>Campaign Display &amp; Products</strong> below.
                    </div>
                    {form.id &&
                      form.isActive &&
                      getCampaignLandingPath(form.slug) && (
                        <Link
                          href={getCampaignLandingPath(form.slug)!}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#CFE1E4] font-semibold text-[#054A50] hover:bg-[#E3F2F6] shrink-0"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Preview page
                        </Link>
                      )}
                  </div>
                )}

                {form.linkType === 'products' && (
                  <div className="md:col-span-3 rounded-xl border border-[#E5EAEA] bg-[#FAFCFC] px-4 py-3 text-xs text-slate-600">
                    When CTA Link Type is <strong>Products</strong>, selecting 1 product in{' '}
                    <strong>Campaign Display &amp; Products</strong> below links directly to
                    that product page; selecting multiple products opens{' '}
                    <span className="font-mono">
                      {getCampaignLandingPath(form.slug) ?? '/campaigns/<slug>'}
                    </span>{' '}
                    (unless a custom destination URL is set).
                  </div>
                )}
              </div>

              {/* Campaign Display & Products */}
              <CampaignProductsEditor
                value={{
                  displayMode: form.displayMode,
                  productSelectionMethod: form.productSelectionMethod,
                  productCollectionSlug: form.productCollectionSlug,
                  featuredProductIds: form.featuredProductIds,
                  automaticRule: form.automaticRule,
                  automaticSort: form.automaticSort,
                  maxProducts: form.maxProducts,
                }}
                onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
                allProducts={products}
                forceShowSelection={
                  form.linkType === 'campaign' || form.linkType === 'products'
                }
                landingPath={getCampaignLandingPath(form.slug)}
                bannerPreview={{
                  placement: form.placement,
                  title: form.title,
                  eyebrow: form.eyebrow,
                  subtitle: form.subtitle,
                  description: form.description,
                  ctaLabel: form.ctaLabel,
                  themeVariant: form.themeVariant,
                  image: previewImage,
                }}
              />

              {/* Responsive Media & Focal Point Controls */}
              <div className="border-t border-slate-100 pt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Responsive Images &amp; Focal Point
                  </h3>
                  <div className="flex gap-1.5">
                    {(['desktop', 'tablet', 'mobile'] as DeviceKey[]).map((device) => (
                      <button
                        key={device}
                        type="button"
                        onClick={() => setActiveDevice(device)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer capitalize ${
                          activeDevice === device
                            ? 'bg-[#054A50] text-white border-[#054A50]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {device === 'desktop' ? (
                          <Monitor className="w-3.5 h-3.5" />
                        ) : device === 'tablet' ? (
                          <Tablet className="w-3.5 h-3.5" />
                        ) : (
                          <Smartphone className="w-3.5 h-3.5" />
                        )}
                        {device}
                      </button>
                    ))}
                  </div>
                </div>

                {activeDevice !== 'desktop' && !form[activeDevice]?.url && (
                  <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    No {activeDevice} image set — falls back to the desktop image automatically.
                    Upload or enter a URL below to customize for {activeDevice}.
                  </p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-slate-700">
                      {activeDevice === 'desktop'
                        ? 'Desktop Image URL *'
                        : `${activeDevice[0].toUpperCase() + activeDevice.slice(1)} Image URL (optional)`}
                      <input
                        type="text"
                        required={activeDevice === 'desktop'}
                        value={activeDeviceImage?.url ?? ''}
                        onChange={(e) =>
                          updateDeviceImage(activeDevice, { url: e.target.value })
                        }
                        placeholder="/images/promo_night_driving_1797063696656.webp"
                        className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      />
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                        {uploadingDevice === activeDevice ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>Upload File</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          onChange={(e) =>
                            void handleFileUpload(activeDevice, e.target.files?.[0] ?? null)
                          }
                        />
                      </label>
                      {activeDevice !== 'desktop' && form[activeDevice]?.url && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({ ...prev, [activeDevice]: null }))
                          }
                          className="px-2.5 py-1.5 rounded-lg text-xs text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          Clear override
                        </button>
                      )}
                      {!mediaUploadConfigured && (
                        <span className="text-[11px] text-amber-700">
                          Configure Cloudinary server credentials to upload files, or paste an existing URL.
                        </span>
                      )}
                    </div>

                    {uploadMessage && (
                      <p className="text-xs text-[#054A50]">{uploadMessage}</p>
                    )}

                    <label className="block text-xs font-semibold text-slate-700">
                      Alt Text
                      <input
                        type="text"
                        value={activeDeviceImage?.alt ?? ''}
                        onChange={(e) =>
                          updateDeviceImage(activeDevice, { alt: e.target.value })
                        }
                        className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block text-xs font-semibold text-slate-700">
                      Aspect Ratio
                      <select
                        value={activeDeviceImage?.aspectRatio ?? '4/3'}
                        onChange={(e) =>
                          updateDeviceImage(activeDevice, {
                            aspectRatio: e.target.value as CampaignImageAspect,
                          })
                        }
                        className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                      >
                        {CAMPAIGN_IMAGE_ASPECTS.map((ar) => (
                          <option key={ar} value={ar}>
                            {ar}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="grid grid-cols-2 gap-3 text-xs font-semibold text-slate-700">
                      <label>
                        Focal X ({activeDeviceImage?.focalX ?? 50}%)
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={activeDeviceImage?.focalX ?? 50}
                          onChange={(e) =>
                            updateDeviceImage(activeDevice, {
                              focalX: Number(e.target.value),
                            })
                          }
                          className="w-full mt-1"
                        />
                      </label>
                      <label>
                        Focal Y ({activeDeviceImage?.focalY ?? 50}%)
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={activeDeviceImage?.focalY ?? 50}
                          onChange={(e) =>
                            updateDeviceImage(activeDevice, {
                              focalY: Number(e.target.value),
                            })
                          }
                          className="w-full mt-1"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Interactive Focal Point Preview */}
                  <div>
                    <p className="text-xs font-semibold text-slate-700 mb-1.5">
                      Live {activeDevice} Crop Preview (click to move focal point)
                    </p>
                    <div
                      onClick={(e) => handleFocalClick(e, activeDevice)}
                      className={`relative w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100 cursor-crosshair ${
                        ASPECT_STYLE_CLASS[previewImage.aspectRatio ?? '4/3']
                      }`}
                    >
                      {previewImage.url ? (
                        failedPreviewUrls[previewImage.url] ? (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-amber-800 bg-amber-50/60 px-4 text-center">
                            <ImageOff className="w-7 h-7 text-amber-600" />
                            <span className="text-xs font-semibold">
                              Image unavailable
                            </span>
                            <span className="text-[11px] text-amber-700/80">
                              File missing or failed to load. Upload a new image or check the URL.
                            </span>
                          </div>
                        ) : (
                          <>
                            <img
                              src={previewImage.url}
                              alt={previewImage.alt || 'Preview'}
                              onError={() =>
                                setFailedPreviewUrls((prev) =>
                                  prev[previewImage.url]
                                    ? prev
                                    : { ...prev, [previewImage.url]: true }
                                )
                              }
                              onLoad={() =>
                                setFailedPreviewUrls((prev) => {
                                  if (!prev[previewImage.url]) return prev;
                                  const next = { ...prev };
                                  delete next[previewImage.url];
                                  return next;
                                })
                              }
                              className="w-full h-full object-cover"
                              style={{ objectPosition: formatFocalPoint(previewImage) }}
                            />
                            <span
                              className="w-5 h-5 rounded-full border-2 border-white bg-[#054A50]/80 shadow-md -translate-x-1/2 -translate-y-1/2 pointer-events-none absolute"
                              style={{
                                left: `${previewImage.focalX ?? 50}%`,
                                top: `${previewImage.focalY ?? 50}%`,
                              }}
                            />
                          </>
                        )
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <ImageIcon className="w-8 h-8" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Scheduling & Active */}
              <div className="border-t border-slate-100 pt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Starts At (optional)
                  <input
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(e) => setForm((prev) => ({ ...prev, startsAt: e.target.value }))}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Ends At (optional)
                  <input
                    type="datetime-local"
                    value={form.endsAt}
                    onChange={(e) => setForm((prev) => ({ ...prev, endsAt: e.target.value }))}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <div className="flex flex-wrap gap-5 text-xs font-medium text-slate-700 md:col-span-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, isActive: e.target.checked }))
                      }
                    />
                    Active
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.showOnStorefront}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, showOnStorefront: e.target.checked }))
                      }
                    />
                    Visible on storefront
                  </label>
                </div>
              </div>
        </form>
      </AdminDrawer>
    </AdminGuardLayout>
  );
}
