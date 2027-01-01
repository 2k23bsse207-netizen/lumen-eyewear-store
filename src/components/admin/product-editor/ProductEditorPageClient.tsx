'use client';

import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Loader2,
  Plus,
  Save,
  Tag,
  X,
} from 'lucide-react';
import type {
  EyewearProduct,
  FrameShape,
  FrameSpecifications,
  FrameSwatch,
  LensTintType,
  ProductCustomizationSettings,
  ProductRelatedProductsConfig,
} from '@/types/eyewear';
import type {
  AdminProductStatus,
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
  ProductGalleryPanel,
  type MediaMetaDraft,
  type QueuedImage,
} from '@/components/admin/product-editor/ProductGalleryPanel';
import { EditorSectionCard } from '@/components/admin/product-editor/EditorSectionCard';
import { FeaturesListEditor } from '@/components/admin/product-editor/FeaturesListEditor';
import { VariantCard } from '@/components/admin/product-editor/VariantCard';
import { ProductCustomizationPanel } from '@/components/admin/product-editor/ProductCustomizationPanel';
import { RelatedProductsPanel } from '@/components/admin/product-editor/RelatedProductsPanel';
import { AdminConfirmDialog } from '@/components/admin/ui/AdminUI';
import {
  apiAdminDeleteProductMedia,
  apiAdminReorderProductMedia,
  apiAdminSaveProductModel3d,
  apiAdminUploadProductMedia,
  apiAdminUploadProductModel3dReference,
  ApiClientError,
} from '@/lib/api/client';
import { MODEL3D_MIME_TYPE } from '@/lib/model3d/glb';
import type { StagedModel3dBundle } from '@/components/admin/product-editor/Model3DStudioPanel';

// Three.js + GLTFExporter stay out of the initial admin bundle; loaded only
// when the product editor reaches the 3D studio section.
const Model3DStudioPanel = dynamic(
  () => import('@/components/admin/product-editor/Model3DStudioPanel'),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-[#DCE9EC] bg-[#F7FCFD] px-6 py-14 text-xs font-medium text-[#054A50]">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading 3D studio…
      </div>
    ),
  }
);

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

/** Auto-derived from price/compare-at price; hidden from the manual picker. */
const AUTO_DERIVED_TAGS = new Set(['on-sale', 'under-10', 'under-20', 'under-30']);

const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

const KNOWN_TAG_SET = new Set<string>(
  ADMIN_CATEGORY_TAG_OPTIONS.map((opt) => opt.tag)
);

type StockMode = 'pooled' | 'variant';

type SectionId =
  | 'section-info'
  | 'section-description'
  | 'section-images'
  | 'section-model3d'
  | 'section-pricing'
  | 'section-variants'
  | 'section-specs'
  | 'section-categories'
  | 'section-customization'
  | 'section-related';

const SECTION_NAV: { id: SectionId; num: string; label: string }[] = [
  { id: 'section-info', num: '01', label: 'Information' },
  { id: 'section-description', num: '02', label: 'Description' },
  { id: 'section-images', num: '03', label: 'Main Images' },
  { id: 'section-model3d', num: '04', label: '3D Studio' },
  { id: 'section-pricing', num: '05', label: 'Pricing & Stock' },
  { id: 'section-variants', num: '06', label: 'Colour Variants' },
  { id: 'section-specs', num: '07', label: 'Specifications' },
  { id: 'section-categories', num: '08', label: 'Categories' },
  { id: 'section-customization', num: '09', label: 'Customization' },
  { id: 'section-related', num: '10', label: 'Related' },
];

function errorKeyToSection(key: string): {
  sectionId: SectionId;
  swatchId?: string;
} {
  if (key === 'name' || key === 'slug') return { sectionId: 'section-info' };
  if (key === 'description') return { sectionId: 'section-description' };
  if (key === 'price' || key === 'originalPrice' || key === 'sku' || key === 'stock') {
    return { sectionId: 'section-pricing' };
  }
  if (
    key === 'shape' ||
    key === 'sizeLabel' ||
    key === 'material' ||
    key === 'lensWidthMm' ||
    key === 'bridgeWidthMm' ||
    key === 'templeLengthMm' ||
    key === 'frameWidthMm' ||
    key === 'lensHeightMm' ||
    key === 'weightGrams'
  ) {
    return { sectionId: 'section-specs' };
  }
  if (key === 'categoryTags') return { sectionId: 'section-categories' };
  if (key === 'swatches') return { sectionId: 'section-variants' };
  if (key.startsWith('swatch-')) {
    return { sectionId: 'section-variants', swatchId: key.slice('swatch-'.length) };
  }
  if (key.startsWith('stock-')) {
    return { sectionId: 'section-variants', swatchId: key.slice('stock-'.length) };
  }
  return { sectionId: 'section-info' };
}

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

function isAutoDraftToken(value: string, prefix: 'draft-' | 'DRAFT-'): boolean {
  return value.startsWith(prefix) && value.length === prefix.length + 8;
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

  // --- Clean empty initial state for new products (zero dummy data) --------
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [sku, setSku] = useState('');
  const [brandLine, setBrandLine] = useState('Lumen Studio');
  const [badge, setBadge] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('Ships in 48 hours');

  const [description, setDescription] = useState('');
  const [featuresText, setFeaturesText] = useState('');

  const [price, setPrice] = useState('');
  const [originalPrice, setOriginalPrice] = useState('');
  const [stock, setStock] = useState('');
  const [stockMode, setStockMode] = useState<StockMode>('pooled');
  const [status, setStatus] = useState<AdminProductStatus>('draft');

  const [swatches, setSwatches] = useState<FrameSwatch[]>([]);
  const [openSwatches, setOpenSwatches] = useState<string[]>([]);

  // Essential specifications (empty until entered)
  const [shape, setShape] = useState<FrameShape | ''>('');
  const [lensType, setLensType] = useState<LensTintType>('clear');
  const [sizeLabel, setSizeLabel] = useState<'Narrow' | 'Medium' | 'Wide' | ''>('');
  const [material, setMaterial] = useState('');
  const [lensWidthMm, setLensWidthMm] = useState('');
  const [bridgeWidthMm, setBridgeWidthMm] = useState('');
  const [templeLengthMm, setTempleLengthMm] = useState('');

  // Advanced specifications (genuinely optional, collapsed by default)
  const [frameWidthMm, setFrameWidthMm] = useState('');
  const [lensHeightMm, setLensHeightMm] = useState('');
  const [weightGrams, setWeightGrams] = useState('');
  const [pdRange, setPdRange] = useState('');
  const [rimType, setRimType] = useState('');
  const [nosePads, setNosePads] = useState('');
  const [springHinges, setSpringHinges] = useState<'unset' | 'yes' | 'no'>('unset');

  const [categoryTags, setCategoryTags] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState('');
  const [customizationSettings, setCustomizationSettings] =
    useState<ProductCustomizationSettings>({});
  const [relatedProductsConfig, setRelatedProductsConfig] =
    useState<ProductRelatedProductsConfig>({ fillRemaining: true });

  // Progressive disclosure toggles (quiet defaults)
  const [showMerchandising, setShowMerchandising] = useState(false);
  const [showFeatures, setShowFeatures] = useState(false);
  const [showAdvancedSpecs, setShowAdvancedSpecs] = useState(false);
  const [showExtraTags, setShowExtraTags] = useState(false);
  const [showMatchedCollections, setShowMatchedCollections] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savePhase, setSavePhase] = useState<'idle' | 'product' | 'uploads'>('idle');
  const [queued, setQueued] = useState<QueuedImage[]>([]);
  const [stagedModel3d, setStagedModel3d] = useState<StagedModel3dBundle | null>(null);
  const [metaDrafts, setMetaDrafts] = useState<Record<string, MediaMetaDraft>>({});
  const [pendingPooledSwitch, setPendingPooledSwitch] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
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

    const isUntitledDraft =
      (p.status === 'draft' || p.status === 'inactive') &&
      p.name === 'Untitled Draft' &&
      isAutoDraftToken(p.slug, 'draft-');
    setName(isUntitledDraft ? '' : p.name);
    setSlug(isAutoDraftToken(p.slug, 'draft-') ? '' : p.slug);
    setSlugTouched(!isAutoDraftToken(p.slug, 'draft-'));
    setSku(isAutoDraftToken(p.sku, 'DRAFT-') ? '' : p.sku);

    setBrandLine(p.brandLine || 'Lumen Studio');
    setBadge(p.badge ?? '');
    setDeliveryNote(p.deliveryNote || 'Ships in 48 hours');
    if (p.badge || (p.brandLine && p.brandLine !== 'Lumen Studio')) {
      setShowMerchandising(true);
    }

    setDescription(p.description ?? '');
    const loadedFeatures = p.features ?? [];
    setFeaturesText(loadedFeatures.join('\n'));
    if (loadedFeatures.length > 0) setShowFeatures(true);

    setPrice(typeof p.price === 'number' && p.price > 0 ? p.price.toFixed(2) : '');
    setOriginalPrice(
      typeof p.originalPrice === 'number' ? p.originalPrice.toFixed(2) : ''
    );
    setStock(typeof p.stock === 'number' && p.stock > 0 ? String(p.stock) : p.status === 'active' ? String(p.stock ?? 0) : '');
    setStockMode(hasVariantStock(p) ? 'variant' : 'pooled');
    setStatus(p.status ?? 'draft');

    const specs = p.specifications ?? ({} as Partial<FrameSpecifications>);
    setShape(p.shape ?? '');
    setLensType(p.lensType ?? 'clear');
    setSizeLabel(specs.sizeLabel ?? '');
    setMaterial(specs.material ?? '');
    setLensWidthMm(typeof specs.lensWidthMm === 'number' ? String(specs.lensWidthMm) : '');
    setBridgeWidthMm(typeof specs.bridgeWidthMm === 'number' ? String(specs.bridgeWidthMm) : '');
    setTempleLengthMm(typeof specs.templeLengthMm === 'number' ? String(specs.templeLengthMm) : '');

    setFrameWidthMm(typeof specs.frameWidthMm === 'number' ? String(specs.frameWidthMm) : '');
    setLensHeightMm(typeof specs.lensHeightMm === 'number' ? String(specs.lensHeightMm) : '');
    setWeightGrams(typeof specs.weightGrams === 'number' ? String(specs.weightGrams) : '');
    setPdRange(specs.pdRange ?? '');
    setRimType(specs.rimType ?? '');
    setNosePads(specs.nosePads ?? '');
    setSpringHinges(
      typeof specs.springHinges === 'boolean'
        ? specs.springHinges
          ? 'yes'
          : 'no'
        : 'unset'
    );

    setCategoryTags([...(p.categoryTags ?? [])]);
    setCustomizationSettings(p.customizationSettings ? { ...p.customizationSettings } : {});
    setRelatedProductsConfig(
      p.relatedProductsConfig
        ? {
            ...(p.relatedProductsConfig.pinnedProductIds
              ? { pinnedProductIds: [...p.relatedProductsConfig.pinnedProductIds] }
              : {}),
            ...(p.relatedProductsConfig.excludedProductIds
              ? { excludedProductIds: [...p.relatedProductsConfig.excludedProductIds] }
              : {}),
            fillRemaining: p.relatedProductsConfig.fillRemaining !== false,
          }
        : { fillRemaining: true }
    );
    setSwatches(
      (p.swatches ?? []).map((sw) => ({
        ...sw,
        images: sw.images ? sw.images.map((img) => ({ ...img })) : undefined,
      }))
    );
    setOpenSwatches([]);
    setBaselineEpoch((epoch) => epoch + 1);
  }, [productQuery.data?.product, hydratedId]);

  // --- Unsaved-changes tracking -------------------------------------------
  const serializeCurrent = () =>
    JSON.stringify({
      name,
      slug,
      slugTouched,
      sku,
      brandLine,
      badge,
      deliveryNote,
      description,
      featuresText,
      price,
      originalPrice,
      stock,
      stockMode,
      status,
      shape,
      lensType,
      sizeLabel,
      material,
      lensWidthMm,
      bridgeWidthMm,
      templeLengthMm,
      frameWidthMm,
      lensHeightMm,
      weightGrams,
      pdRange,
      rimType,
      nosePads,
      springHinges,
      categoryTags,
      customizationSettings,
      relatedProductsConfig,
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
  const baselineRef = useRef<string | null>(null);
  useEffect(() => {
    baselineRef.current = serializeCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baselineEpoch]);

  const dirty =
    baselineRef.current !== null &&
    (queued.length > 0 ||
      Object.keys(metaDrafts).length > 0 ||
      serializeCurrent() !== baselineRef.current);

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
    if (dirty) {
      event.preventDefault();
      setConfirmLeaveOpen(true);
    }
  };

  // --- Derived values -------------------------------------------------------
  const parsedPriceNum = price.trim() ? Number(price) : 0;
  const safeBasePrice = Number.isFinite(parsedPriceNum) ? parsedPriceNum : 0;
  const parsedOrigNum = originalPrice.trim() ? Number(originalPrice) : null;

  const matchingCollections = useMemo(() => {
    if (!shape) return [];
    return getMatchingCollectionsForProduct({
      price: safeBasePrice,
      originalPrice:
        parsedOrigNum !== null && Number.isFinite(parsedOrigNum)
          ? parsedOrigNum
          : undefined,
      shape,
      lensType,
      categoryTags,
    });
  }, [safeBasePrice, parsedOrigNum, shape, lensType, categoryTags]);

  const groupedTags = useMemo(() => {
    const groups: Record<
      'category' | 'merchandising' | 'collection',
      (typeof ADMIN_CATEGORY_TAG_OPTIONS)[number][]
    > = {
      category: [],
      merchandising: [],
      collection: [],
    };
    for (const opt of ADMIN_CATEGORY_TAG_OPTIONS) {
      if (opt.group === 'merchandising' && AUTO_DERIVED_TAGS.has(opt.tag)) {
        continue;
      }
      groups[opt.group].push(opt);
    }
    return groups;
  }, []);

  const primaryTagSet = useMemo(
    () => new Set(groupedTags.category.map((opt) => opt.tag)),
    [groupedTags.category]
  );

  const selectedExtraTags = useMemo(
    () => categoryTags.filter((tag) => !primaryTagSet.has(tag) && tag !== shape),
    [categoryTags, primaryTagSet, shape]
  );

  const customTags = useMemo(
    () => categoryTags.filter((tag) => !KNOWN_TAG_SET.has(tag) && !SHAPES.includes(tag as FrameShape)),
    [categoryTags]
  );

  const swatchStockValid = (sw: FrameSwatch) =>
    typeof sw.stock === 'number' &&
    Number.isInteger(sw.stock) &&
    sw.stock >= 0;

  const variantStockSetCount = swatches.filter(swatchStockValid).length;
  const variantStockTotal = swatches.reduce(
    (sum, sw) => sum + (swatchStockValid(sw) ? (sw.stock as number) : 0),
    0
  );
  const variantStockComplete = swatches.length > 0 && swatches.every(swatchStockValid);

  const advancedSpecCount = [
    frameWidthMm,
    lensHeightMm,
    weightGrams,
    pdRange,
    rimType,
    nosePads,
    springHinges !== 'unset' ? springHinges : '',
  ].filter((v) => v.trim().length > 0).length;

  const errorEntries = Object.entries(errors);
  const errorCount = errorEntries.length;

  const sectionErrorCounts = useMemo(() => {
    const counts: Partial<Record<SectionId, number>> = {};
    for (const key of Object.keys(errors)) {
      const { sectionId } = errorKeyToSection(key);
      counts[sectionId] = (counts[sectionId] ?? 0) + 1;
    }
    return counts;
  }, [errors]);

  const jumpToIssue = (errorKey: string) => {
    const { sectionId, swatchId } = errorKeyToSection(errorKey);
    if (errorKey === 'frameWidthMm' || errorKey === 'lensHeightMm' || errorKey === 'weightGrams') {
      setShowAdvancedSpecs(true);
    }
    if (swatchId) {
      setOpenSwatches((prev) =>
        prev.includes(swatchId) ? prev : [...prev, swatchId]
      );
      window.setTimeout(() => {
        document
          .getElementById(`variant-card-${swatchId}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 40);
      return;
    }
    window.setTimeout(() => {
      document
        .getElementById(sectionId)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  // --- Small form handlers -------------------------------------------------
  const toggleTag = (tag: string) => {
    setCategoryTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addCustomTag = () => {
    const normalized = toSlug(customTagInput);
    if (!normalized) return;
    setCategoryTags((prev) =>
      prev.includes(normalized) ? prev : [...prev, normalized]
    );
    setCustomTagInput('');
  };

  const addSwatch = () => {
    const id = makeSwatchId();
    setSwatches((prev) => [
      ...prev,
      {
        id,
        name: '',
        hex: '',
        pattern: 'solid',
        ...(stockMode === 'variant' ? { stock: undefined } : {}),
      },
    ]);
    setOpenSwatches((prev) => [...prev, id]);
    setErrors((prev) => {
      if (!prev.swatches) return prev;
      const next = { ...prev };
      delete next.swatches;
      return next;
    });
  };

  const updateSwatch = (index: number, patch: Partial<FrameSwatch>) => {
    setSwatches((prev) =>
      prev.map((sw, idx) => (idx === index ? { ...sw, ...patch } : sw))
    );
  };

  const removeSwatch = (index: number) => {
    const target = swatches[index];
    setSwatches((prev) => prev.filter((_, idx) => idx !== index));
    if (target) {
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

  const allSwatchesExpanded =
    swatches.length > 0 && swatches.every((sw) => openSwatches.includes(sw.id));

  const toggleAllSwatches = () => {
    setOpenSwatches(allSwatchesExpanded ? [] : swatches.map((sw) => sw.id));
  };

  const handleStockModeChange = (mode: StockMode) => {
    if (mode === stockMode) return;
    if (mode === 'pooled') {
      const hasEnteredVariantStock = swatches.some(
        (sw) => typeof sw.stock === 'number' && Number.isFinite(sw.stock)
      );
      if (hasEnteredVariantStock) {
        setPendingPooledSwitch(true);
        return;
      }
    }
    setPendingPooledSwitch(false);
    setSwatches((prev) => prev.map((sw) => ({ ...sw, stock: undefined })));
    setStockMode(mode);
  };

  const confirmPooledStockSwitch = () => {
    setPendingPooledSwitch(false);
    setSwatches((prev) => prev.map((sw) => ({ ...sw, stock: undefined })));
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith('stock-')) delete next[key];
      }
      return next;
    });
    setStockMode('pooled');
  };

  // --- Validation + payload -------------------------------------------------
  const parseOptionalNumber = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : undefined;
  };

  const validateForSave = (
    effectiveStatus: AdminProductStatus
  ): {
    nextErrors: Record<string, string>;
    cleanedSwatches: AdminProductSwatchInput[];
  } => {
    const isPublishing = effectiveStatus === 'active';
    const nextErrors: Record<string, string> = {};
    const pPrice = price.trim() ? Number(price) : undefined;
    const pOrig = originalPrice.trim() ? Number(originalPrice) : undefined;
    const pStock = stock.trim() ? Number(stock) : undefined;

    if (isPublishing) {
      if (!name.trim()) nextErrors.name = 'Product name is required.';
      if (!slug.trim() || !toSlug(slug)) nextErrors.slug = 'URL slug is required.';
      if (!sku.trim()) nextErrors.sku = 'Primary SKU is required.';
      if (!description.trim()) nextErrors.description = 'Description is required.';
      if (pPrice === undefined || !Number.isFinite(pPrice) || pPrice <= 0) {
        nextErrors.price = 'Enter a base price greater than $0.';
      }
      if (!shape) nextErrors.shape = 'Select a frame shape.';
      if (!sizeLabel) nextErrors.sizeLabel = 'Select a size fit.';
      if (!material.trim()) nextErrors.material = 'Enter the frame material.';
      if (!lensWidthMm.trim() || !Number.isFinite(Number(lensWidthMm))) {
        nextErrors.lensWidthMm = 'Enter lens width (mm).';
      }
      if (!bridgeWidthMm.trim() || !Number.isFinite(Number(bridgeWidthMm))) {
        nextErrors.bridgeWidthMm = 'Enter bridge width (mm).';
      }
      if (!templeLengthMm.trim() || !Number.isFinite(Number(templeLengthMm))) {
        nextErrors.templeLengthMm = 'Enter temple length (mm).';
      }
      if (categoryTags.length === 0) {
        nextErrors.categoryTags = 'Select at least one category.';
      }
      if (swatches.length === 0) {
        nextErrors.swatches = 'Add at least one colour variant before publishing.';
      }
      if (
        stockMode === 'pooled' &&
        isNew &&
        pStock !== undefined &&
        (!Number.isInteger(pStock) || pStock < 0)
      ) {
        nextErrors.stock = 'Stock must be a non-negative whole number.';
      }
    } else {
      // Draft mode: only catch clearly malformed numbers that were entered.
      if (pPrice !== undefined && (!Number.isFinite(pPrice) || pPrice < 0)) {
        nextErrors.price = 'Price cannot be negative.';
      }
      if (pStock !== undefined && (!Number.isInteger(pStock) || pStock < 0)) {
        nextErrors.stock = 'Stock must be a whole number.';
      }
    }

    if (
      pOrig !== undefined &&
      pPrice !== undefined &&
      pPrice > 0 &&
      (!Number.isFinite(pOrig) || pOrig <= pPrice)
    ) {
      nextErrors.originalPrice = 'Compare-at price must be higher than base price.';
    }

    // Check optional numeric range sanity when filled in
    const checkRange = (
      raw: string,
      key: string,
      label: string,
      min: number,
      max: number
    ) => {
      if (!raw.trim()) return;
      const val = Number(raw);
      if (!Number.isFinite(val) || val < min || val > max) {
        nextErrors[key] = `${label} must be between ${min} and ${max}.`;
      }
    };
    checkRange(lensWidthMm, 'lensWidthMm', 'Lens width', 30, 90);
    checkRange(bridgeWidthMm, 'bridgeWidthMm', 'Bridge width', 10, 35);
    checkRange(templeLengthMm, 'templeLengthMm', 'Temple length', 100, 180);
    checkRange(frameWidthMm, 'frameWidthMm', 'Frame width', 80, 200);
    checkRange(lensHeightMm, 'lensHeightMm', 'Lens height', 20, 80);
    checkRange(weightGrams, 'weightGrams', 'Weight', 1, 150);

    // Validate variants (for drafts, skip incomplete blank variants unless they have malformed data)
    const cleanedSwatches: AdminProductSwatchInput[] = [];
    const seenIds = new Set<string>();
    const seenSkus = new Set<string>();
    swatches.forEach((sw, idx) => {
      const id = sw.id.trim() || `c-${idx + 1}`;
      const label = sw.name.trim();
      const hex = sw.hex.trim();

      if (seenIds.has(id)) {
        nextErrors[`swatch-${sw.id}`] = `Duplicate variant id "${id}".`;
        return;
      }
      seenIds.add(id);

      if (!label) {
        nextErrors[`swatch-${sw.id}`] = isPublishing
          ? `Variant ${idx + 1} needs a colour name.`
          : `Enter a colour name for Variant ${idx + 1} (or remove it) before saving.`;
        return;
      }
      if (!HEX_COLOR_PATTERN.test(hex)) {
        nextErrors[`swatch-${sw.id}`] = isPublishing
          ? `${label || `Variant ${idx + 1}`} needs a valid #RRGGBB colour.`
          : `${label} needs a valid #RRGGBB colour (or remove it) before saving.`;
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
      if (
        isPublishing &&
        delta !== undefined &&
        pPrice !== undefined &&
        pPrice + delta < 0.01
      ) {
        nextErrors[`swatch-${sw.id}`] = `${label} price adjustment would drop price below $0.01.`;
        return;
      }

      if (stockMode === 'variant' && !swatchStockValid(sw)) {
        if (isPublishing) {
          nextErrors[`stock-${sw.id}`] = `Set a stock quantity for ${label}.`;
          return;
        }
        nextErrors[`stock-${sw.id}`] = `Set a stock quantity for ${label} (or switch to Pooled stock) before saving.`;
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

    // Guard all-or-nothing variant stock invariant without silently stripping entered quantities.
    if (!isPublishing && stockMode === 'variant' && cleanedSwatches.length > 0) {
      const withStock = cleanedSwatches.filter((sw) => typeof sw.stock === 'number').length;
      if (withStock > 0 && withStock !== cleanedSwatches.length) {
        for (const sw of cleanedSwatches) {
          if (typeof sw.stock !== 'number') {
            nextErrors[`stock-${sw.id}`] = `Set a stock quantity for ${sw.name} (or switch to Pooled stock) before saving.`;
          }
        }
      }
    }

    return { nextErrors, cleanedSwatches };
  };

  const buildPayload = (
    cleanedSwatches: AdminProductSwatchInput[],
    effectiveStatus: AdminProductStatus
  ): AdminProductWriteInput => {
    const pPrice = parseOptionalNumber(price);
    const pOrig = parseOptionalNumber(originalPrice);
    const pStock = parseOptionalNumber(stock);

    const baseTags = new Set(
      categoryTags.map((t) => t.trim().toLowerCase()).filter(Boolean)
    );
    if (shape) baseTags.add(shape);
    if (pOrig && pPrice && pOrig > pPrice) baseTags.add('on-sale');

    const prevSpecs = savedProduct?.specifications;
    const specifications: Record<string, unknown> = {};
    const lw = parseOptionalNumber(lensWidthMm);
    const bw = parseOptionalNumber(bridgeWidthMm);
    const tl = parseOptionalNumber(templeLengthMm);
    const fw = parseOptionalNumber(frameWidthMm);
    const lh = parseOptionalNumber(lensHeightMm);
    const wg = parseOptionalNumber(weightGrams);

    const setSpec = (key: keyof FrameSpecifications, val: unknown) => {
      if (val !== undefined && val !== '') {
        specifications[key] = val;
      } else if (prevSpecs && prevSpecs[key] !== undefined && prevSpecs[key] !== null) {
        specifications[key] = null;
      }
    };

    setSpec('sizeLabel', sizeLabel || undefined);
    setSpec('material', material.trim() || undefined);
    setSpec('lensWidthMm', lw);
    setSpec('bridgeWidthMm', bw);
    setSpec('templeLengthMm', tl);
    setSpec('frameWidthMm', fw);
    setSpec('lensHeightMm', lh);
    setSpec('weightGrams', wg);
    setSpec('rimType', rimType.trim() || undefined);
    setSpec('nosePads', nosePads.trim() || undefined);
    setSpec('pdRange', pdRange.trim() || undefined);
    setSpec(
      'springHinges',
      springHinges === 'yes' ? true : springHinges === 'no' ? false : undefined
    );

    const normalizedSlug = toSlug(slug);

    return {
      ...(name.trim() ? { name: name.trim() } : {}),
      ...(normalizedSlug ? { slug: normalizedSlug } : {}),
      ...(sku.trim() ? { sku: sku.trim() } : {}),
      brandLine: brandLine.trim() || 'Lumen Studio',
      description: description.trim(),
      ...(pPrice !== undefined ? { price: Number(pPrice.toFixed(2)) } : {}),
      originalPrice: pOrig !== undefined ? Number(pOrig.toFixed(2)) : null,
      stock:
        stockMode === 'variant' && variantStockComplete
          ? variantStockTotal
          : isNew
            ? pStock ?? 0
            : savedProduct?.stock ?? pStock ?? 0,
      status: effectiveStatus,
      ...(shape ? { shape } : {}),
      lensType,
      badge: badge.trim() || null,
      deliveryNote: deliveryNote.trim() || 'Ships in 48 hours',
      categoryTags: Array.from(baseTags),
      features: featuresText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
      specifications: specifications as Partial<FrameSpecifications>,
      swatches: cleanedSwatches,
      ...(() => {
        const hasCustomization =
          Boolean(customizationSettings.disabledOptions && Object.keys(customizationSettings.disabledOptions).length > 0) ||
          Boolean(customizationSettings.allowedOptions && Object.keys(customizationSettings.allowedOptions).length > 0) ||
          Boolean(customizationSettings.defaults && Object.keys(customizationSettings.defaults).length > 0) ||
          Boolean(
            customizationSettings.recommendedUpgrades &&
              Object.keys(customizationSettings.recommendedUpgrades).length > 0
          );
        if (hasCustomization) return { customizationSettings };
        return isNew ? {} : { customizationSettings: null };
      })(),
      ...(() => {
        const hasPins = (relatedProductsConfig.pinnedProductIds?.length ?? 0) > 0;
        const hasExclusions = (relatedProductsConfig.excludedProductIds?.length ?? 0) > 0;
        const hasFillOverride = relatedProductsConfig.fillRemaining === false;
        if (hasPins || hasExclusions || hasFillOverride) {
          return {
            relatedProductsConfig: {
              ...(hasPins ? { pinnedProductIds: relatedProductsConfig.pinnedProductIds } : {}),
              ...(hasExclusions
                ? { excludedProductIds: relatedProductsConfig.excludedProductIds }
                : {}),
              fillRemaining: relatedProductsConfig.fillRemaining !== false,
            },
          };
        }
        return isNew ? {} : { relatedProductsConfig: null };
      })(),
    };
  };

  // --- Server-state sync ---------------------------------------------------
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
        rejectReason = `Maximum ${MAX_GALLERY_IMAGES} images per gallery.`;
        break;
      }
      if (!ACCEPTED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
        rejectReason = `"${file.name}" must be JPEG, PNG, WebP or AVIF.`;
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

  const flushQueuedUploads = async (
    targetProductId: string,
    persistedSwatchIds: Set<string>
  ): Promise<{ uploaded: number; failed: number; skippedVariant: number }> => {
    let uploaded = 0;
    let failed = 0;
    let skippedVariant = 0;
    const snapshot = queued;
    for (const item of snapshot) {
      // Variant image uploads require the variant to be saved on the product first.
      if (item.scope !== 'product' && !persistedSwatchIds.has(item.scope)) {
        skippedVariant += 1;
        continue;
      }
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
          targetProductId,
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
    return { uploaded, failed, skippedVariant };
  };

  // --- Save pipeline (save product → auto-upload queued images) ------------
  const handleSave = async (targetStatus?: AdminProductStatus) => {
    if (isSaving) return;
    const effectiveStatus = targetStatus ?? status;
    const { nextErrors, cleanedSwatches } = validateForSave(effectiveStatus);

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSubmitError(null);
      const firstKey = Object.keys(nextErrors)[0]!;
      const errorSwatches = Object.keys(nextErrors)
        .map((k) => errorKeyToSection(k).swatchId)
        .filter((id): id is string => Boolean(id));
      if (errorSwatches.length > 0) {
        setOpenSwatches((prev) => Array.from(new Set([...prev, ...errorSwatches])));
      }
      jumpToIssue(firstKey);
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
        setStatus(product.status ?? effectiveStatus);
      } else {
        const res = await updateMutation.mutateAsync({
          id: savedProduct!.id,
          input: payload,
        });
        product = res.product;
        syncProductIntoState(product);
        setStatus(product.status ?? effectiveStatus);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to save product.'
      );
      setIsSaving(false);
      setSavePhase('idle');
      return;
    }

    const flushDirtyMetaDrafts = async (
      targetProduct: EyewearProduct
    ): Promise<number> => {
      const entries = Object.entries(metaDrafts);
      if (entries.length === 0) return 0;

      const byScope = new Map<
        string,
        Array<{ id: string; alt: string | null; angle: QueuedImage['angle'] }>
      >();
      const productAssetIds = new Set(
        (targetProduct.galleryImages ?? []).map((img) => img.id)
      );
      const swatchAssetScope = new Map<string, string>();
      for (const sw of targetProduct.swatches) {
        for (const img of sw.images ?? []) {
          swatchAssetScope.set(img.id, sw.id);
        }
      }

      for (const [assetId, draft] of entries) {
        const scope = productAssetIds.has(assetId)
          ? 'product'
          : swatchAssetScope.get(assetId);
        if (!scope) continue;
        const list = byScope.get(scope) ?? [];
        list.push({ id: assetId, alt: draft.alt.trim() || null, angle: draft.angle });
        byScope.set(scope, list);
      }

      let failedScopes = 0;
      const flushedIds: string[] = [];
      for (const [scope, updates] of byScope.entries()) {
        try {
          const res = await apiAdminReorderProductMedia(targetProduct.id, {
            ...(scope === 'product' ? {} : { swatchId: scope }),
            updates,
          });
          syncProductIntoState(res.product);
          updates.forEach((u) => flushedIds.push(u.id));
        } catch {
          failedScopes += 1;
        }
      }
      if (flushedIds.length > 0) {
        setMetaDrafts((prev) => {
          const next = { ...prev };
          for (const id of flushedIds) delete next[id];
          return next;
        });
      }
      return failedScopes;
    };

    const metaFlushFailures = await flushDirtyMetaDrafts(product);

    if (queued.length > 0) {
      setSavePhase('uploads');
      const persistedIds = new Set(product.swatches.map((sw) => sw.id));
      const { uploaded, failed, skippedVariant } = await flushQueuedUploads(
        product.id,
        persistedIds
      );
      uploadFailures = failed + skippedVariant;
      if (failed > 0) {
        setNotice(
          `Saved. ${uploaded} image${uploaded === 1 ? '' : 's'} uploaded, ${failed} failed — save again to retry.`
        );
      } else if (skippedVariant > 0) {
        setNotice(
          `Draft saved. ${skippedVariant} variant image${skippedVariant === 1 ? '' : 's'} will upload once the variant has a name and valid colour.`
        );
      } else if (metaFlushFailures > 0) {
        setNotice('Product saved, but some image details could not be updated. Please retry.');
      } else if (uploaded > 0) {
        showToast(
          createdThisRun
            ? `Saved ${product.name} with ${uploaded} image${uploaded === 1 ? '' : 's'}`
            : `Updated ${product.name} with ${uploaded} image${uploaded === 1 ? '' : 's'}`
        );
      }
    } else if (metaFlushFailures > 0) {
      setNotice('Product saved, but some image details could not be updated. Please retry.');
    } else {
      showToast(
        effectiveStatus === 'active'
          ? createdThisRun
            ? `Published ${product.name}`
            : `Saved ${product.name}`
          : effectiveStatus === 'draft'
          ? 'Draft saved'
          : effectiveStatus === 'archived'
          ? `${product.name} archived`
          : `${product.name} set inactive`
      );
    }

    let modelUploadFailed = 0;
    let modelUploaded = false;
    let refUploaded = 0;
    let refFailed = 0;

    if (stagedModel3d && (createdThisRun || !product.model3d)) {
      setSavePhase('uploads');
      try {
        const modelForm = new FormData();
        const glbFile = new File([stagedModel3d.blob], stagedModel3d.fileName, {
          type: MODEL3D_MIME_TYPE,
        });
        modelForm.append('file', glbFile);
        modelForm.append('config', JSON.stringify(stagedModel3d.config));
        modelForm.append('enabled', 'true');
        const modelRes = await apiAdminSaveProductModel3d(product.id, modelForm);
        product = modelRes.product;
        syncProductIntoState(product);
        modelUploaded = true;

        for (const ref of stagedModel3d.referenceFiles) {
          try {
            const refForm = new FormData();
            refForm.append('file', ref.file);
            refForm.append('angle', ref.angle);
            const refRes = await apiAdminUploadProductModel3dReference(product.id, refForm);
            product = refRes.product;
            syncProductIntoState(product);
            refUploaded += 1;
          } catch {
            refFailed += 1;
          }
        }
        setStagedModel3d(null);
      } catch {
        modelUploadFailed = 1;
      }
    }

    if (modelUploadFailed > 0) {
      setNotice(
        'Product saved, but the staged 3D GLB could not be uploaded. Open the 3D Studio section to retry.'
      );
    } else if (refFailed > 0) {
      setNotice(
        `Product and 3D model saved (${refUploaded} reference photo${refUploaded === 1 ? '' : 's'} uploaded, ${refFailed} failed).`
      );
    } else if (modelUploaded && uploadFailures === 0 && metaFlushFailures === 0) {
      showToast(
        createdThisRun
          ? `Saved ${product.name} with 3D model${refUploaded > 0 ? ` and ${refUploaded} reference photo${refUploaded === 1 ? '' : 's'}` : ''}`
          : `Updated ${product.name} with 3D model`
      );
    }

    await refreshCatalog();
    setBaselineEpoch((epoch) => epoch + 1);
    setIsSaving(false);
    setSavePhase('idle');

    if (
      createdThisRun &&
      uploadFailures === 0 &&
      metaFlushFailures === 0 &&
      modelUploadFailed === 0
    ) {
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

  const handleMetaDraftChange = (assetId: string, draft: MediaMetaDraft) => {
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
    'w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFB] text-sm text-slate-950 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15 disabled:opacity-60 transition-colors';

  if (!isNew && productQuery.isLoading) {
    return (
      <AdminGuardLayout>
        <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center space-y-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#054A50] mx-auto" />
          <p className="text-sm font-medium text-slate-600">Loading product…</p>
        </div>
      </AdminGuardLayout>
    );
  }

  if (!isNew && productQuery.isError) {
    return (
      <AdminGuardLayout>
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-10 text-center space-y-3">
          <p className="font-display font-bold text-base text-rose-950">
            Could not load product
          </p>
          <p className="text-xs text-rose-700">
            {productQuery.error instanceof Error
              ? productQuery.error.message
              : 'Product not found.'}
          </p>
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:border-[#054A50]"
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

  const activeUploadProgress =
    queued.length > 0
      ? Math.round(
          queued.reduce((sum, item) => sum + item.progress, 0) / queued.length
        )
      : 0;

  const featureCount = featuresText
    .split('\n')
    .filter((line) => line.trim().length > 0).length;

  const publishLabel = isSaving
    ? savePhase === 'uploads'
      ? `Uploading ${activeUploadProgress}%…`
      : 'Saving…'
    : isNew
      ? 'Create & Publish'
      : status === 'active'
        ? 'Save Changes'
        : 'Publish Product';

  const statusText = isSaving
    ? savePhase === 'uploads'
      ? `Uploading images (${activeUploadProgress}%)…`
      : 'Saving…'
    : dirty
      ? 'Unsaved changes'
      : savedProduct
        ? 'Saved'
        : 'Draft';

  return (
    <AdminGuardLayout>
      <div className="space-y-6 pb-4">
        {/* Minimal Header — actions live exclusively in the sticky bottom bar */}
        <header className="flex items-center justify-between gap-4 pt-1">
          <div className="flex items-center gap-3.5 min-w-0">
            <Link
              href="/admin/products"
              onClick={requestLeave}
              aria-label="Back to products"
              className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-[#054A50] hover:text-[#054A50] flex items-center justify-center shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>

            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-950 tracking-tight truncate">
                  {isNew
                    ? 'Create Product'
                    : name || savedProduct?.name || 'Untitled Draft'}
                </h1>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                    status === 'active'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : status === 'archived'
                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                      : status === 'inactive'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {status === 'active'
                    ? 'Published'
                    : status === 'archived'
                    ? 'Archived'
                    : status === 'inactive'
                    ? 'Inactive'
                    : 'Draft'}
                </span>
              </div>
            </div>
          </div>

          {!isNew && savedProduct?.status === 'active' && (
            <Link
              href={`/products/${savedProduct.slug}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-[#054A50] hover:text-[#054A50] transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View Live</span>
            </Link>
          )}
        </header>

        {/* Clickable Validation Summary */}
        {errorCount > 0 && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 space-y-2"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <p className="text-xs font-bold text-rose-950">
                Complete {errorCount} required item{errorCount === 1 ? '' : 's'} to publish
              </p>
            </div>
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {errorEntries.map(([key, message]) => (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => jumpToIssue(key)}
                    className="text-left text-xs text-rose-800 hover:text-rose-950 underline decoration-rose-300 underline-offset-2 cursor-pointer"
                  >
                    {message}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-xs font-medium text-amber-900"
          >
            {notice}
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 text-xs font-medium text-rose-800"
          >
            {submitError}
          </div>
        )}

        {/* Mobile horizontal section jump strip */}
        <nav
          aria-label="Product editor sections"
          className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
        >
          {SECTION_NAV.map((item) => {
            const count = sectionErrorCounts[item.id] ?? 0;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  count > 0
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-[#054A50] hover:text-[#054A50]'
                }`}
              >
                <span className="font-display tabular-nums text-[11px] opacity-70">
                  {item.num}
                </span>
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Minimal Sticky Outline Rail */}
          <aside className="hidden lg:block lg:col-span-3 sticky top-[5.5rem]">
            <nav
              aria-label="Product editor outline"
              className="rounded-2xl border border-slate-200/90 bg-white p-2.5 space-y-0.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              {SECTION_NAV.map((item) => {
                const count = sectionErrorCounts[item.id] ?? 0;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      count > 0
                        ? 'text-rose-800 bg-rose-50/70 hover:bg-rose-50'
                        : 'text-slate-600 hover:bg-[#E3F2F6]/65 hover:text-[#054A50]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="font-display font-bold text-[11px] tabular-nums text-slate-400">
                        {item.num}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {count > 0 && (
                      <span className="text-[10px] font-bold text-rose-700 tabular-nums shrink-0">
                        {count}
                      </span>
                    )}
                  </a>
                );
              })}
            </nav>
          </aside>

          {/* Main 7-Section Column */}
          <div className="lg:col-span-9 space-y-6">
            {/* 01 — Product Information */}
            <EditorSectionCard
              id="section-info"
              number="01"
              title="Product Information"
              hasError={Boolean(sectionErrorCounts['section-info'])}
              errorCount={sectionErrorCounts['section-info']}
            >
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Product name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setName(val);
                        if (!slugTouched) setSlug(toSlug(val));
                      }}
                      placeholder="Enter product name"
                      className={inputClass}
                    />
                    {errors.name && (
                      <p className="text-xs text-rose-600 mt-1">{errors.name}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      URL slug
                    </label>
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(e.target.value);
                      }}
                      placeholder="auto-generated-from-name"
                      className={inputClass}
                    />
                    {toSlug(slug) && (
                      <p className="text-[11px] text-slate-500 mt-1 font-mono truncate">
                        /products/{toSlug(slug)}
                      </p>
                    )}
                    {errors.slug && (
                      <p className="text-xs text-rose-600 mt-1">{errors.slug}</p>
                    )}
                  </div>
                </div>

                {/* Collapsible optional merchandising details */}
                <div className="pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    aria-expanded={showMerchandising}
                    onClick={() => setShowMerchandising((prev) => !prev)}
                    className="flex items-center justify-between w-full text-left text-xs font-semibold text-slate-700 hover:text-[#054A50] cursor-pointer transition-colors"
                  >
                    <span>
                      Brand, badge &amp; delivery
                      <span className="ml-2 font-normal text-slate-400">
                        {brandLine || 'Lumen Studio'}
                        {badge ? ` · ${badge}` : ''}
                      </span>
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        showMerchandising ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showMerchandising && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Brand line
                        </label>
                        <input
                          type="text"
                          value={brandLine}
                          onChange={(e) => setBrandLine(e.target.value)}
                          placeholder="Lumen Studio"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Badge <span className="text-slate-400 font-normal">(optional)</span>
                        </label>
                        <input
                          type="text"
                          value={badge}
                          onChange={(e) => setBadge(e.target.value)}
                          placeholder="e.g. NEW"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Delivery note
                        </label>
                        <input
                          type="text"
                          value={deliveryNote}
                          onChange={(e) => setDeliveryNote(e.target.value)}
                          placeholder="Ships in 48 hours"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </EditorSectionCard>

            {/* 02 — Product Description */}
            <EditorSectionCard
              id="section-description"
              number="02"
              title="Description"
              hasError={Boolean(sectionErrorCounts['section-description'])}
              errorCount={sectionErrorCounts['section-description']}
            >
              <div className="space-y-5">
                <div>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Write a clear overview of the frame..."
                    aria-label="Product description"
                    className="w-full p-3.5 rounded-xl border border-slate-200 bg-[#F8FAFB] text-sm text-slate-950 placeholder:text-slate-400 leading-relaxed focus:bg-white focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15 transition-colors"
                  />
                  {errors.description && (
                    <p className="text-xs text-rose-600 mt-1">{errors.description}</p>
                  )}
                </div>

                {/* Collapsible Features list */}
                <div className="pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    aria-expanded={showFeatures}
                    onClick={() => setShowFeatures((prev) => !prev)}
                    className="flex items-center justify-between w-full text-left text-xs font-semibold text-slate-700 hover:text-[#054A50] cursor-pointer transition-colors"
                  >
                    <span>
                      Product features
                      {featureCount > 0 && (
                        <span className="ml-2 font-normal text-slate-400 tabular-nums">
                          {featureCount}
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        showFeatures ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showFeatures && (
                    <div className="pt-4">
                      <FeaturesListEditor
                        value={featuresText}
                        onChange={setFeaturesText}
                        disabled={isSaving}
                      />
                    </div>
                  )}
                </div>
              </div>
            </EditorSectionCard>

            {/* 03 — Main Product Images */}
            <EditorSectionCard
              id="section-images"
              number="03"
              title="Main Product Images"
              action={
                mainAssets.length + queuedMain.length > 0 ? (
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    {mainAssets.length + queuedMain.length}
                  </span>
                ) : undefined
              }
            >
              <ProductGalleryPanel
                hasProduct={Boolean(savedProduct)}
                scope="product"
                scopeLabel="Main product images"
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
            </EditorSectionCard>

            {/* 04 — 3D Model & Virtual Try-On */}
            <EditorSectionCard
              id="section-model3d"
              number="04"
              title="3D Model & Virtual Try-On"
              description="Design the eyewear frame in real time, attach reference photos, and export a validated GLB for the admin preview."
            >
              <Model3DStudioPanel
                product={savedProduct}
                onProductUpdated={syncProductIntoState}
                draftShape={shape || undefined}
                draftSpecs={{
                  frameWidthMm: parseOptionalNumber(frameWidthMm),
                  lensWidthMm: parseOptionalNumber(lensWidthMm),
                  lensHeightMm: parseOptionalNumber(lensHeightMm),
                  bridgeWidthMm: parseOptionalNumber(bridgeWidthMm),
                  templeLengthMm: parseOptionalNumber(templeLengthMm),
                }}
                onStagedExportChange={setStagedModel3d}
              />
            </EditorSectionCard>

            {/* 05 — Pricing & Inventory */}
            <EditorSectionCard
              id="section-pricing"
              number="05"
              title="Pricing & Inventory"
              hasError={Boolean(sectionErrorCounts['section-pricing'])}
              errorCount={sectionErrorCounts['section-pricing']}
              action={
                <div className="inline-flex rounded-xl border border-slate-200 bg-[#F8FAFB] p-0.5">
                  <button
                    type="button"
                    onClick={() => handleStockModeChange('pooled')}
                    aria-pressed={stockMode === 'pooled'}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      stockMode === 'pooled'
                        ? 'bg-[#054A50] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Pooled
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStockModeChange('variant')}
                    aria-pressed={stockMode === 'variant'}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      stockMode === 'variant'
                        ? 'bg-[#054A50] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Per Variant
                  </button>
                </div>
              }
            >
              {pendingPooledSwitch && (
                <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <span>
                    Switching to <strong>Pooled</strong> stock will clear the stock quantities entered on your variants.
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPendingPooledSwitch(false)}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                    >
                      Keep Per Variant
                    </button>
                    <button
                      type="button"
                      onClick={confirmPooledStockSwitch}
                      className="px-3 py-1.5 rounded-lg bg-amber-700 font-semibold text-white hover:bg-amber-800 cursor-pointer"
                    >
                      Clear &amp; Switch
                    </button>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                    Price (USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="0.00"
                    className={`${inputClass} tabular-nums`}
                  />
                  {errors.price && (
                    <p className="text-xs text-rose-600 mt-1">{errors.price}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                    Compare-at price
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={originalPrice}
                    onChange={(e) => setOriginalPrice(e.target.value)}
                    placeholder="Optional"
                    className={`${inputClass} tabular-nums`}
                  />
                  {discountPct !== null && (
                    <p className="text-[11px] font-semibold text-emerald-700 mt-1 tabular-nums">
                      {discountPct}% off
                    </p>
                  )}
                  {errors.originalPrice && (
                    <p className="text-xs text-rose-600 mt-1">
                      {errors.originalPrice}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                    Primary SKU
                  </label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="Enter SKU"
                    className={inputClass}
                  />
                  {errors.sku && (
                    <p className="text-xs text-rose-600 mt-1">{errors.sku}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                    {stockMode === 'variant' ? 'Total stock' : 'Stock quantity'}
                  </label>
                  {stockMode === 'variant' ? (
                    <div className="h-10 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFB] flex items-center justify-between text-sm font-bold text-slate-900 tabular-nums">
                      <span>{variantStockComplete ? variantStockTotal : '—'}</span>
                      {swatches.length > 0 && (
                        <span className="text-[11px] font-medium text-slate-500">
                          {variantStockSetCount}/{swatches.length}
                        </span>
                      )}
                    </div>
                  ) : isNew ? (
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={stock}
                      onChange={(e) => setStock(e.target.value)}
                      placeholder="0"
                      className={`${inputClass} tabular-nums`}
                    />
                  ) : (
                    <div className="h-10 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFB] flex items-center justify-between text-sm font-bold text-slate-900 tabular-nums">
                      <span>{savedProduct?.stock ?? (stock || '0')}</span>
                      <Link
                        href="/admin/inventory"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#054A50] hover:underline"
                      >
                        <Boxes className="w-3 h-3" />
                        Adjust
                      </Link>
                    </div>
                  )}
                  {errors.stock && (
                    <p className="text-xs text-rose-600 mt-1">{errors.stock}</p>
                  )}
                </div>
              </div>
            </EditorSectionCard>

            {/* 06 — Frame Colour Variants */}
            <EditorSectionCard
              id="section-variants"
              number="06"
              title="Frame Colour Variants"
              hasError={Boolean(sectionErrorCounts['section-variants'])}
              errorCount={sectionErrorCounts['section-variants']}
              action={
                <div className="flex items-center gap-2">
                  {swatches.length > 1 && (
                    <button
                      type="button"
                      onClick={toggleAllSwatches}
                      className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:border-slate-300 hover:text-slate-900 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      {allSwatchesExpanded ? 'Collapse all' : 'Expand all'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={addSwatch}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#E3F2F6] text-xs font-bold text-[#054A50] hover:bg-[#CBE6EE] cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Variant</span>
                  </button>
                </div>
              }
            >
              {swatches.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-[#F8FAFB]/60 py-10 px-6 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-600">
                    No colour variants added yet.
                  </p>
                  <button
                    type="button"
                    onClick={addSwatch}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Variant</span>
                  </button>
                  {errors.swatches && (
                    <p className="text-xs font-medium text-rose-600 pt-1">
                      {errors.swatches}
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {swatches.map((sw, index) => {
                    const effectivePrice = resolveSwatchFramePrice(
                      safeBasePrice,
                      sw
                    );
                    const savedSwatch = savedProduct?.swatches.find(
                      (s) => s.id === sw.id
                    );
                    const galleryAssets = savedSwatch?.images ?? sw.images ?? [];
                    const galleryCover =
                      savedSwatch?.coverImageId ?? sw.coverImageId;
                    const swatchError =
                      errors[`swatch-${sw.id}`] ?? errors[`stock-${sw.id}`];

                    return (
                      <VariantCard
                        key={sw.id || index}
                        swatch={sw}
                        index={index}
                        isOpen={openSwatches.includes(sw.id)}
                        canRemove
                        basePrice={safeBasePrice}
                        effectivePrice={effectivePrice}
                        primarySku={sku}
                        stockMode={stockMode}
                        stockValid={swatchStockValid(sw)}
                        hasProduct={Boolean(savedProduct)}
                        galleryAssets={galleryAssets}
                        galleryCover={galleryCover}
                        queued={queued.filter((q) => q.scope === sw.id)}
                        metaDrafts={metaDrafts}
                        mediaBusy={mediaBusy}
                        mediaError={
                          mediaError?.scope === sw.id ? mediaError.message : null
                        }
                        validationError={swatchError}
                        onToggleOpen={() => toggleSwatchOpen(sw.id)}
                        onUpdate={(patch) => updateSwatch(index, patch)}
                        onRemove={() => removeSwatch(index)}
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
                        onSaveMeta={(assetId) => handleSaveMeta(sw.id, assetId)}
                      />
                    );
                  })}
                </div>
              )}
            </EditorSectionCard>

            {/* 07 — Eyewear Specifications (Product-level: Essential + Optional Advanced) */}
            <EditorSectionCard
              id="section-specs"
              number="07"
              title="Eyewear Specifications"
              hasError={Boolean(sectionErrorCounts['section-specs'])}
              errorCount={sectionErrorCounts['section-specs']}
            >
              <div className="space-y-5">
                {/* Essential specs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Frame shape
                    </label>
                    <select
                      value={shape}
                      onChange={(e) => setShape(e.target.value as FrameShape | '')}
                      className={`${inputClass} capitalize`}
                    >
                      <option value="">Select shape</option>
                      {SHAPES.map((s) => (
                        <option key={s} value={s}>
                          {s.replace('-', ' ')}
                        </option>
                      ))}
                    </select>
                    {errors.shape && (
                      <p className="text-xs text-rose-600 mt-1">{errors.shape}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Lens tint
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

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Size fit
                    </label>
                    <select
                      value={sizeLabel}
                      onChange={(e) =>
                        setSizeLabel(
                          e.target.value as 'Narrow' | 'Medium' | 'Wide' | ''
                        )
                      }
                      className={inputClass}
                    >
                      <option value="">Select fit</option>
                      <option value="Narrow">Narrow</option>
                      <option value="Medium">Medium</option>
                      <option value="Wide">Wide</option>
                    </select>
                    {errors.sizeLabel && (
                      <p className="text-xs text-rose-600 mt-1">{errors.sizeLabel}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Material
                    </label>
                    <input
                      type="text"
                      value={material}
                      onChange={(e) => setMaterial(e.target.value)}
                      placeholder="e.g. Acetate"
                      className={inputClass}
                    />
                    {errors.material && (
                      <p className="text-xs text-rose-600 mt-1">{errors.material}</p>
                    )}
                  </div>
                </div>

                {/* Essential temple measurements */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Lens width (mm)
                    </label>
                    <input
                      type="number"
                      value={lensWidthMm}
                      onChange={(e) => setLensWidthMm(e.target.value)}
                      placeholder="e.g. 50"
                      className={`${inputClass} tabular-nums`}
                    />
                    {errors.lensWidthMm && (
                      <p className="text-xs text-rose-600 mt-1">{errors.lensWidthMm}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Bridge width (mm)
                    </label>
                    <input
                      type="number"
                      value={bridgeWidthMm}
                      onChange={(e) => setBridgeWidthMm(e.target.value)}
                      placeholder="e.g. 19"
                      className={`${inputClass} tabular-nums`}
                    />
                    {errors.bridgeWidthMm && (
                      <p className="text-xs text-rose-600 mt-1">{errors.bridgeWidthMm}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Temple length (mm)
                    </label>
                    <input
                      type="number"
                      value={templeLengthMm}
                      onChange={(e) => setTempleLengthMm(e.target.value)}
                      placeholder="e.g. 145"
                      className={`${inputClass} tabular-nums`}
                    />
                    {errors.templeLengthMm && (
                      <p className="text-xs text-rose-600 mt-1">{errors.templeLengthMm}</p>
                    )}
                  </div>
                </div>

                {/* Advanced optional specifications (collapsed by default) */}
                <div className="pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    aria-expanded={showAdvancedSpecs}
                    onClick={() => setShowAdvancedSpecs((prev) => !prev)}
                    className="flex items-center justify-between w-full text-left text-xs font-semibold text-slate-700 hover:text-[#054A50] cursor-pointer transition-colors"
                  >
                    <span>
                      Advanced specifications
                      <span className="ml-2 font-normal text-slate-400 tabular-nums">
                        {advancedSpecCount > 0 ? `${advancedSpecCount} set` : 'Optional'}
                      </span>
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        showAdvancedSpecs ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showAdvancedSpecs && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Frame width (mm)
                        </label>
                        <input
                          type="number"
                          value={frameWidthMm}
                          onChange={(e) => setFrameWidthMm(e.target.value)}
                          placeholder="Optional"
                          className={`${inputClass} tabular-nums`}
                        />
                        {errors.frameWidthMm && (
                          <p className="text-xs text-rose-600 mt-1">{errors.frameWidthMm}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Lens height (mm)
                        </label>
                        <input
                          type="number"
                          value={lensHeightMm}
                          onChange={(e) => setLensHeightMm(e.target.value)}
                          placeholder="Optional"
                          className={`${inputClass} tabular-nums`}
                        />
                        {errors.lensHeightMm && (
                          <p className="text-xs text-rose-600 mt-1">{errors.lensHeightMm}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Weight (g)
                        </label>
                        <input
                          type="number"
                          value={weightGrams}
                          onChange={(e) => setWeightGrams(e.target.value)}
                          placeholder="Optional"
                          className={`${inputClass} tabular-nums`}
                        />
                        {errors.weightGrams && (
                          <p className="text-xs text-rose-600 mt-1">{errors.weightGrams}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          PD range
                        </label>
                        <input
                          type="text"
                          value={pdRange}
                          onChange={(e) => setPdRange(e.target.value)}
                          placeholder="e.g. 57–75 mm"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Rim type
                        </label>
                        <input
                          type="text"
                          value={rimType}
                          onChange={(e) => setRimType(e.target.value)}
                          placeholder="e.g. Full Rim"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Nose pads
                        </label>
                        <input
                          type="text"
                          value={nosePads}
                          onChange={(e) => setNosePads(e.target.value)}
                          placeholder="e.g. Adjustable Silicone"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Spring hinges
                        </label>
                        <select
                          value={springHinges}
                          onChange={(e) =>
                            setSpringHinges(e.target.value as 'unset' | 'yes' | 'no')
                          }
                          className={inputClass}
                        >
                          <option value="unset">Not specified</option>
                          <option value="yes">Yes</option>
                          <option value="no">No</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </EditorSectionCard>

            {/* 08 — Categories & Collections */}
            <EditorSectionCard
              id="section-categories"
              number="08"
              title="Categories & Collections"
              hasError={Boolean(sectionErrorCounts['section-categories'])}
              errorCount={sectionErrorCounts['section-categories']}
            >
              <div className="space-y-5">
                {/* Primary Categories */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    {groupedTags.category.map((opt) => {
                      const selected = categoryTags.includes(opt.tag);
                      return (
                        <button
                          key={opt.tag}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggleTag(opt.tag)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[#054A50] text-white border-[#054A50]'
                              : 'bg-[#F8FAFB] text-slate-700 border-slate-200 hover:border-[#054A50]/50 hover:text-[#054A50]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {errors.categoryTags && (
                    <p className="text-xs text-rose-600">{errors.categoryTags}</p>
                  )}
                </div>

                {/* Selected secondary/collection/custom chips (always visible when active) */}
                {selectedExtraTags.length > 0 && !showExtraTags && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedExtraTags.map((tag) => {
                      const label =
                        ADMIN_CATEGORY_TAG_OPTIONS.find((o) => o.tag === tag)?.label ?? tag;
                      return (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-[#E3F2F6] text-xs font-semibold text-[#054A50]"
                        >
                          <span>{label}</span>
                          <button
                            type="button"
                            onClick={() => toggleTag(tag)}
                            aria-label={`Remove ${label}`}
                            className="p-0.5 rounded hover:bg-[#054A50]/10 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Collapsible Collections, Merchandising & Custom Tags */}
                <div className="pt-4 border-t border-slate-100 space-y-4">
                  <button
                    type="button"
                    aria-expanded={showExtraTags}
                    onClick={() => setShowExtraTags((prev) => !prev)}
                    className="flex items-center justify-between w-full text-left text-xs font-semibold text-slate-700 hover:text-[#054A50] cursor-pointer transition-colors"
                  >
                    <span>
                      Collections, merchandising &amp; custom tags
                      {selectedExtraTags.length > 0 && (
                        <span className="ml-2 font-normal text-slate-400 tabular-nums">
                          {selectedExtraTags.length} selected
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        showExtraTags ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showExtraTags && (
                    <div className="space-y-4">
                      {(['collection', 'merchandising'] as const).map((group) => (
                        <div key={group} className="space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            {group === 'collection' ? 'Collections' : 'Merchandising'}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {groupedTags[group].map((opt) => {
                              const selected = categoryTags.includes(opt.tag);
                              return (
                                <button
                                  key={opt.tag}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => toggleTag(opt.tag)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                    selected
                                      ? 'bg-[#054A50] text-white border-[#054A50]'
                                      : 'bg-white text-slate-700 border-slate-200 hover:border-[#054A50]/50 hover:text-[#054A50]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}

                      <div className="space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Custom tags
                        </p>
                        <div className="flex items-center gap-2 max-w-md">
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
                            placeholder="Add custom tag"
                            className={inputClass}
                          />
                          <button
                            type="button"
                            disabled={!customTagInput.trim()}
                            onClick={addCustomTag}
                            className="inline-flex items-center gap-1 h-10 px-4 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 hover:border-[#054A50] hover:text-[#054A50] disabled:opacity-45 cursor-pointer transition-colors shrink-0"
                          >
                            <Tag className="w-3.5 h-3.5" />
                            <span>Add</span>
                          </button>
                        </div>

                        {customTags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {customTags.map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-[#E3F2F6] text-xs font-semibold text-[#054A50]"
                              >
                                <span>{tag}</span>
                                <button
                                  type="button"
                                  onClick={() => toggleTag(tag)}
                                  aria-label={`Remove tag ${tag}`}
                                  className="p-0.5 rounded hover:bg-[#054A50]/10 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Compact expandable matching collections summary */}
                {matchingCollections.length > 0 && (
                  <div className="pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      aria-expanded={showMatchedCollections}
                      onClick={() => setShowMatchedCollections((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline cursor-pointer tabular-nums"
                    >
                      <span>
                        Matches {matchingCollections.length} storefront collection
                        {matchingCollections.length === 1 ? '' : 's'}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          showMatchedCollections ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {showMatchedCollections && (
                      <div className="flex flex-wrap gap-1.5 pt-3">
                        {matchingCollections.map((col) => (
                          <span
                            key={col.slug}
                            className="px-2.5 py-1 rounded-lg bg-[#F8FAFB] border border-slate-200 text-[11px] font-medium text-slate-700"
                          >
                            {col.title}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </EditorSectionCard>

            <ProductCustomizationPanel
              value={customizationSettings}
              onChange={setCustomizationSettings}
            />

            <RelatedProductsPanel
              currentProductId={editingId ?? savedProduct?.id ?? null}
              currentProductSlug={savedProduct?.slug ?? (slug.trim() || null)}
              value={relatedProductsConfig}
              onChange={setRelatedProductsConfig}
            />
          </div>
        </div>

        {/* Single Sticky Bottom Action Bar */}
        <div className="sticky bottom-3 z-20 rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur shadow-[0_8px_24px_rgba(15,23,42,0.06)] overflow-hidden">
          {isSaving && savePhase === 'uploads' && (
            <div className="h-1 w-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#054A50] transition-[width] duration-200"
                style={{ width: `${activeUploadProgress}%` }}
              />
            </div>
          )}
          <div className="px-5 py-3 flex items-center justify-between gap-3">
            <span
              role="status"
              className={`text-xs font-semibold truncate ${
                isSaving
                  ? 'text-[#054A50]'
                  : dirty
                    ? 'text-slate-800'
                    : 'text-slate-500'
              }`}
            >
              {statusText}
            </span>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave('draft')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isNew ? 'Save Draft' : 'Save as Draft'}</span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave('active')}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] disabled:opacity-60 cursor-pointer transition-colors whitespace-nowrap"
              >
                {isSaving && savePhase !== 'uploads' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>{publishLabel}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <AdminConfirmDialog
        open={confirmLeaveOpen}
        onClose={() => setConfirmLeaveOpen(false)}
        onConfirm={() => {
          setConfirmLeaveOpen(false);
          router.push('/admin/products');
        }}
        title="Discard unsaved changes?"
        description="You have unsaved edits to this product. Leaving now will discard any changes that have not been saved."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
      />
    </AdminGuardLayout>
  );
}
