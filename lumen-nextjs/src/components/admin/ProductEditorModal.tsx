'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  EyewearProduct,
  FrameShape,
  FrameSwatch,
  LensTintType,
} from '@/types/eyewear';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import { sanitizeImageUrl } from '@/lib/urlSafety';

interface ProductEditorModalProps {
  open: boolean;
  editingProduct: EyewearProduct | null;
  onClose: () => void;
  onSave: (product: EyewearProduct, isNew: boolean) => void;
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
];

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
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
  const [description, setDescription] = useState('');
  const [categoryTags, setCategoryTags] = useState<string[]>(['eyeglasses']);
  const [sizeLabel, setSizeLabel] = useState<'Narrow' | 'Medium' | 'Wide'>('Medium');
  const [material, setMaterial] = useState('Acetate');
  const [rimType, setRimType] = useState('Full Rim');
  const [frameWidthMm, setFrameWidthMm] = useState('138');
  const [lensWidthMm, setLensWidthMm] = useState('50');
  const [bridgeWidthMm, setBridgeWidthMm] = useState('19');
  const [templeLengthMm, setTempleLengthMm] = useState('145');
  const [swatches, setSwatches] = useState<FrameSwatch[]>([
    { id: 'c1', name: 'Classic Tortoise', hex: '#6F411E', secondaryHex: '#B87C44', pattern: 'tortoise' },
  ]);
  const [errors, setErrors] = useState<Record<string, string>>({});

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
      setDescription(editingProduct.description || '');
      setCategoryTags(editingProduct.categoryTags || ['eyeglasses']);
      setSizeLabel(editingProduct.specifications.sizeLabel);
      setMaterial(editingProduct.specifications.material);
      setRimType(editingProduct.specifications.rimType);
      setFrameWidthMm(String(editingProduct.specifications.frameWidthMm));
      setLensWidthMm(String(editingProduct.specifications.lensWidthMm));
      setBridgeWidthMm(String(editingProduct.specifications.bridgeWidthMm));
      setTempleLengthMm(String(editingProduct.specifications.templeLengthMm));
      setSwatches(
        editingProduct.swatches.length > 0
          ? editingProduct.swatches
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
      setDescription(
        'Lightweight optical frame engineered with balanced bridge geometry and custom prescription readiness.'
      );
      setCategoryTags(['eyeglasses', 'new-arrivals']);
      setSizeLabel('Medium');
      setMaterial('Acetate');
      setRimType('Full Rim');
      setFrameWidthMm('138');
      setLensWidthMm('50');
      setBridgeWidthMm('19');
      setTempleLengthMm('145');
      setSwatches([
        { id: 'c1', name: 'Classic Tortoise', hex: '#6F411E', secondaryHex: '#B87C44', pattern: 'tortoise' },
        { id: 'c2', name: 'Jet Black', hex: '#18181B', pattern: 'solid' },
      ]);
    }
    setErrors({});
  }, [open, editingProduct]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const toggleTag = (tag: string) => {
    setCategoryTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addSwatch = () => {
    setSwatches((prev) => [
      ...prev,
      {
        id: `sw-${Date.now()}-${prev.length + 1}`,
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    const parsedPrice = Number(price);
    const parsedOrig = originalPrice.trim() ? Number(originalPrice) : undefined;
    const parsedStock = Number(stock);

    if (!name.trim()) nextErrors.name = 'Product name is required.';
    if (!slug.trim()) nextErrors.slug = 'Slug is required.';
    if (!sku.trim()) nextErrors.sku = 'SKU is required.';
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      nextErrors.price = 'Enter a valid price greater than $0.';
    }
    if (parsedOrig !== undefined && (!Number.isFinite(parsedOrig) || parsedOrig <= parsedPrice)) {
      nextErrors.originalPrice = 'Original price must exceed active price.';
    }
    if (!Number.isFinite(parsedStock) || parsedStock < 0) {
      nextErrors.stock = 'Stock cannot be negative.';
    }
    if (categoryTags.length === 0) {
      nextErrors.categoryTags = 'Select at least one category tag.';
    }
    const sanitizedImage = imageUrl.trim() ? sanitizeImageUrl(imageUrl) : undefined;
    if (imageUrl.trim() && !sanitizedImage) {
      nextErrors.imageUrl = 'Enter a valid http(s) URL or root-relative / path.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const baseTags = new Set(categoryTags);
    baseTags.add(shape);
    if (parsedOrig && parsedOrig > parsedPrice) {
      baseTags.add('on-sale');
    }

    const builtProduct: EyewearProduct = {
      id: editingProduct?.id || `prod-${Date.now()}`,
      slug: toSlug(slug),
      sku: sku.trim(),
      name: name.trim(),
      brandLine: brandLine.trim() || 'Lumen Studio',
      price: Number(parsedPrice.toFixed(2)),
      originalPrice: parsedOrig ? Number(parsedOrig.toFixed(2)) : undefined,
      rating: editingProduct?.rating ?? 4.8,
      reviewCount: editingProduct?.reviewCount ?? '120',
      badge: badge.trim() || undefined,
      deliveryNote: deliveryNote.trim() || 'Ships in 48 hours',
      shape,
      lensType,
      categoryTags: Array.from(baseTags),
      swatches: swatches.map((sw, idx) => ({
        ...sw,
        id: sw.id || `c-${idx + 1}`,
        name: sw.name.trim() || `Color ${idx + 1}`,
      })),
      description:
        description.trim() ||
        'Crafted optical eyewear ready for custom prescription and blue light lenses.',
      features: editingProduct?.features || [
        `${material.trim() || 'Acetate'} frame construction`,
        'Prescription ready for single-vision and progressive lenses',
        'Includes protective hard case and microfiber cleaning cloth',
      ],
      specifications: {
        frameWidthMm: Number(frameWidthMm) || 138,
        lensWidthMm: Number(lensWidthMm) || 50,
        bridgeWidthMm: Number(bridgeWidthMm) || 19,
        templeLengthMm: Number(templeLengthMm) || 145,
        lensHeightMm: editingProduct?.specifications.lensHeightMm ?? 41,
        weightGrams: editingProduct?.specifications.weightGrams ?? 18,
        sizeLabel,
        material: material.trim() || 'Acetate',
        rimType: rimType.trim() || 'Full Rim',
        nosePads: editingProduct?.specifications.nosePads || 'Integrated Saddle Bridge',
        springHinges: editingProduct?.specifications.springHinges ?? true,
        pdRange: editingProduct?.specifications.pdRange || '57–75 mm',
      },
      stock: Math.floor(parsedStock),
      status,
      imageUrl: sanitizedImage,
    };

    onSave(builtProduct, isNew);
  };

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-950 bg-white focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-950/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-editor-title"
        className="relative z-10 w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden"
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
              Changes sync immediately to the Lumen storefront and collections.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Live Frame Preview Strip */}
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFB] p-4 flex items-center gap-5">
            <div className="w-28 h-16 rounded-lg bg-white border border-slate-200 p-2 flex items-center justify-center shrink-0 overflow-hidden">
              {sanitizeImageUrl(imageUrl) ? (
                <img
                  src={sanitizeImageUrl(imageUrl)}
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
                SKU <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={sku}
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
                min="0"
                value={price}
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
                min="0"
                value={stock}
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
                onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                className={inputClass}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {/* Shape, Lens Tint, Badge, Image URL */}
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

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Custom Image URL <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Uses built-in eyewear studio graphic if blank"
                className={inputClass}
              />
              {errors.imageUrl && (
                <p className="text-xs text-rose-600 mt-1">{errors.imageUrl}</p>
              )}
            </div>
          </div>

          {/* Description & Delivery Note */}
          <div className="grid grid-cols-1 gap-4">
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
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Product Description
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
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
              {CATEGORY_TAG_OPTIONS.map((tag) => {
                const selected = categoryTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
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

          {/* Specifications */}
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
                  onChange={(e) => setRimType(e.target.value)}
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
                  onChange={(e) => setFrameWidthMm(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Lens Width (mm)
                </label>
                <input
                  type="number"
                  value={lensWidthMm}
                  onChange={(e) => setLensWidthMm(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Bridge (mm)
                </label>
                <input
                  type="number"
                  value={bridgeWidthMm}
                  onChange={(e) => setBridgeWidthMm(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Temple (mm)
                </label>
                <input
                  type="number"
                  value={templeLengthMm}
                  onChange={(e) => setTempleLengthMm(e.target.value)}
                  className={inputClass}
                />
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
                onClick={addSwatch}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#054A50] hover:bg-[#E3F2F6] transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Color</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {swatches.map((sw, index) => (
                <div
                  key={sw.id || index}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-3 rounded-xl border border-slate-200 bg-slate-50/70"
                >
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      value={sw.name}
                      onChange={(e) => updateSwatch(index, { name: e.target.value })}
                      placeholder="Color name"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-3 flex items-center gap-2">
                    <input
                      type="color"
                      value={sw.hex}
                      onChange={(e) => updateSwatch(index, { hex: e.target.value })}
                      aria-label={`Primary hex for ${sw.name}`}
                      className="w-8 h-8 rounded border border-slate-300 cursor-pointer shrink-0"
                    />
                    <span className="text-[11px] font-mono text-slate-600">{sw.hex}</span>
                  </div>
                  <div className="sm:col-span-4">
                    <select
                      value={sw.pattern || 'solid'}
                      onChange={(e) =>
                        updateSwatch(index, {
                          pattern: e.target.value as FrameSwatch['pattern'],
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                    >
                      <option value="solid">Solid</option>
                      <option value="tortoise">Tortoise</option>
                      <option value="crystal">Crystal</option>
                      <option value="two-tone">Two-Tone</option>
                    </select>
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={swatches.length <= 1}
                      onClick={() => removeSwatch(index)}
                      aria-label="Remove color variant"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Modal Footer */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3 sticky bottom-0 bg-white">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer"
            >
              {isNew ? 'Create Product' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
