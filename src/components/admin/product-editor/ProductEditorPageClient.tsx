'use client';

import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  EyewearProduct,
  FrameShape,
  FrameSwatch,
  LensTintType,
} from '@/types/eyewear';
import type {
  AdminProductSwatchInput,
  AdminProductWriteInput,
} from '@/lib/adminProductShared';
import {
  ADMIN_CATEGORY_TAG_OPTIONS,
  getMatchingCollectionsForProduct,
} from '@/lib/adminCollections';
import { resolveSwatchFramePrice } from '@/lib/productVariants';
import { hasVariantStock } from '@/lib/cartStock';
import { useStore } from '@/context/StoreContext';
import {
  useAdminProductQuery,
  useCreateAdminProductMutation,
  useUpdateAdminProductMutation,
} from '@/hooks/useAdminProducts';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import {
  DEFAULT_EYEWEAR_SWATCH,
  EyewearFrameSVG,
} from '@/components/ui/EyewearFrameSVG';
import {
  ProductGalleryPanel,
  type MediaMetaDraft,
  type QueuedImage,
} from '@/components/admin/product-editor/ProductGalleryPanel';
import {
  apiAdminDeleteProductMedia,
  apiAdminReorderProductMedia,
  apiAdminUploadProductMedia,
  ApiClientError,
} from '@/lib/api/client';

// Mirrors ADMIN_MAX_GALLERY_IMAGES in src/lib/api/adminProductSchema.ts
// (kept local so schema/mongoose code stays out of the client bundle).
const MAX_GALLERY_IMAGES = 24;

const ACCEPTED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
];
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const SHAPES: FrameShape[] = [
  'square',
  'rectangle',
  'round',
  'cat-eye',
  'oval',
  'aviator',
  'browline',
  'geometric',
];

const LENS_TINTS: { id: LensTintType; label: string }[] = [
  { id: 'clear', label: 'Clear Optical' },
  { id: 'bluelight', label: 'Blokz Blue Light' },
  { id: 'sun-green', label: 'Sun Green Polarized' },
  { id: 'sport-iridium', label: 'Sport Iridium' },
  { id: 'transition-amber', label: 'Transition Amber' },
  { id: 'rose-tint', label: 'Rose Fashion Tint' },
];

const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

const DEFAULT_SWATCHES: FrameSwatch[] = [
  {
    id: 'c1',
    name: 'Classic Tortoise',
    hex: '#6F411E',
    secondaryHex: '#B87C44',
    pattern: 'tortoise',
  },
  { id: 'c2', name: 'Jet Black', hex: '#18181B', pattern: 'solid' },
];

type StockMode = 'pooled' | 'variant';

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function makeSwatchId(): string {
  return `sw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function makeQueueKey(): string {
  return `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

interface ProductEditorPageClientProps {
  productId?: string | null;
}

export function ProductEditorPageClient({
  productId = null,
}: ProductEditorPageClientProps) {
  const router = useRouter();
  const { refreshCatalog, showToast } = useStore();
  const [createdId, setCreatedId] = useState<string | null>(null);
  const isNew = !productId && !createdId;
  const editingId = productId ?? createdId;

  const productQuery = useAdminProductQuery(productId, !isNew);
  const createMutation = useCreateAdminProductMutation();
  const updateMutation = useUpdateAdminProductMutation();

  const [savedProduct, setSavedProduct] = useState<EyewearProduct | null>(null);
  const [hydratedId, setHydratedId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [sku, setSku] = useState('');
  const [brandLine, setBrandLine] = useState('Lumen Studio');
  const [price, setPrice] = useState('29.95');
  const [originalPrice, setOriginalPrice] = useState('');
  const [stock, setStock] = useState('25');
  const [stockMode, setStockMode] = useState<StockMode>('pooled');
  const [status, setStatus] = useState<'active' | 'inactive'>('inactive');
  const [shape, setShape] = useState<FrameShape>('round');
  const [lensType, setLensType] = useState<LensTintType>('clear');
  const [badge, setBadge] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('Ships in 48 hours');
  const [description, setDescription] = useState('');
  const [featuresText, setFeaturesText] = useState(
    'Acetate frame construction\nPrescription ready for single-vision and progressive lenses\nIncludes protective hard case and microfiber cleaning cloth'
  );
  const [categoryTags, setCategoryTags] = useState<string[]>(['eyeglasses']);
  const [customTagInput, setCustomTagInput] = useState('');
  const [sizeLabel, setSizeLabel] = useState<'Narrow' | 'Medium' | 'Wide'>('Medium');
  const [material, setMaterial] = useState('Acetate');
  const [rimType, setRimType] = useState('Full Rim');
  const [nosePads, setNosePads] = useState('Integrated Saddle Bridge');
  const [springHinges, setSpringHinges] = useState(true);
  const [pdRange, setPdRange] = useState('57–75 mm');
  const [frameWidthMm, setFrameWidthMm] = useState('138');
  const [lensWidthMm, setLensWidthMm] = useState('50');
  const [bridgeWidthMm, setBridgeWidthMm] = useState('19');
  const [templeLengthMm, setTempleLengthMm] = useState('145');
  const [lensHeightMm, setLensHeightMm] = useState('41');
  const [weightGrams, setWeightGrams] = useState('18');
  const [swatches, setSwatches] = useState<FrameSwatch[]>(() =>
    DEFAULT_SWATCHES.map((sw) => ({ ...sw }))
  );
  const [openSwatches, setOpenSwatches] = useState<string[]>(['c1']);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savePhase, setSavePhase] = useState<'idle' | 'product' | 'uploads'>(
    'idle'
  );
  const [queued, setQueued] = useState<QueuedImage[]>([]);
  const [metaDrafts, setMetaDrafts] = useState<Record<string, MediaMetaDraft>>({});
  const [mediaError, setMediaError] = useState<{
    scope: 'product' | string;
    message: string;
  } | null>(null);

  /** Hydrate existing product once loaded */
  useEffect(() => {
    const p = productQuery.data?.product;
    if (!p || hydratedId === p.id) return;
    setSavedProduct(p);
    setHydratedId(p.id);
    setName(p.name);
    setSlug(p.slug);
    setSlugTouched(true);
    setSku(p.sku);
    setBrandLine(p.brandLine);
    setPrice(p.price.toFixed(2));
    setOriginalPrice(
      typeof p.originalPrice === 'number' ? p.originalPrice.toFixed(2) : ''
    );
    setStock(String(p.stock ?? 0));
    setStockMode(hasVariantStock(p) ? 'variant' : 'pooled');
    setStatus(p.status ?? 'active');
    setShape(p.shape);
    setLensType(p.lensType ?? 'clear');
    setBadge(p.badge ?? '');
    setDeliveryNote(p.deliveryNote ?? 'Ships in 48 hours');
    setDescription(p.description ?? '');
    setFeaturesText((p.features ?? []).join('\n'));
    setCategoryTags([...(p.categoryTags ?? ['eyeglasses'])]);
    setSizeLabel(p.specifications.sizeLabel);
    setMaterial(p.specifications.material);
    setRimType(p.specifications.rimType);
    setNosePads(p.specifications.nosePads);
    setSpringHinges(Boolean(p.specifications.springHinges));
    setPdRange(p.specifications.pdRange);
    setFrameWidthMm(String(p.specifications.frameWidthMm));
    setLensWidthMm(String(p.specifications.lensWidthMm));
    setBridgeWidthMm(String(p.specifications.bridgeWidthMm));
    setTempleLengthMm(String(p.specifications.templeLengthMm));
    setLensHeightMm(String(p.specifications.lensHeightMm));
    setWeightGrams(String(p.specifications.weightGrams));
    setSwatches(
      p.swatches.length > 0
        ? p.swatches.map((sw) => ({
            ...sw,
            images: sw.images ? sw.images.map((img) => ({ ...img })) : undefined,
          }))
        : DEFAULT_SWATCHES.map((sw) => ({ ...sw }))
    );
    setOpenSwatches(p.swatches[0] ? [p.swatches[0].id] : []);
    setBaselineEpoch((epoch) => epoch + 1);
  }, [productQuery.data?.product, hydratedId]);

  // --- Unsaved-changes tracking -------------------------------------------
  // Serialized form values only: image assets are persisted immediately by the
  // media endpoints, so they never count as "unsaved".
  const serializeCurrent = () =>
    JSON.stringify({
      name,
      slug,
      slugTouched,
      sku,
      brandLine,
      price,
      originalPrice,
      stock,
      stockMode,
      status,
      shape,
      lensType,
      badge,
      deliveryNote,
      description,
      featuresText,
      categoryTags,
      sizeLabel,
      material,
      rimType,
      nosePads,
      springHinges,
      pdRange,
      frameWidthMm,
      lensWidthMm,
      bridgeWidthMm,
      templeLengthMm,
      lensHeightMm,
      weightGrams,
      swatches: swatches.map((sw) => ({
        id: sw.id,
        name: sw.name,
        hex: sw.hex,
        secondaryHex: sw.secondaryHex ?? null,
        pattern: sw.pattern ?? 'solid',
        sku: sw.sku ?? null,
        priceDelta: sw.priceDelta ?? null,
        stock: typeof sw.stock === 'number' ? sw.stock : null,
      })),
    });

  const [baselineEpoch, setBaselineEpoch] = useState(0);
  // null until the first capture; avoids a "dirty" flash before hydration.
  const baselineRef = useRef<string | null>(null);
  useEffect(() => {
    baselineRef.current = serializeCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baselineEpoch]);

  const dirty =
    baselineRef.current !== null &&
    (queued.length > 0 || serializeCurrent() !== baselineRef.current);

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const requestLeave = (event: MouseEvent<HTMLAnchorElement>) => {
    if (dirty && !window.confirm('You have unsaved changes. Discard them?')) {
      event.preventDefault();
    }
  };

  // --- Derived values -------------------------------------------------------
  const parsedPriceNum = Number(price);
  const parsedOrigNum = originalPrice.trim() ? Number(originalPrice) : null;

  const matchingCollections = useMemo(
    () =>
      getMatchingCollectionsForProduct({
        price: Number.isFinite(parsedPriceNum) ? parsedPriceNum : 0,
        originalPrice:
          parsedOrigNum !== null && Number.isFinite(parsedOrigNum)
            ? parsedOrigNum
            : undefined,
        shape,
        lensType,
        categoryTags,
      }),
    [parsedPriceNum, parsedOrigNum, shape, lensType, categoryTags]
  );

  const groupedTags = useMemo(() => {
    const groups: Record<'category' | 'merchandising' | 'collection', typeof ADMIN_CATEGORY_TAG_OPTIONS[number][]> = {
      category: [],
      merchandising: [],
      collection: [],
    };
    for (const opt of ADMIN_CATEGORY_TAG_OPTIONS) {
      groups[opt.group].push(opt);
    }
    return groups;
  }, []);

  const swatchStockValid = (sw: FrameSwatch) =>
    typeof sw.stock === 'number' &&
    Number.isInteger(sw.stock) &&
    sw.stock >= 0;

  const variantStockTotal = swatches.reduce(
    (sum, sw) => sum + (swatchStockValid(sw) ? (sw.stock as number) : 0),
    0
  );
  const variantStockComplete = swatches.every(swatchStockValid);

  const errorCount = Object.keys(errors).length;

  // --- Small form handlers -------------------------------------------------
  const toggleTag = (tag: string) => {
    setCategoryTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addCustomTag = () => {
    const normalized = toSlug(customTagInput);
    if (!normalized) return;
    setCategoryTags((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
    setCustomTagInput('');
  };

  const addSwatch = () => {
    const id = makeSwatchId();
    setSwatches((prev) => [
      ...prev,
      {
        id,
        name: `Color ${prev.length + 1}`,
        hex: '#054A50',
        pattern: 'solid',
        ...(stockMode === 'variant' ? { stock: undefined } : {}),
      },
    ]);
    setOpenSwatches((prev) => [...prev, id]);
  };

  const updateSwatch = (index: number, patch: Partial<FrameSwatch>) => {
    setSwatches((prev) =>
      prev.map((sw, idx) => (idx === index ? { ...sw, ...patch } : sw))
    );
  };

  const removeSwatch = (index: number) => {
    if (swatches.length <= 1) return;
    const target = swatches[index];
    setSwatches((prev) => prev.filter((_, idx) => idx !== index));
    if (target) {
      // Drop queued uploads that targeted the removed colour.
      setQueued((prev) => {
        const doomed = prev.filter((q) => q.scope === target.id);
        doomed.forEach((q) => URL.revokeObjectURL(q.previewUrl));
        return prev.filter((q) => q.scope !== target.id);
      });
      setOpenSwatches((prev) => prev.filter((id) => id !== target.id));
    }
  };

  const toggleSwatchOpen = (id: string) => {
    setOpenSwatches((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleStockModeChange = (mode: StockMode) => {
    if (mode === stockMode) return;
    // Both directions reset quantities: pooled strips them, variant mode
    // requires explicit entry (no silent zeros could zero out the product).
    setSwatches((prev) => prev.map((sw) => ({ ...sw, stock: undefined })));
    setStockMode(mode);
  };

  // --- Validation + payload -------------------------------------------------
  const validateDraft = (): {
    nextErrors: Record<string, string>;
    cleanedSwatches: AdminProductSwatchInput[];
  } => {
    const nextErrors: Record<string, string> = {};
    const pPrice = Number(price);
    const pOrig = originalPrice.trim() ? Number(originalPrice) : undefined;
    const pStock = Number(stock);

    if (!name.trim()) nextErrors.name = 'Product name is required.';
    if (!slug.trim() || !toSlug(slug)) nextErrors.slug = 'URL slug is required.';
    if (!sku.trim()) nextErrors.sku = 'Primary SKU is required.';
    if (!description.trim()) nextErrors.description = 'Description is required.';
    if (!Number.isFinite(pPrice) || pPrice <= 0) {
      nextErrors.price = 'Price must be greater than $0.';
    }
    if (pOrig !== undefined && (!Number.isFinite(pOrig) || pOrig <= pPrice)) {
      nextErrors.originalPrice = 'Compare-at price must exceed active price.';
    }
    if (stockMode === 'pooled' && isNew && (!Number.isInteger(pStock) || pStock < 0)) {
      nextErrors.stock = 'Initial stock must be a non-negative whole number.';
    }
    if (categoryTags.length === 0) {
      nextErrors.categoryTags = 'Select at least one category or collection tag.';
    }

    const cleanedSwatches: AdminProductSwatchInput[] = [];
    const seenIds = new Set<string>();
    const seenSkus = new Set<string>();
    swatches.forEach((sw, idx) => {
      const id = sw.id.trim() || `c-${idx + 1}`;
      const label = sw.name.trim() || `Color ${idx + 1}`;
      if (seenIds.has(id)) {
        nextErrors[`swatch-${sw.id}`] = `Duplicate colour id "${id}".`;
        return;
      }
      seenIds.add(id);

      const hex = sw.hex.trim();
      if (!HEX_COLOR_PATTERN.test(hex)) {
        nextErrors[`swatch-${sw.id}`] = `${label} needs a valid #RRGGBB colour.`;
        return;
      }
      const secondaryHex = sw.secondaryHex?.trim() || undefined;
      if (secondaryHex && !HEX_COLOR_PATTERN.test(secondaryHex)) {
        nextErrors[`swatch-${sw.id}`] = `${label} secondary colour must be #RRGGBB.`;
        return;
      }
      const swSku = sw.sku?.trim() || undefined;
      if (swSku) {
        const key = swSku.toLowerCase();
        if (seenSkus.has(key)) {
          nextErrors[`swatch-${sw.id}`] = `Duplicate variant SKU "${swSku}".`;
          return;
        }
        seenSkus.add(key);
      }
      const delta =
        typeof sw.priceDelta === 'number' && Number.isFinite(sw.priceDelta)
          ? sw.priceDelta
          : undefined;
      if (delta !== undefined && pPrice + delta < 0.01) {
        nextErrors[`swatch-${sw.id}`] = `${label}'s price adjustment would drop price below $0.01.`;
        return;
      }

      if (stockMode === 'variant' && !swatchStockValid(sw)) {
        nextErrors[`stock-${sw.id}`] = `Set a whole-number stock quantity for ${label}.`;
        return;
      }

      cleanedSwatches.push({
        id,
        name: label,
        hex,
        ...(secondaryHex ? { secondaryHex } : {}),
        pattern: sw.pattern || 'solid',
        ...(swSku ? { sku: swSku } : {}),
        ...(delta !== undefined && delta !== 0 ? { priceDelta: delta } : {}),
        ...(stockMode === 'variant' && typeof sw.stock === 'number'
          ? { stock: sw.stock }
          : {}),
        ...(sw.images && sw.images.length > 0 ? { images: sw.images } : {}),
        ...(sw.coverImageId ? { coverImageId: sw.coverImageId } : {}),
        ...(sw.coverImageUrl ? { coverImageUrl: sw.coverImageUrl } : {}),
      });
    });

    return { nextErrors, cleanedSwatches };
  };

  const buildPayload = (
    cleanedSwatches: AdminProductSwatchInput[],
    effectiveStatus: 'active' | 'inactive'
  ): AdminProductWriteInput => {
    const pPrice = Number(price);
    const pOrig = originalPrice.trim() ? Number(originalPrice) : undefined;
    const pStock = Number(stock);

    const baseTags = new Set(categoryTags.map((t) => t.trim().toLowerCase()).filter(Boolean));
    baseTags.add(shape);
    if (pOrig && pOrig > pPrice) baseTags.add('on-sale');

    return {
      name: name.trim(),
      slug: toSlug(slug),
      sku: sku.trim(),
      brandLine: brandLine.trim() || 'Lumen Studio',
      description: description.trim(),
      price: Number(pPrice.toFixed(2)),
      originalPrice: pOrig !== undefined ? Number(pOrig.toFixed(2)) : null,
      stock:
        stockMode === 'variant'
          ? variantStockTotal
          : isNew
            ? pStock
            : savedProduct?.stock ?? pStock,
      status: effectiveStatus,
      shape,
      lensType,
      badge: badge.trim() || null,
      deliveryNote: deliveryNote.trim() || 'Ships in 48 hours',
      categoryTags: Array.from(baseTags),
      features: featuresText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
      specifications: {
        frameWidthMm: Number(frameWidthMm) || 138,
        lensWidthMm: Number(lensWidthMm) || 50,
        bridgeWidthMm: Number(bridgeWidthMm) || 19,
        templeLengthMm: Number(templeLengthMm) || 145,
        lensHeightMm: Number(lensHeightMm) || 41,
        weightGrams: Number(weightGrams) || 18,
        sizeLabel,
        material: material.trim() || 'Acetate',
        rimType: rimType.trim() || 'Full Rim',
        nosePads: nosePads.trim() || 'Integrated Saddle Bridge',
        springHinges,
        pdRange: pdRange.trim() || '57–75 mm',
      },
      swatches: cleanedSwatches,
      ...(savedProduct?.galleryImages
        ? { galleryImages: savedProduct.galleryImages }
        : {}),
      ...(savedProduct?.coverImageId !== undefined
        ? { coverImageId: savedProduct.coverImageId ?? null }
        : {}),
    };
  };

  // --- Server-state sync ---------------------------------------------------
  /** Merges server-side gallery changes into form state without clobbering edits. */
  const syncProductIntoState = (product: EyewearProduct) => {
    setSavedProduct(product);
    setSwatches((prev) =>
      prev.map((sw) => {
        const updated = product.swatches.find((s) => s.id === sw.id);
        return updated
          ? {
              ...sw,
              images: updated.images,
              coverImageId: updated.coverImageId,
              coverImageUrl: updated.coverImageUrl,
            }
          : sw;
      })
    );
  };

  // --- Queued image uploads ------------------------------------------------
  const enqueueFiles = (
    scope: 'product' | string,
    files: File[],
    meta: { angle: QueuedImage['angle']; alt?: string },
    existingAssetCount: number
  ): void => {
    const queuedForScope = queued.filter((q) => q.scope === scope).length;
    const room = Math.max(
      0,
      MAX_GALLERY_IMAGES - existingAssetCount - queuedForScope
    );
    const accepted: File[] = [];
    let rejectReason: string | null = null;
    for (const file of files) {
      if (accepted.length >= room) {
        rejectReason = `This gallery is limited to ${MAX_GALLERY_IMAGES} images.`;
        break;
      }
      if (!ACCEPTED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
        rejectReason = `"${file.name}" is not a JPEG, PNG, WebP or AVIF image.`;
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        rejectReason = `"${file.name}" exceeds the 8 MB limit.`;
        continue;
      }
      accepted.push(file);
    }
    if (rejectReason) setMediaError({ scope, message: rejectReason });
    else setMediaError((prev) => (prev?.scope === scope ? null : prev));

    const entries: QueuedImage[] = accepted.map((file) => ({
      key: makeQueueKey(),
      scope,
      file,
      previewUrl: URL.createObjectURL(file),
      angle: meta.angle,
      ...(meta.alt ? { alt: meta.alt } : {}),
      state: 'queued',
      progress: 0,
    }));
    if (entries.length > 0) setQueued((prev) => [...prev, ...entries]);
  };

  const removeQueued = (key: string) => {
    setQueued((prev) => {
      const target = prev.find((q) => q.key === key);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.key !== key);
    });
  };

  /**
   * Uploads every queued file for the saved product, one at a time with real
   * progress. Failures keep their file queued (with the error shown) so the
   * next Save retries only what never landed.
   */
  const flushQueuedUploads = async (
    productId: string
  ): Promise<{ uploaded: number; failed: number }> => {
    let uploaded = 0;
    let failed = 0;
    const snapshot = queued;
    for (const item of snapshot) {
      setQueued((prev) =>
        prev.map((q) =>
          q.key === item.key
            ? { ...q, state: 'uploading', progress: 0, error: undefined }
            : q
        )
      );
      try {
        const formData = new FormData();
        if (item.scope !== 'product') formData.append('swatchId', item.scope);
        formData.append('angle', item.angle);
        if (item.alt) formData.append('alt', item.alt);
        formData.append('files', item.file);
        const res = await apiAdminUploadProductMedia(
          productId,
          formData,
          (percent) =>
            setQueued((prev) =>
              prev.map((q) =>
                q.key === item.key ? { ...q, progress: percent } : q
              )
            )
        );
        syncProductIntoState(res.product);
        URL.revokeObjectURL(item.previewUrl);
        setQueued((prev) => prev.filter((q) => q.key !== item.key));
        uploaded += 1;
      } catch (err) {
        failed += 1;
        setQueued((prev) =>
          prev.map((q) =>
            q.key === item.key
              ? {
                  ...q,
                  state: 'error',
                  progress: 0,
                  error:
                    err instanceof ApiClientError || err instanceof Error
                      ? err.message
                      : 'Upload failed.',
                }
              : q
          )
        );
      }
    }
    return { uploaded, failed };
  };

  // --- Save pipeline (save product → upload queued images → notify) --------
  const handleSave = async (targetStatus?: 'active' | 'inactive') => {
    if (isSaving) return;
    const effectiveStatus = targetStatus ?? status;
    const { nextErrors, cleanedSwatches } = validateDraft();

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSubmitError(null);
      return;
    }

    const payload = buildPayload(cleanedSwatches, effectiveStatus);
    const createdThisRun = !savedProduct;

    setErrors({});
    setSubmitError(null);
    setNotice(null);
    setMediaError(null);
    setIsSaving(true);
    setSavePhase('product');

    let product: EyewearProduct;
    let uploadFailures = 0;
    try {
      if (createdThisRun) {
        const res = await createMutation.mutateAsync(payload);
        product = res.product;
        setCreatedId(product.id);
        setSavedProduct(product);
        setHydratedId(product.id);
      } else {
        const res = await updateMutation.mutateAsync({
          id: savedProduct!.id,
          input: payload,
        });
        product = res.product;
        syncProductIntoState(product);
        setStatus(product.status ?? 'active');
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to save product.'
      );
      setIsSaving(false);
      setSavePhase('idle');
      return;
    }

    if (queued.length > 0) {
      setSavePhase('uploads');
      const { uploaded, failed } = await flushQueuedUploads(product.id);
      uploadFailures = failed;
      if (failed > 0) {
        setNotice(
          `Product saved. ${uploaded} image${uploaded === 1 ? '' : 's'} uploaded, ${failed} failed — press Save to retry the failed uploads.`
        );
      } else {
        showToast(
          createdThisRun
            ? `Created ${product.name} and uploaded ${uploaded} image${uploaded === 1 ? '' : 's'}`
            : `Saved ${product.name} + ${uploaded} image${uploaded === 1 ? '' : 's'}`
        );
      }
    } else {
      showToast(
        createdThisRun
          ? effectiveStatus === 'active'
            ? `Published ${product.name}`
            : `Saved draft ${product.name}`
          : `Saved ${product.name}`
      );
    }

    await refreshCatalog();
    setBaselineEpoch((epoch) => epoch + 1);
    setIsSaving(false);
    setSavePhase('idle');

    // Leave /new only when every queued upload landed; otherwise stay so a
    // failed upload can be retried without creating a duplicate product.
    if (createdThisRun && uploadFailures === 0) {
      router.replace(`/admin/products/${encodeURIComponent(product.id)}`);
    }
  };

  // --- Media operations (immediate for already-saved assets) ---------------
  const mediaBusy = savePhase !== 'idle';

  const runMediaOp = async (
    scope: 'product' | string,
    op: () => Promise<{ product: EyewearProduct }>,
    fallbackMessage: string
  ) => {
    if (mediaBusy || !editingId) return;
    setMediaError(null);
    try {
      const res = await op();
      syncProductIntoState(res.product);
    } catch (err) {
      setMediaError({
        scope,
        message: err instanceof Error ? err.message : fallbackMessage,
      });
    }
  };

  const scopeQuery = (scope: 'product' | string) =>
    scope === 'product' ? {} : { swatchId: scope };

  const handleReorder = (scope: 'product' | string, assetIds: string[]) =>
    runMediaOp(
      scope,
      () =>
        apiAdminReorderProductMedia(editingId!, {
          ...scopeQuery(scope),
          assetIds,
        }),
      'Unable to reorder images.'
    );

  const handleSetCover = (scope: 'product' | string, assetId: string) =>
    runMediaOp(
      scope,
      () =>
        apiAdminReorderProductMedia(editingId!, {
          ...scopeQuery(scope),
          coverImageId: assetId,
        }),
      'Unable to set cover image.'
    );

  const handleDeleteAsset = (scope: 'product' | string, assetId: string) =>
    runMediaOp(
      scope,
      () =>
        apiAdminDeleteProductMedia(
          editingId!,
          assetId,
          scope === 'product' ? undefined : scope
        ),
      'Unable to delete image.'
    );

  const handleMetaDraftChange = (
    assetId: string,
    draft: MediaMetaDraft
  ) => {
    setMetaDrafts((prev) => ({ ...prev, [assetId]: draft }));
  };

  const handleSaveMeta = (scope: 'product' | string, assetId: string) => {
    const draft = metaDrafts[assetId];
    if (!draft) return;
    void runMediaOp(
      scope,
      async () => {
        const res = await apiAdminReorderProductMedia(editingId!, {
          ...scopeQuery(scope),
          updates: [
            { id: assetId, alt: draft.alt.trim() || null, angle: draft.angle },
          ],
        });
        setMetaDrafts((prev) => {
          const next = { ...prev };
          delete next[assetId];
          return next;
        });
        return res;
      },
      'Unable to update image details.'
    );
  };

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-950 bg-white focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15 disabled:bg-slate-50';

  if (!isNew && productQuery.isLoading) {
    return (
      <AdminGuardLayout>
        <div className="p-12 text-center text-sm text-slate-500">
          Loading product editor...
        </div>
      </AdminGuardLayout>
    );
  }

  if (!isNew && productQuery.isError) {
    return (
      <AdminGuardLayout>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-8 text-center space-y-3">
          <p className="font-bold text-rose-900">Could not load product</p>
          <p className="text-xs text-rose-700">
            {productQuery.error instanceof Error
              ? productQuery.error.message
              : 'Product not found.'}
          </p>
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Products</span>
          </Link>
        </div>
      </AdminGuardLayout>
    );
  }

  const discountPct =
    parsedOrigNum && parsedOrigNum > parsedPriceNum && parsedPriceNum > 0
      ? Math.round(((parsedOrigNum - parsedPriceNum) / parsedOrigNum) * 100)
      : null;

  const mainAssets = savedProduct?.galleryImages ?? [];
  const queuedMain = queued.filter((q) => q.scope === 'product');

  const saveButtonLabel = isSaving
    ? savePhase === 'uploads'
      ? `Uploading ${queued.length} image${queued.length === 1 ? '' : 's'}…`
      : 'Saving…'
    : isNew
      ? 'Create & Publish'
      : status === 'active'
        ? 'Save Changes'
        : 'Publish Product';

  return (
    <AdminGuardLayout>
      <div className="space-y-6 pb-12">
        {/* Sticky Top Action Bar */}
        <div className="sticky top-0 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 bg-[#F8FAFB]/95 backdrop-blur border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin/products"
              onClick={requestLeave}
              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-[#054A50] hover:text-[#054A50] shrink-0"
              aria-label="Back to products"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display font-extrabold text-lg sm:text-xl text-slate-950 truncate">
                  {isNew ? 'Create New Eyewear Product' : name || savedProduct?.name || 'Edit Product'}
                </h1>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                    status === 'active'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {status === 'active' ? 'Published' : 'Draft'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {isNew
                  ? 'Save once — details, colours and queued images all sync together.'
                  : `ID: ${editingId}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              role="status"
              className="hidden md:inline text-[11px] font-semibold text-slate-500 mr-1"
            >
              {isSaving
                ? savePhase === 'uploads'
                  ? 'Uploading images…'
                  : 'Saving…'
                : queued.length > 0
                  ? `${queued.length} image${queued.length === 1 ? '' : 's'} waiting to upload`
                  : dirty
                    ? 'Unsaved changes'
                    : 'All changes saved'}
            </span>
            {!isNew && savedProduct?.status === 'active' && (
              <Link
                href={`/products/${savedProduct.slug}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-[#054A50]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>View Live</span>
              </Link>
            )}
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave('inactive')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isNew ? 'Save Draft' : 'Save as Draft'}</span>
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave('active')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] disabled:opacity-60 cursor-pointer"
            >
              {isSaving && savePhase !== 'uploads' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{saveButtonLabel}</span>
            </button>
          </div>
        </div>

        {/* Validation summary — GYMWEAR-style "fix N issues" panel */}
        {errorCount > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 space-y-1.5"
          >
            <p className="text-xs font-bold text-rose-900">
              Fix {errorCount} issue{errorCount === 1 ? '' : 's'} before saving
            </p>
            <ul className="list-disc list-inside text-xs text-rose-800 space-y-0.5">
              {Object.entries(errors).map(([key, message]) => (
                <li key={key}>{message}</li>
              ))}
            </ul>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
          >
            {notice}
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
          >
            {submitError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Section Navigation */}
          <aside className="lg:col-span-3">
            <nav className="sticky top-24 rounded-xl border border-slate-200 bg-white p-3 space-y-1 text-xs font-semibold">
              {[
                { href: '#basic', label: '1. Basic Information' },
                { href: '#pricing', label: '2. Pricing, SKU & Stock' },
                { href: '#categories', label: '3. Categories & Collections' },
                { href: '#specs', label: '4. Eyewear Specifications' },
                { href: '#variants', label: '5. Frame Colours & Galleries' },
                { href: '#media', label: '6. Main Product Gallery' },
              ].map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="block px-3 py-2 rounded-lg text-slate-600 hover:bg-[#E3F2F6] hover:text-[#054A50] transition-colors"
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </aside>

          {/* Main Editor Sections */}
          <div className="lg:col-span-9 space-y-6">
            {/* 1. Basic Information */}
            <section id="basic" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
              <h2 className="font-display font-bold text-base text-slate-950">
                1. Basic Information &amp; Descriptions
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Product Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setName(val);
                      if (!slugTouched) setSlug(toSlug(val));
                    }}
                    placeholder="e.g. Marseille Round"
                    className={inputClass}
                  />
                  {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    URL Slug <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(e.target.value);
                    }}
                    placeholder="marseille-round"
                    className={inputClass}
                  />
                  {errors.slug && <p className="text-xs text-rose-600 mt-1">{errors.slug}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Brand Line
                  </label>
                  <input
                    type="text"
                    value={brandLine}
                    onChange={(e) => setBrandLine(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Badge Label
                  </label>
                  <input
                    type="text"
                    value={badge}
                    onChange={(e) => setBadge(e.target.value)}
                    placeholder="BEST SELLER, NEW, POLARIZED..."
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Delivery Note
                </label>
                <input
                  type="text"
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Product Description <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full p-3 rounded-lg border border-slate-300 text-sm text-slate-950 focus:outline-none focus:border-[#054A50]"
                  />
                  {errors.description && (
                    <p className="text-xs text-rose-600 mt-1">{errors.description}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Frame Features <span className="text-slate-400 font-normal">(one per line)</span>
                  </label>
                  <textarea
                    rows={4}
                    value={featuresText}
                    onChange={(e) => setFeaturesText(e.target.value)}
                    className="w-full p-3 rounded-lg border border-slate-300 text-sm text-slate-950 focus:outline-none focus:border-[#054A50]"
                  />
                </div>
              </div>
            </section>

            {/* 2. Pricing, SKU & Stock (pooled or per-colour) */}
            <section id="pricing" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <h2 className="font-display font-bold text-base text-slate-950">
                  2. Pricing, Primary SKU &amp; Stock
                </h2>
                <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden self-start">
                  <button
                    type="button"
                    onClick={() => handleStockModeChange('pooled')}
                    aria-pressed={stockMode === 'pooled'}
                    className={`px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                      stockMode === 'pooled'
                        ? 'bg-[#054A50] text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Single stock pool
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStockModeChange('variant')}
                    aria-pressed={stockMode === 'variant'}
                    className={`px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer border-l border-slate-200 ${
                      stockMode === 'variant'
                        ? 'bg-[#054A50] text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Stock per colour
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Base Price (USD) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className={inputClass}
                  />
                  {errors.price && <p className="text-xs text-rose-600 mt-1">{errors.price}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Compare-At Price
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={originalPrice}
                    onChange={(e) => setOriginalPrice(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                  {discountPct !== null && (
                    <p className="text-[11px] font-semibold text-emerald-700 mt-1">
                      {discountPct}% off sale
                    </p>
                  )}
                  {errors.originalPrice && (
                    <p className="text-xs text-rose-600 mt-1">{errors.originalPrice}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Primary SKU <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="e.g. 1124125"
                    className={inputClass}
                  />
                  {errors.sku && <p className="text-xs text-rose-600 mt-1">{errors.sku}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {stockMode === 'variant'
                      ? 'Product Stock (sum)'
                      : isNew
                        ? 'Initial Pooled Stock'
                        : 'Current Pooled Stock'}
                  </label>
                  {stockMode === 'variant' ? (
                    <div className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between text-sm font-bold text-slate-900 tabular-nums">
                      <span>{variantStockComplete ? variantStockTotal : '—'}</span>
                      <Link
                        href="/admin/inventory"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#054A50] hover:underline"
                      >
                        <Boxes className="w-3 h-3" />
                        History
                      </Link>
                    </div>
                  ) : isNew ? (
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={stock}
                      onChange={(e) => setStock(e.target.value)}
                      className={inputClass}
                    />
                  ) : (
                    <div className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between text-sm font-bold text-slate-900 tabular-nums">
                      <span>{savedProduct?.stock ?? stock}</span>
                      <Link
                        href="/admin/inventory"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#054A50] hover:underline"
                      >
                        <Boxes className="w-3 h-3" />
                        Adjust
                      </Link>
                    </div>
                  )}
                  {errors.stock && <p className="text-xs text-rose-600 mt-1">{errors.stock}</p>}
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                {stockMode === 'variant' ? (
                  <>
                    Every frame colour carries its own quantity — set them inside
                    each colour card below. The product total is their sum and
                    updates live. Use the{' '}
                    <Link href="/admin/inventory" className="text-[#054A50] font-semibold hover:underline">
                      Inventory
                    </Link>{' '}
                    page for per-colour adjustments and movement history.
                  </>
                ) : (
                  <>
                    Stock is pooled at the product level across all frame colors. Use the{' '}
                    <Link href="/admin/inventory" className="text-[#054A50] font-semibold hover:underline">
                      Inventory
                    </Link>{' '}
                    page for everyday stock adjustments and movement history.
                  </>
                )}
              </p>
            </section>

            {/* 3. Categories, Tags & Live Collection Matching */}
            <section id="categories" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Frame Shape
                  </label>
                  <select
                    value={shape}
                    onChange={(e) => setShape(e.target.value as FrameShape)}
                    className={`${inputClass} capitalize`}
                  >
                    {SHAPES.map((s) => (
                      <option key={s} value={s}>
                        {s.replace('-', ' ')}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Default Lens Tint
                  </label>
                  <select
                    value={lensType}
                    onChange={(e) => setLensType(e.target.value as LensTintType)}
                    className={inputClass}
                  >
                    {LENS_TINTS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(['category', 'merchandising', 'collection'] as const).map((group) => (
                <div key={group} className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {group === 'category'
                      ? 'Categories'
                      : group === 'merchandising'
                        ? 'Merchandising Tags'
                        : 'Storefront Collections'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {groupedTags[group].map((opt) => {
                      const selected = categoryTags.includes(opt.tag);
                      return (
                        <button
                          key={opt.tag}
                          type="button"
                          onClick={() => toggleTag(opt.tag)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[#054A50] text-white border-[#054A50]'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="flex gap-2 max-w-sm">
                <input
                  type="text"
                  value={customTagInput}
                  onChange={(e) => setCustomTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomTag();
                    }
                  }}
                  placeholder="Add custom tag (e.g. spring-edit)"
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={addCustomTag}
                  className="px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
              {errors.categoryTags && (
                <p className="text-xs text-rose-600">{errors.categoryTags}</p>
              )}

              {/* Live Storefront Collection Match Preview */}
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFB] p-4 space-y-2">
                <p className="text-xs font-bold text-slate-900">
                  Matches {matchingCollections.length} Storefront Collection
                  {matchingCollections.length === 1 ? '' : 's'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {matchingCollections.map((col) => (
                    <span
                      key={col.slug}
                      className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-medium text-slate-700"
                    >
                      {col.title}
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* 4. Eyewear Specifications */}
            <section id="specs" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
              <h2 className="font-display font-bold text-base text-slate-950">
                4. Eyewear Specifications
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Size Fit
                  </label>
                  <select
                    value={sizeLabel}
                    onChange={(e) =>
                      setSizeLabel(e.target.value as 'Narrow' | 'Medium' | 'Wide')
                    }
                    className={inputClass}
                  >
                    <option value="Narrow">Narrow</option>
                    <option value="Medium">Medium</option>
                    <option value="Wide">Wide</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Material
                  </label>
                  <input type="text" value={material} onChange={(e) => setMaterial(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Rim Type
                  </label>
                  <input type="text" value={rimType} onChange={(e) => setRimType(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Nose Pads
                  </label>
                  <input type="text" value={nosePads} onChange={(e) => setNosePads(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Frame Width (mm)
                  </label>
                  <input type="number" value={frameWidthMm} onChange={(e) => setFrameWidthMm(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Lens Width (mm)
                  </label>
                  <input type="number" value={lensWidthMm} onChange={(e) => setLensWidthMm(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Bridge (mm)
                  </label>
                  <input type="number" value={bridgeWidthMm} onChange={(e) => setBridgeWidthMm(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Temple (mm)
                  </label>
                  <input type="number" value={templeLengthMm} onChange={(e) => setTempleLengthMm(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Lens Height (mm)
                  </label>
                  <input type="number" value={lensHeightMm} onChange={(e) => setLensHeightMm(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Weight (g)
                  </label>
                  <input type="number" value={weightGrams} onChange={(e) => setWeightGrams(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    PD Range
                  </label>
                  <input type="text" value={pdRange} onChange={(e) => setPdRange(e.target.value)} className={inputClass} />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={springHinges}
                      onChange={(e) => setSpringHinges(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#054A50]"
                    />
                    <span>Spring Hinges</span>
                  </label>
                </div>
              </div>
            </section>

            {/* 5. Frame Colour Variants — expandable cards with own galleries */}
            <section id="variants" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-base text-slate-950">
                    5. Frame Colours &amp; Variant Galleries ({swatches.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Each colour is its own expandable card with its own SKU, price
                    adjustment, stock{stockMode === 'variant' ? ' quantity' : ''} and
                    independent image gallery.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addSwatch}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#054A50] hover:bg-[#E3F2F6] cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Colour</span>
                </button>
              </div>

              <div className="space-y-3">
                {swatches.map((sw, index) => {
                  const effectivePrice = resolveSwatchFramePrice(
                    Number.isFinite(parsedPriceNum) ? parsedPriceNum : 0,
                    sw
                  );
                  const open = openSwatches.includes(sw.id);
                  const savedSwatch = savedProduct?.swatches.find(
                    (s) => s.id === sw.id
                  );
                  const galleryAssets = savedSwatch?.images ?? sw.images ?? [];
                  const galleryCover =
                    savedSwatch?.coverImageId ?? sw.coverImageId;
                  const swatchError =
                    errors[`swatch-${sw.id}`] ?? errors[`stock-${sw.id}`];
                  const queuedForSwatch = queued.filter(
                    (q) => q.scope === sw.id
                  ).length;

                  return (
                    <div
                      key={sw.id || index}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                    >
                      {/* Collapsed header */}
                      <div className="flex items-center gap-3 p-3 bg-slate-50/70">
                        <button
                          type="button"
                          onClick={() => toggleSwatchOpen(sw.id)}
                          aria-expanded={open}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <ChevronDown
                            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                              open ? '' : '-rotate-90'
                            }`}
                          />
                          <div className="w-16 h-10 rounded-lg bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0">
                            <EyewearFrameSVG
                              shape={shape}
                              swatch={sw ?? DEFAULT_EYEWEAR_SWATCH}
                              lensType={lensType}
                              variant="front"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {sw.name || `Color ${index + 1}`}
                              <span className="ml-2 inline-flex items-center gap-1 align-middle">
                                <span
                                  className="w-3 h-3 rounded-full border border-black/15 inline-block"
                                  style={{
                                    background: sw.secondaryHex
                                      ? `linear-gradient(135deg, ${sw.hex} 50%, ${sw.secondaryHex} 50%)`
                                      : sw.hex,
                                  }}
                                />
                                {sw.pattern && (
                                  <span className="text-[10px] font-medium text-slate-500 capitalize">
                                    {sw.pattern}
                                  </span>
                                )}
                              </span>
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums truncate">
                              ${effectivePrice.toFixed(2)}
                              {sw.sku ? ` · SKU ${sw.sku}` : sku ? ` · inherits SKU ${sku}` : ''}
                              {' · '}
                              {galleryAssets.length} image
                              {galleryAssets.length === 1 ? '' : 's'}
                              {queuedForSwatch > 0 &&
                                ` (+${queuedForSwatch} queued)`}
                              {stockMode === 'variant' &&
                                ` · ${
                                  swatchStockValid(sw)
                                    ? `${sw.stock} in stock`
                                    : 'stock not set'
                                }`}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={swatches.length <= 1}
                          onClick={() => removeSwatch(index)}
                          aria-label="Remove colour variant"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Expanded content */}
                      {open && (
                        <div className="p-4 space-y-4 border-t border-slate-100">
                          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                Colour Name
                              </label>
                              <input
                                type="text"
                                value={sw.name}
                                onChange={(e) =>
                                  updateSwatch(index, { name: e.target.value })
                                }
                                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                Primary Colour
                              </label>
                              <div className="flex gap-1.5">
                                <input
                                  type="color"
                                  value={
                                    HEX_COLOR_PATTERN.test(sw.hex)
                                      ? sw.hex
                                      : '#000000'
                                  }
                                  onChange={(e) =>
                                    updateSwatch(index, { hex: e.target.value })
                                  }
                                  aria-label="Primary colour picker"
                                  className="w-9 h-9 shrink-0 rounded-lg border border-slate-300 bg-white p-0.5 cursor-pointer"
                                />
                                <input
                                  type="text"
                                  value={sw.hex}
                                  onChange={(e) =>
                                    updateSwatch(index, { hex: e.target.value })
                                  }
                                  className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                Secondary Colour
                                <span className="text-slate-400 font-normal"> (opt)</span>
                              </label>
                              <div className="flex gap-1.5">
                                <input
                                  type="color"
                                  value={
                                    sw.secondaryHex &&
                                    HEX_COLOR_PATTERN.test(sw.secondaryHex)
                                      ? sw.secondaryHex
                                      : '#000000'
                                  }
                                  onChange={(e) =>
                                    updateSwatch(index, {
                                      secondaryHex: e.target.value,
                                    })
                                  }
                                  aria-label="Secondary colour picker"
                                  className="w-9 h-9 shrink-0 rounded-lg border border-slate-300 bg-white p-0.5 cursor-pointer"
                                />
                                <input
                                  type="text"
                                  value={sw.secondaryHex ?? ''}
                                  onChange={(e) =>
                                    updateSwatch(index, {
                                      secondaryHex:
                                        e.target.value || undefined,
                                    })
                                  }
                                  placeholder="None"
                                  className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                Pattern
                              </label>
                              <select
                                value={sw.pattern || 'solid'}
                                onChange={(e) =>
                                  updateSwatch(index, {
                                    pattern: e.target.value as FrameSwatch['pattern'],
                                  })
                                }
                                className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                              >
                                <option value="solid">Solid</option>
                                <option value="tortoise">Tortoise</option>
                                <option value="crystal">Crystal</option>
                                <option value="two-tone">Two-Tone</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                Variant SKU (opt)
                              </label>
                              <input
                                type="text"
                                value={sw.sku || ''}
                                onChange={(e) =>
                                  updateSwatch(index, { sku: e.target.value || undefined })
                                }
                                placeholder="Optional"
                                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                Price Δ (USD)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                value={
                                  typeof sw.priceDelta === 'number' ? String(sw.priceDelta) : ''
                                }
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateSwatch(index, {
                                    priceDelta: raw === '' ? undefined : Number(raw),
                                  });
                                }}
                                placeholder="0.00"
                                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 tabular-nums"
                              />
                            </div>
                            {stockMode === 'variant' && (
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                  Stock (units) <span className="text-rose-600">*</span>
                                </label>
                                <input
                                  type="number"
                                  step="1"
                                  min="0"
                                  value={
                                    typeof sw.stock === 'number' ? String(sw.stock) : ''
                                  }
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    updateSwatch(index, {
                                      stock:
                                        raw === '' ? undefined : Number(raw),
                                    });
                                  }}
                                  placeholder="Required"
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 tabular-nums"
                                />
                              </div>
                            )}
                          </div>

                          {swatchError && (
                            <p className="text-xs text-rose-600">{swatchError}</p>
                          )}

                          {/* Independent per-colour gallery */}
                          <div className="space-y-2">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              {sw.name || `Colour ${index + 1}`} images (
                              {galleryAssets.length})
                            </p>
                            <ProductGalleryPanel
                              hasProduct={Boolean(savedProduct)}
                              scope={sw.id}
                              scopeLabel={`the ${sw.name || 'colour'} gallery`}
                              shape={shape}
                              lensType={lensType}
                              previewSwatch={sw}
                              assets={galleryAssets}
                              coverImageId={galleryCover}
                              queued={queued.filter((q) => q.scope === sw.id)}
                              metaDrafts={metaDrafts}
                              busy={mediaBusy}
                              error={
                                mediaError?.scope === sw.id
                                  ? mediaError.message
                                  : null
                              }
                              onPickFiles={(files, meta) =>
                                enqueueFiles(sw.id, files, meta, galleryAssets.length)
                              }
                              onRemoveQueued={removeQueued}
                              onReorder={(ids) => handleReorder(sw.id, ids)}
                              onSetCover={(assetId) => handleSetCover(sw.id, assetId)}
                              onDeleteAsset={(assetId) =>
                                handleDeleteAsset(sw.id, assetId)
                              }
                              onMetaDraftChange={handleMetaDraftChange}
                              onSaveMeta={(assetId) =>
                                handleSaveMeta(sw.id, assetId)
                              }
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 6. Main Product Gallery */}
            <section id="media" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#054A50]" />
                <div>
                  <h2 className="font-display font-bold text-base text-slate-950">
                    6. Main Product Gallery
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    General product photos shared across the storefront — upload,
                    preview, reorder, pick the cover and delete. Colour-specific
                    photos live inside each colour card above.
                  </p>
                </div>
              </div>
              <ProductGalleryPanel
                hasProduct={Boolean(savedProduct)}
                scope="product"
                scopeLabel="the main product gallery"
                shape={shape}
                lensType={lensType}
                previewSwatch={swatches[0]}
                assets={mainAssets}
                coverImageId={savedProduct?.coverImageId}
                queued={queuedMain}
                metaDrafts={metaDrafts}
                busy={mediaBusy}
                error={mediaError?.scope === 'product' ? mediaError.message : null}
                onPickFiles={(files, meta) =>
                  enqueueFiles('product', files, meta, mainAssets.length)
                }
                onRemoveQueued={removeQueued}
                onReorder={(ids) => handleReorder('product', ids)}
                onSetCover={(assetId) => handleSetCover('product', assetId)}
                onDeleteAsset={(assetId) => handleDeleteAsset('product', assetId)}
                onMetaDraftChange={handleMetaDraftChange}
                onSaveMeta={(assetId) => handleSaveMeta('product', assetId)}
              />
            </section>
          </div>
        </div>
      </div>
    </AdminGuardLayout>
  );
}
