'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  EyewearImageAngle,
  EyewearProduct,
  FrameShape,
  FrameSwatch,
  LensTintType,
  ProductImageAsset,
} from '@/types/eyewear';
import type {
  AdminProductSwatchInput,
  AdminProductWriteInput,
} from '@/lib/adminProductShared';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import {
  EYEWEAR_ANGLE_LABELS,
  resolveProductCoverImage,
} from '@/lib/productMedia';
import { sanitizeImageUrl } from '@/lib/urlSafety';

interface ProductEditorModalProps {
  open: boolean;
  editingProduct: EyewearProduct | null;
  onClose: () => void;
  onSave: (
    input: AdminProductWriteInput,
    editingId: string | null
  ) => Promise<void>;
}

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

const IMAGE_ANGLES: EyewearImageAngle[] = [
  'front',
  'angled',
  'side',
  'model',
  'case',
  'detail',
];

const CATEGORY_TAG_OPTIONS = [
  'eyeglasses',
  'sunglasses',
  'bluelight',
  'sports',
  'best-sellers',
  'new-arrivals',
  'on-sale',
  'eco-friendly',
  'premium',
  'under-30',
  'under-20',
  'under-10',
  'oversized',
  'trendy-bold',
  'classic-reimagined',
];

const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function makeAssetId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function ProductEditorModal({
  open,
  editingProduct,
  onClose,
  onSave,
}: ProductEditorModalProps) {
  const isNew = !editingProduct;

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [sku, setSku] = useState('');
  const [brandLine, setBrandLine] = useState('Lumen Studio');
  const [price, setPrice] = useState('29.95');
  const [originalPrice, setOriginalPrice] = useState('');
  const [stock, setStock] = useState('25');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [shape, setShape] = useState<FrameShape>('round');
  const [lensType, setLensType] = useState<LensTintType>('clear');
  const [badge, setBadge] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('Next-day lenses available');
  const [imageUrl, setImageUrl] = useState('');
  const [galleryImages, setGalleryImages] = useState<ProductImageAsset[]>([]);
  const [coverImageId, setCoverImageId] = useState<string>('');
  const [description, setDescription] = useState('');
  const [featuresText, setFeaturesText] = useState('');
  const [categoryTags, setCategoryTags] = useState<string[]>(['eyeglasses']);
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
  const [swatches, setSwatches] = useState<FrameSwatch[]>([]);
  const [expandedSwatchMedia, setExpandedSwatchMedia] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingProduct) {
      setName(editingProduct.name);
      setSlug(editingProduct.slug);
      setSlugTouched(true);
      setSku(editingProduct.sku);
      setBrandLine(editingProduct.brandLine);
      setPrice(editingProduct.price.toFixed(2));
      setOriginalPrice(
        typeof editingProduct.originalPrice === 'number'
          ? editingProduct.originalPrice.toFixed(2)
          : ''
      );
      setStock(String(editingProduct.stock ?? 25));
      setStatus(editingProduct.status || 'active');
      setShape(editingProduct.shape);
      setLensType(editingProduct.lensType || 'clear');
      setBadge(editingProduct.badge || '');
      setDeliveryNote(editingProduct.deliveryNote || '');
      setImageUrl(editingProduct.imageUrl || '');
      setGalleryImages(
        editingProduct.galleryImages
          ? editingProduct.galleryImages.map((img) => ({ ...img }))
          : []
      );
      setCoverImageId(editingProduct.coverImageId || '');
      setDescription(editingProduct.description || '');
      setFeaturesText((editingProduct.features || []).join('\n'));
      setCategoryTags([...(editingProduct.categoryTags || ['eyeglasses'])]);
      setSizeLabel(editingProduct.specifications.sizeLabel);
      setMaterial(editingProduct.specifications.material);
      setRimType(editingProduct.specifications.rimType);
      setNosePads(editingProduct.specifications.nosePads);
      setSpringHinges(Boolean(editingProduct.specifications.springHinges));
      setPdRange(editingProduct.specifications.pdRange);
      setFrameWidthMm(String(editingProduct.specifications.frameWidthMm));
      setLensWidthMm(String(editingProduct.specifications.lensWidthMm));
      setBridgeWidthMm(String(editingProduct.specifications.bridgeWidthMm));
      setTempleLengthMm(String(editingProduct.specifications.templeLengthMm));
      setLensHeightMm(String(editingProduct.specifications.lensHeightMm));
      setWeightGrams(String(editingProduct.specifications.weightGrams));
      setSwatches(
        editingProduct.swatches.length > 0
          ? editingProduct.swatches.map((sw) => ({
              ...sw,
              images: sw.images ? sw.images.map((img) => ({ ...img })) : undefined,
            }))
          : [{ id: 'c1', name: 'Jet Black', hex: '#18181B', pattern: 'solid' }]
      );
    } else {
      setName('');
      setSlug('');
      setSlugTouched(false);
      setSku(String(Math.floor(1000000 + Math.random() * 8999999)));
      setBrandLine('Lumen Studio');
      setPrice('29.95');
      setOriginalPrice('');
      setStock('30');
      setStatus('active');
      setShape('round');
      setLensType('clear');
      setBadge('NEW');
      setDeliveryNote('Next-day lenses available');
      setImageUrl('');
      setGalleryImages([]);
      setCoverImageId('');
      setDescription(
        'Lightweight optical frame engineered with balanced bridge geometry and custom prescription readiness.'
      );
      setFeaturesText(
        [
          'Acetate frame construction',
          'Prescription ready for single-vision and progressive lenses',
          'Includes protective hard case and microfiber cleaning cloth',
        ].join('\n')
      );
      setCategoryTags(['eyeglasses', 'new-arrivals']);
      setSizeLabel('Medium');
      setMaterial('Acetate');
      setRimType('Full Rim');
      setNosePads('Integrated Saddle Bridge');
      setSpringHinges(true);
      setPdRange('57–75 mm');
      setFrameWidthMm('138');
      setLensWidthMm('50');
      setBridgeWidthMm('19');
      setTempleLengthMm('145');
      setLensHeightMm('41');
      setWeightGrams('18');
      setSwatches([
        { id: 'c1', name: 'Classic Tortoise', hex: '#6F411E', secondaryHex: '#B87C44', pattern: 'tortoise' },
        { id: 'c2', name: 'Jet Black', hex: '#18181B', pattern: 'solid' },
      ]);
    }
    setExpandedSwatchMedia({});
    setErrors({});
    setSubmitError(null);
    setIsSubmitting(false);
  }, [open, editingProduct]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isSubmitting, onClose]);

  const availableTags = useMemo(() => {
    const merged = new Set(CATEGORY_TAG_OPTIONS);
    for (const tag of categoryTags) {
      merged.add(tag);
    }
    return Array.from(merged);
  }, [categoryTags]);

  const previewCoverUrl = useMemo(
    () =>
      resolveProductCoverImage({
        imageUrl: imageUrl.trim() || undefined,
        coverImageId: coverImageId || undefined,
        galleryImages,
        swatches,
      }),
    [imageUrl, coverImageId, galleryImages, swatches]
  );

  if (!open) return null;

  const toggleTag = (tag: string) => {
    setCategoryTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  // Product gallery handlers
  const addGalleryImage = () => {
    const nextAsset: ProductImageAsset = {
      id: makeAssetId('img'),
      url: '',
      angle: galleryImages.length === 0 ? 'front' : 'angled',
      alt: name.trim() || undefined,
      sortOrder: galleryImages.length,
    };
    setGalleryImages((prev) => [...prev, nextAsset]);
  };

  const updateGalleryImage = (index: number, patch: Partial<ProductImageAsset>) => {
    setGalleryImages((prev) =>
      prev.map((img, idx) => (idx === index ? { ...img, ...patch } : img))
    );
  };

  const removeGalleryImage = (index: number) => {
    const target = galleryImages[index];
    setGalleryImages((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((img, idx) => ({ ...img, sortOrder: idx }))
    );
    if (target && coverImageId === target.id) {
      setCoverImageId('');
    }
  };

  // Swatch handlers
  const addSwatch = () => {
    setSwatches((prev) => [
      ...prev,
      {
        id: makeAssetId('sw'),
        name: `Color ${prev.length + 1}`,
        hex: '#054A50',
        pattern: 'solid',
      },
    ]);
  };

  const updateSwatch = (index: number, patch: Partial<FrameSwatch>) => {
    setSwatches((prev) =>
      prev.map((sw, idx) => (idx === index ? { ...sw, ...patch } : sw))
    );
  };

  const removeSwatch = (index: number) => {
    if (swatches.length <= 1) return;
    setSwatches((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addSwatchImage = (swatchIndex: number) => {
    setSwatches((prev) =>
      prev.map((sw, idx) => {
        if (idx !== swatchIndex) return sw;
        const current = sw.images ?? [];
        return {
          ...sw,
          images: [
            ...current,
            {
              id: makeAssetId('swimg'),
              url: '',
              angle: current.length === 0 ? 'front' : 'angled',
              alt: name.trim() ? `${name.trim()} — ${sw.name}` : sw.name,
              sortOrder: current.length,
            },
          ],
        };
      })
    );
  };

  const updateSwatchImage = (
    swatchIndex: number,
    imageIndex: number,
    patch: Partial<ProductImageAsset>
  ) => {
    setSwatches((prev) =>
      prev.map((sw, idx) => {
        if (idx !== swatchIndex) return sw;
        const current = sw.images ?? [];
        return {
          ...sw,
          images: current.map((img, i) =>
            i === imageIndex ? { ...img, ...patch } : img
          ),
        };
      })
    );
  };

  const removeSwatchImage = (swatchIndex: number, imageIndex: number) => {
    setSwatches((prev) =>
      prev.map((sw, idx) => {
        if (idx !== swatchIndex) return sw;
        const current = sw.images ?? [];
        const removed = current[imageIndex];
        const nextImages = current
          .filter((_, i) => i !== imageIndex)
          .map((img, i) => ({ ...img, sortOrder: i }));
        return {
          ...sw,
          images: nextImages,
          coverImageId:
            removed && sw.coverImageId === removed.id ? undefined : sw.coverImageId,
        };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const nextErrors: Record<string, string> = {};
    const parsedPrice = Number(price);
    const parsedOrig = originalPrice.trim() ? Number(originalPrice) : undefined;
    const parsedStock = Number(stock);

    const parsedFrameW = Number(frameWidthMm);
    const parsedLensW = Number(lensWidthMm);
    const parsedBridgeW = Number(bridgeWidthMm);
    const parsedTempleL = Number(templeLengthMm);
    const parsedLensH = Number(lensHeightMm);
    const parsedWeight = Number(weightGrams);

    if (!name.trim()) nextErrors.name = 'Product name is required.';
    if (!slug.trim() || !toSlug(slug)) nextErrors.slug = 'URL slug is required.';
    if (!sku.trim()) nextErrors.sku = 'SKU is required.';
    if (!description.trim()) nextErrors.description = 'Description is required.';
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      nextErrors.price = 'Enter a valid price greater than $0.';
    }
    if (
      parsedOrig !== undefined &&
      (!Number.isFinite(parsedOrig) || parsedOrig <= parsedPrice)
    ) {
      nextErrors.originalPrice = 'Original price must exceed active price.';
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      nextErrors.stock = 'Stock must be a non-negative whole integer.';
    }
    if (categoryTags.length === 0) {
      nextErrors.categoryTags = 'Select at least one category tag.';
    }

    const sanitizedMainImage = imageUrl.trim()
      ? sanitizeImageUrl(imageUrl)
      : undefined;
    if (imageUrl.trim() && !sanitizedMainImage) {
      nextErrors.imageUrl = 'Enter a valid http(s) URL or root-relative / path.';
    }

    // Validate product gallery assets
    const cleanedGallery: ProductImageAsset[] = [];
    const seenGalleryIds = new Set<string>();
    galleryImages.forEach((img, idx) => {
      const trimmedUrl = img.url.trim();
      if (!trimmedUrl) {
        nextErrors.gallery = `Gallery image #${idx + 1} requires a URL.`;
        return;
      }
      const safe = sanitizeImageUrl(trimmedUrl);
      if (!safe) {
        nextErrors.gallery = `Gallery image #${idx + 1} must be a valid http(s) or / path.`;
        return;
      }
      if (seenGalleryIds.has(img.id)) {
        nextErrors.gallery = `Duplicate gallery image id "${img.id}".`;
        return;
      }
      seenGalleryIds.add(img.id);
      cleanedGallery.push({
        id: img.id.trim(),
        url: safe,
        ...(img.alt?.trim() ? { alt: img.alt.trim() } : {}),
        ...(img.angle ? { angle: img.angle } : {}),
        sortOrder: idx,
        ...(img.width && img.width > 0 ? { width: Math.floor(img.width) } : {}),
        ...(img.height && img.height > 0 ? { height: Math.floor(img.height) } : {}),
      });
    });

    const effectiveCoverId =
      coverImageId && seenGalleryIds.has(coverImageId) ? coverImageId : undefined;

    // Validate specifications bounds matching Mongoose schema
    if (!Number.isFinite(parsedFrameW) || parsedFrameW < 80 || parsedFrameW > 200) {
      nextErrors.frameWidthMm = '80–200 mm';
    }
    if (!Number.isFinite(parsedLensW) || parsedLensW < 30 || parsedLensW > 90) {
      nextErrors.lensWidthMm = '30–90 mm';
    }
    if (!Number.isFinite(parsedBridgeW) || parsedBridgeW < 10 || parsedBridgeW > 35) {
      nextErrors.bridgeWidthMm = '10–35 mm';
    }
    if (!Number.isFinite(parsedTempleL) || parsedTempleL < 100 || parsedTempleL > 180) {
      nextErrors.templeLengthMm = '100–180 mm';
    }
    if (!Number.isFinite(parsedLensH) || parsedLensH < 20 || parsedLensH > 80) {
      nextErrors.lensHeightMm = '20–80 mm';
    }
    if (!Number.isFinite(parsedWeight) || parsedWeight < 1 || parsedWeight > 150) {
      nextErrors.weightGrams = '1–150 g';
    }

    // Validate swatches
    const cleanedSwatches: AdminProductSwatchInput[] = [];
    const seenSwatchIds = new Set<string>();
    swatches.forEach((sw, idx) => {
      const id = sw.id.trim() || `c-${idx + 1}`;
      if (seenSwatchIds.has(id)) {
        nextErrors.swatches = `Duplicate swatch id "${id}".`;
        return;
      }
      seenSwatchIds.add(id);

      const hex = sw.hex.trim();
      if (!HEX_COLOR_PATTERN.test(hex)) {
        nextErrors.swatches = `Swatch "${sw.name || id}" needs a valid 6-digit hex color.`;
        return;
      }

      const secondaryHex = sw.secondaryHex?.trim() || undefined;
      if (secondaryHex && !HEX_COLOR_PATTERN.test(secondaryHex)) {
        nextErrors.swatches = `Swatch "${sw.name || id}" secondary hex must be #RRGGBB.`;
        return;
      }

      const cleanedSwatchImages: ProductImageAsset[] = [];
      const seenSwImgIds = new Set<string>();
      (sw.images ?? []).forEach((img, imgIdx) => {
        const trimmedUrl = img.url.trim();
        if (!trimmedUrl) {
          nextErrors.swatches = `Swatch "${sw.name}" image #${imgIdx + 1} requires a URL.`;
          return;
        }
        const safe = sanitizeImageUrl(trimmedUrl);
        if (!safe) {
          nextErrors.swatches = `Swatch "${sw.name}" image #${imgIdx + 1} URL is invalid.`;
          return;
        }
        seenSwImgIds.add(img.id);
        cleanedSwatchImages.push({
          id: img.id.trim(),
          url: safe,
          ...(img.alt?.trim() ? { alt: img.alt.trim() } : {}),
          ...(img.angle ? { angle: img.angle } : {}),
          sortOrder: imgIdx,
          ...(img.width && img.width > 0 ? { width: Math.floor(img.width) } : {}),
          ...(img.height && img.height > 0 ? { height: Math.floor(img.height) } : {}),
        });
      });

      const swCoverUrlRaw = sw.coverImageUrl?.trim();
      const swCoverUrl = swCoverUrlRaw ? sanitizeImageUrl(swCoverUrlRaw) : undefined;
      if (swCoverUrlRaw && !swCoverUrl) {
        nextErrors.swatches = `Swatch "${sw.name}" cover image URL is invalid.`;
        return;
      }

      const swCoverId =
        sw.coverImageId && seenSwImgIds.has(sw.coverImageId)
          ? sw.coverImageId
          : undefined;

      cleanedSwatches.push({
        id,
        name: sw.name.trim() || `Color ${idx + 1}`,
        hex,
        ...(secondaryHex ? { secondaryHex } : {}),
        pattern: sw.pattern || 'solid',
        ...(cleanedSwatchImages.length > 0 ? { images: cleanedSwatchImages } : {}),
        ...(swCoverId ? { coverImageId: swCoverId } : {}),
        ...(swCoverUrl ? { coverImageUrl: swCoverUrl } : {}),
      });
    });

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSubmitError('Please fix the highlighted fields before saving.');
      return;
    }

    const baseTags = new Set(categoryTags.map((t) => t.trim().toLowerCase()).filter(Boolean));
    baseTags.add(shape);
    if (parsedOrig && parsedOrig > parsedPrice) {
      baseTags.add('on-sale');
    }

    const features = featuresText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const payload: AdminProductWriteInput = {
      name: name.trim(),
      slug: toSlug(slug),
      sku: sku.trim(),
      brandLine: brandLine.trim() || 'Lumen Studio',
      description: description.trim(),
      price: Number(parsedPrice.toFixed(2)),
      originalPrice: parsedOrig !== undefined ? Number(parsedOrig.toFixed(2)) : null,
      stock: parsedStock,
      status,
      shape,
      lensType,
      badge: badge.trim() || null,
      deliveryNote: deliveryNote.trim() || 'Ships in 48 hours',
      categoryTags: Array.from(baseTags),
      features,
      specifications: {
        frameWidthMm: parsedFrameW,
        lensWidthMm: parsedLensW,
        bridgeWidthMm: parsedBridgeW,
        templeLengthMm: parsedTempleL,
        lensHeightMm: parsedLensH,
        weightGrams: parsedWeight,
        sizeLabel,
        material: material.trim() || 'Acetate',
        rimType: rimType.trim() || 'Full Rim',
        nosePads: nosePads.trim() || 'Integrated Saddle Bridge',
        springHinges,
        pdRange: pdRange.trim() || '57–75 mm',
      },
      swatches: cleanedSwatches,
      imageUrl: sanitizedMainImage ?? null,
      coverImageId: effectiveCoverId ?? null,
      galleryImages: cleanedGallery,
    };

    setErrors({});
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      await onSave(payload, editingProduct?.id ?? null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to save product. Please try again.';
      setSubmitError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-950 bg-white focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15 disabled:bg-slate-50 disabled:text-slate-500';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-950/50"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-editor-title"
        className="relative z-10 w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2
              id="product-editor-title"
              className="font-display font-extrabold text-lg text-slate-950"
            >
              {isNew ? 'Add New Eyewear Product' : `Edit ${editingProduct.name}`}
            </h2>
            <p className="text-xs text-slate-500">
              Changes persist directly to the catalog database and update the storefront.
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto p-6 space-y-6">
          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
            >
              {submitError}
            </div>
          )}

          {/* Live Frame Preview Strip */}
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFB] p-4 flex items-center gap-5">
            <div className="w-28 h-16 rounded-lg bg-white border border-slate-200 p-2 flex items-center justify-center shrink-0 overflow-hidden">
              {previewCoverUrl ? (
                <img
                  src={previewCoverUrl}
                  alt={name || 'Product preview'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              ) : (
                <EyewearFrameSVG
                  shape={shape}
                  swatch={swatches[0]}
                  lensType={lensType}
                  variant="front"
                />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-950 truncate">
                {name.trim() || 'Untitled Frame'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {brandLine || 'Lumen Studio'} · ${Number(price || 0).toFixed(2)} · {stock || 0} in stock · {status === 'active' ? 'Active on Storefront' : 'Inactive (Hidden)'}
              </p>
              {editingProduct && (
                <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                  ID: {editingProduct.id} · ★ {editingProduct.rating.toFixed(1)} ({editingProduct.reviewCount} reviews — managed automatically)
                </p>
              )}
            </div>
          </div>

          {/* Core Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Product Name <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={name}
                disabled={isSubmitting}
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
                disabled={isSubmitting}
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
                SKU <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={sku}
                disabled={isSubmitting}
                onChange={(e) => setSku(e.target.value)}
                className={inputClass}
              />
              {errors.sku && <p className="text-xs text-rose-600 mt-1">{errors.sku}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Brand Line
              </label>
              <input
                type="text"
                value={brandLine}
                disabled={isSubmitting}
                onChange={(e) => setBrandLine(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* Pricing, Inventory, Status */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Price (USD) <span className="text-rose-600">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={price}
                disabled={isSubmitting}
                onChange={(e) => setPrice(e.target.value)}
                className={inputClass}
              />
              {errors.price && <p className="text-xs text-rose-600 mt-1">{errors.price}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Compare At Price
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={originalPrice}
                disabled={isSubmitting}
                onChange={(e) => setOriginalPrice(e.target.value)}
                placeholder="Optional"
                className={inputClass}
              />
              {errors.originalPrice && (
                <p className="text-xs text-rose-600 mt-1">{errors.originalPrice}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Stock Quantity <span className="text-rose-600">*</span>
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={stock}
                disabled={isSubmitting}
                onChange={(e) => setStock(e.target.value)}
                className={inputClass}
              />
              {errors.stock && <p className="text-xs text-rose-600 mt-1">{errors.stock}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Catalog Status
              </label>
              <select
                value={status}
                disabled={isSubmitting}
                onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                className={inputClass}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {/* Shape, Lens Tint, Badge, Delivery Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Frame Shape
              </label>
              <select
                value={shape}
                disabled={isSubmitting}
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
                disabled={isSubmitting}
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
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Badge Label
              </label>
              <input
                type="text"
                value={badge}
                disabled={isSubmitting}
                onChange={(e) => setBadge(e.target.value)}
                placeholder="BEST SELLER, NEW, POLARIZED..."
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Delivery Note
              </label>
              <input
                type="text"
                value={deliveryNote}
                disabled={isSubmitting}
                onChange={(e) => setDeliveryNote(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* Product Media Gallery (URL-based, no uploads in Stage 2) */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Product Media &amp; Cover Selection
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Provide http(s) or root-relative image URLs. Leave blank to use built-in eyewear studio graphics.
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={addGalleryImage}
                className="self-start sm:self-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#054A50] hover:bg-[#E3F2F6] transition-colors cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Gallery Image</span>
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Canonical Cover Image URL <span className="text-slate-400 font-normal">(optional fallback)</span>
              </label>
              <input
                type="text"
                value={imageUrl}
                disabled={isSubmitting}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://... or /images/frames/..."
                className={inputClass}
              />
              {errors.imageUrl && (
                <p className="text-xs text-rose-600 mt-1">{errors.imageUrl}</p>
              )}
            </div>

            {galleryImages.length > 0 && (
              <div className="space-y-2">
                {galleryImages.map((img, idx) => {
                  const isCover = coverImageId === img.id;
                  return (
                    <div
                      key={img.id}
                      className={`p-3 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center ${
                        isCover
                          ? 'border-[#054A50] bg-[#F2F8F9]'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <div className="sm:col-span-5">
                        <input
                          type="text"
                          value={img.url}
                          disabled={isSubmitting}
                          onChange={(e) =>
                            updateGalleryImage(idx, { url: e.target.value })
                          }
                          placeholder="https://... image URL"
                          aria-label={`Gallery image ${idx + 1} URL`}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <select
                          value={img.angle || 'front'}
                          disabled={isSubmitting}
                          onChange={(e) =>
                            updateGalleryImage(idx, {
                              angle: e.target.value as EyewearImageAngle,
                            })
                          }
                          aria-label={`Gallery image ${idx + 1} angle`}
                          className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        >
                          {IMAGE_ANGLES.map((angle) => (
                            <option key={angle} value={angle}>
                              {EYEWEAR_ANGLE_LABELS[angle]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={img.alt || ''}
                          disabled={isSubmitting}
                          onChange={(e) =>
                            updateGalleryImage(idx, { alt: e.target.value })
                          }
                          placeholder="Alt text"
                          aria-label={`Gallery image ${idx + 1} alt text`}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() =>
                            setCoverImageId(isCover ? '' : img.id)
                          }
                          title={isCover ? 'Cover image selected' : 'Set as cover image'}
                          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            isCover
                              ? 'bg-[#054A50] text-white border-[#054A50]'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-[#054A50]'
                          }`}
                        >
                          <Star className="w-3 h-3" />
                          <span>{isCover ? 'Cover' : 'Set'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => removeGalleryImage(idx)}
                          aria-label={`Remove gallery image ${idx + 1}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {errors.gallery && (
              <p className="text-xs text-rose-600">{errors.gallery}</p>
            )}
          </div>

          {/* Description & Features */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Product Description <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={4}
                value={description}
                disabled={isSubmitting}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full p-3 rounded-lg border border-slate-300 text-sm text-slate-950 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15"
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
                disabled={isSubmitting}
                onChange={(e) => setFeaturesText(e.target.value)}
                placeholder={'Lightweight acetate frame\nPrescription ready\nIncludes hard case'}
                className="w-full p-3 rounded-lg border border-slate-300 text-sm text-slate-950 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15"
              />
            </div>
          </div>

          {/* Categories */}
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-2">
              Categories &amp; Storefront Collections <span className="text-rose-600">*</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {availableTags.map((tag) => {
                const selected = categoryTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => toggleTag(tag)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#054A50] text-white border-[#054A50]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
            {errors.categoryTags && (
              <p className="text-xs text-rose-600 mt-1">{errors.categoryTags}</p>
            )}
          </div>

          {/* Eyewear Specifications */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Frame Dimensions &amp; Specs
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Size Fit
                </label>
                <select
                  value={sizeLabel}
                  disabled={isSubmitting}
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
                <input
                  type="text"
                  value={material}
                  disabled={isSubmitting}
                  onChange={(e) => setMaterial(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Rim Type
                </label>
                <input
                  type="text"
                  value={rimType}
                  disabled={isSubmitting}
                  onChange={(e) => setRimType(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nose Pads
                </label>
                <input
                  type="text"
                  value={nosePads}
                  disabled={isSubmitting}
                  onChange={(e) => setNosePads(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Frame Width (mm)
                </label>
                <input
                  type="number"
                  value={frameWidthMm}
                  disabled={isSubmitting}
                  onChange={(e) => setFrameWidthMm(e.target.value)}
                  className={inputClass}
                />
                {errors.frameWidthMm && (
                  <p className="text-[11px] text-rose-600 mt-0.5">{errors.frameWidthMm}</p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Lens Width (mm)
                </label>
                <input
                  type="number"
                  value={lensWidthMm}
                  disabled={isSubmitting}
                  onChange={(e) => setLensWidthMm(e.target.value)}
                  className={inputClass}
                />
                {errors.lensWidthMm && (
                  <p className="text-[11px] text-rose-600 mt-0.5">{errors.lensWidthMm}</p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Bridge (mm)
                </label>
                <input
                  type="number"
                  value={bridgeWidthMm}
                  disabled={isSubmitting}
                  onChange={(e) => setBridgeWidthMm(e.target.value)}
                  className={inputClass}
                />
                {errors.bridgeWidthMm && (
                  <p className="text-[11px] text-rose-600 mt-0.5">{errors.bridgeWidthMm}</p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Temple (mm)
                </label>
                <input
                  type="number"
                  value={templeLengthMm}
                  disabled={isSubmitting}
                  onChange={(e) => setTempleLengthMm(e.target.value)}
                  className={inputClass}
                />
                {errors.templeLengthMm && (
                  <p className="text-[11px] text-rose-600 mt-0.5">{errors.templeLengthMm}</p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Lens Height (mm)
                </label>
                <input
                  type="number"
                  value={lensHeightMm}
                  disabled={isSubmitting}
                  onChange={(e) => setLensHeightMm(e.target.value)}
                  className={inputClass}
                />
                {errors.lensHeightMm && (
                  <p className="text-[11px] text-rose-600 mt-0.5">{errors.lensHeightMm}</p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Weight (grams)
                </label>
                <input
                  type="number"
                  value={weightGrams}
                  disabled={isSubmitting}
                  onChange={(e) => setWeightGrams(e.target.value)}
                  className={inputClass}
                />
                {errors.weightGrams && (
                  <p className="text-[11px] text-rose-600 mt-0.5">{errors.weightGrams}</p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  PD Range
                </label>
                <input
                  type="text"
                  value={pdRange}
                  disabled={isSubmitting}
                  onChange={(e) => setPdRange(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={springHinges}
                    disabled={isSubmitting}
                    onChange={(e) => setSpringHinges(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
                  />
                  <span>Spring Hinges</span>
                </label>
              </div>
            </div>
          </div>

          {/* Color Variants / Swatches */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Frame Color Variants ({swatches.length})
              </h3>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={addSwatch}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#054A50] hover:bg-[#E3F2F6] transition-colors cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Color</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {swatches.map((sw, index) => {
                const mediaExpanded = Boolean(expandedSwatchMedia[sw.id]);
                const safePrimaryHex = HEX_COLOR_PATTERN.test(sw.hex)
                  ? sw.hex
                  : '#18181B';
                const safeSecondaryHex =
                  sw.secondaryHex && HEX_COLOR_PATTERN.test(sw.secondaryHex)
                    ? sw.secondaryHex
                    : '#94A3B8';
                const swImages = sw.images ?? [];

                return (
                  <div
                    key={sw.id || index}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={sw.name}
                          disabled={isSubmitting}
                          onChange={(e) => updateSwatch(index, { name: e.target.value })}
                          placeholder="Color name"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-2 flex items-center gap-1.5">
                        <input
                          type="color"
                          value={safePrimaryHex}
                          disabled={isSubmitting}
                          onChange={(e) => updateSwatch(index, { hex: e.target.value })}
                          aria-label={`Primary hex for ${sw.name}`}
                          className="w-8 h-8 rounded border border-slate-300 cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={sw.hex}
                          disabled={isSubmitting}
                          onChange={(e) => updateSwatch(index, { hex: e.target.value })}
                          aria-label={`Primary hex text for ${sw.name}`}
                          className="w-full h-8 px-1.5 rounded border border-slate-300 bg-white text-[11px] font-mono text-slate-700"
                        />
                      </div>
                      <div className="sm:col-span-2 flex items-center gap-1.5">
                        <input
                          type="color"
                          value={safeSecondaryHex}
                          disabled={isSubmitting}
                          onChange={(e) =>
                            updateSwatch(index, { secondaryHex: e.target.value })
                          }
                          aria-label={`Secondary hex for ${sw.name}`}
                          className="w-8 h-8 rounded border border-slate-300 cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={sw.secondaryHex || ''}
                          disabled={isSubmitting}
                          placeholder="2nd hex"
                          onChange={(e) =>
                            updateSwatch(index, {
                              secondaryHex: e.target.value || undefined,
                            })
                          }
                          aria-label={`Secondary hex text for ${sw.name}`}
                          className="w-full h-8 px-1.5 rounded border border-slate-300 bg-white text-[11px] font-mono text-slate-700"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <select
                          value={sw.pattern || 'solid'}
                          disabled={isSubmitting}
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
                      <div className="sm:col-span-3 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSwatchMedia((prev) => ({
                              ...prev,
                              [sw.id]: !prev[sw.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:border-[#054A50] cursor-pointer"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>Media ({swImages.length})</span>
                          {mediaExpanded ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={swatches.length <= 1 || isSubmitting}
                          onClick={() => removeSwatch(index)}
                          aria-label="Remove color variant"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {mediaExpanded && (
                      <div className="pt-2.5 border-t border-slate-200 space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <input
                            type="text"
                            value={sw.coverImageUrl || ''}
                            disabled={isSubmitting}
                            onChange={(e) =>
                              updateSwatch(index, {
                                coverImageUrl: e.target.value || undefined,
                              })
                            }
                            placeholder="Optional swatch cover URL (fallback)"
                            className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                          />
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => addSwatchImage(index)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-[#054A50] hover:bg-[#E3F2F6] cursor-pointer shrink-0"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add Swatch Image</span>
                          </button>
                        </div>

                        {swImages.map((img, imgIdx) => {
                          const isSwCover = sw.coverImageId === img.id;
                          return (
                            <div
                              key={img.id}
                              className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                            >
                              <div className="sm:col-span-6">
                                <input
                                  type="text"
                                  value={img.url}
                                  disabled={isSubmitting}
                                  onChange={(e) =>
                                    updateSwatchImage(index, imgIdx, {
                                      url: e.target.value,
                                    })
                                  }
                                  placeholder="https://... swatch image URL"
                                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                                />
                              </div>
                              <div className="sm:col-span-3">
                                <select
                                  value={img.angle || 'front'}
                                  disabled={isSubmitting}
                                  onChange={(e) =>
                                    updateSwatchImage(index, imgIdx, {
                                      angle: e.target.value as EyewearImageAngle,
                                    })
                                  }
                                  className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                                >
                                  {IMAGE_ANGLES.map((angle) => (
                                    <option key={angle} value={angle}>
                                      {EYEWEAR_ANGLE_LABELS[angle]}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="sm:col-span-3 flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() =>
                                    updateSwatch(index, {
                                      coverImageId: isSwCover ? undefined : img.id,
                                    })
                                  }
                                  className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                                    isSwCover
                                      ? 'bg-[#054A50] text-white border-[#054A50]'
                                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#054A50]'
                                  }`}
                                >
                                  {isSwCover ? 'Cover' : 'Set Cover'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => removeSwatchImage(index, imgIdx)}
                                  aria-label={`Remove swatch image ${imgIdx + 1}`}
                                  className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {errors.swatches && (
              <p className="text-xs text-rose-600">{errors.swatches}</p>
            )}
          </div>

          {/* Modal Footer */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3 sticky bottom-0 bg-white">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-lg bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSubmitting
                ? 'Saving...'
                : isNew
                ? 'Create Product'
                : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
