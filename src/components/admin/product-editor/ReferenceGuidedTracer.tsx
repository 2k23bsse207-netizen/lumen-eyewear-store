'use client';

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  RotateCcw,
  Scan,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { EyewearImageAngle, ProductImageAsset } from '@/types/eyewear';
import {
  extractFromReferenceViews,
  imageLensPointsToUnitContour,
  type MultiViewExtractionResult,
  type ReferenceSlot,
  type ReferenceSlotImages,
} from '@/lib/eyewear3d/referenceExtractor';
import type { ContourPoint, GlassesConfigInput } from '@/lib/eyewear3d/types';
import { AdminButton } from '@/components/admin/ui/AdminUI';

export interface ReferenceSlotEntry {
  url: string;
  label: string;
  source: 'local' | 'gallery';
  file?: File;
}

export type ReferenceSlotMap = Partial<Record<ReferenceSlot, ReferenceSlotEntry>>;

const SLOT_DEFS: ReadonlyArray<{ id: ReferenceSlot; label: string; hint: string }> = [
  { id: 'front', label: 'Front', hint: 'Traces lens contour, bridge, rims & colour' },
  { id: 'left', label: 'Left', hint: 'Measures ear-hook drop & temple colour' },
  { id: 'right', label: 'Right', hint: 'Confirms profile curve & ear-tip sleeve' },
  { id: 'top', label: 'Top', hint: 'Measures temple bow & rear inward curve' },
];

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

function angleToSlot(angle?: EyewearImageAngle): ReferenceSlot | null {
  if (angle === 'front') return 'front';
  if (angle === 'side') return 'left';
  return null;
}

interface ReferenceGuidedTracerProps {
  slots: ReferenceSlotMap;
  onSlotsChange: (next: ReferenceSlotMap) => void;
  galleryAssets: ProductImageAsset[];
  referenceFrameWidthMm: number;
  hasCustomContour: boolean;
  onApplyExtraction: (patch: GlassesConfigInput, result: MultiViewExtractionResult) => void;
  onContourChange: (contour: ContourPoint[]) => void;
  onClearContour: () => void;
  overlayEnabled: boolean;
  onOverlayEnabledChange: (enabled: boolean) => void;
  overlayOpacity: number;
  onOverlayOpacityChange: (opacity: number) => void;
  disabled?: boolean;
}

export default function ReferenceGuidedTracer({
  slots,
  onSlotsChange,
  galleryAssets,
  referenceFrameWidthMm,
  hasCustomContour,
  onApplyExtraction,
  onContourChange,
  onClearContour,
  overlayEnabled,
  onOverlayEnabledChange,
  overlayOpacity,
  onOverlayOpacityChange,
  disabled = false,
}: ReferenceGuidedTracerProps) {
  const fileInputs = useRef<Partial<Record<ReferenceSlot, HTMLInputElement | null>>>({});
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingIndexRef = useRef<number | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<MultiViewExtractionResult | null>(null);
  const [editPoints, setEditPoints] = useState<ContourPoint[] | null>(null);
  const [pickerSlot, setPickerSlot] = useState<ReferenceSlot | null>(null);

  const loadedCount = SLOT_DEFS.filter((s) => Boolean(slots[s.id]?.url)).length;

  const setSlotFile = (slot: ReferenceSlot, file: File | undefined) => {
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError('Use JPEG, PNG, WebP, or AVIF images for modelling references.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Reference photo must be 8 MB or smaller.');
      return;
    }
    const prev = slots[slot];
    if (prev?.source === 'local' && prev.url.startsWith('blob:')) {
      URL.revokeObjectURL(prev.url);
    }
    const url = URL.createObjectURL(file);
    setError(null);
    onSlotsChange({
      ...slots,
      [slot]: { url, label: file.name, source: 'local', file },
    });
    if (slot === 'front') {
      setEditPoints(null);
    }
  };

  const setSlotFromGallery = (slot: ReferenceSlot, asset: ProductImageAsset) => {
    const prev = slots[slot];
    if (prev?.source === 'local' && prev.url.startsWith('blob:')) {
      URL.revokeObjectURL(prev.url);
    }
    setError(null);
    setPickerSlot(null);
    onSlotsChange({
      ...slots,
      [slot]: {
        url: asset.url,
        label: asset.alt || `${slot} gallery photo`,
        source: 'gallery',
      },
    });
    if (slot === 'front') {
      setEditPoints(null);
    }
  };

  const clearSlot = (slot: ReferenceSlot) => {
    const prev = slots[slot];
    if (prev?.source === 'local' && prev.url.startsWith('blob:')) {
      URL.revokeObjectURL(prev.url);
    }
    const next = { ...slots };
    delete next[slot];
    onSlotsChange(next);
    if (slot === 'front') {
      setEditPoints(null);
    }
  };

  const autoFillFromGallery = () => {
    const next: ReferenceSlotMap = { ...slots };
    let filled = 0;
    for (const asset of galleryAssets) {
      const target = angleToSlot(asset.angle);
      if (target && !next[target]) {
        next[target] = {
          url: asset.url,
          label: asset.alt || `${target} gallery photo`,
          source: 'gallery',
        };
        filled += 1;
      }
    }
    if (!next.front && galleryAssets[0]) {
      next.front = {
        url: galleryAssets[0].url,
        label: galleryAssets[0].alt || 'Front gallery photo',
        source: 'gallery',
      };
      filled += 1;
    }
    if (filled > 0) {
      onSlotsChange(next);
      setError(null);
    } else {
      setError('No unmapped gallery photos found. Upload images or pick manually per slot.');
    }
  };

  const handleAnalyze = async () => {
    if (loadedCount === 0 || analyzing || disabled) return;
    setAnalyzing(true);
    setError(null);
    try {
      const views: ReferenceSlotImages = {
        front: slots.front?.url ?? null,
        left: slots.left?.url ?? null,
        right: slots.right?.url ?? null,
        top: slots.top?.url ?? null,
      };
      const result = await extractFromReferenceViews(views, {
        referenceFrameWidthMm,
      });
      setLastResult(result);
      if (result.front?.imageRightLensPoints?.length) {
        setEditPoints(result.front.imageRightLensPoints);
      }
      if (Object.keys(result.patch).length === 0) {
        setError(
          result.notes[0] ||
            'Could not extract frame geometry from these photos. Try cleaner studio images on a solid background.'
        );
      } else {
        onApplyExtraction(result.patch, result);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to analyze reference photos.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const updatePointFromEvent = (event: ReactPointerEvent<SVGSVGElement>) => {
    const idx = draggingIndexRef.current;
    const svg = svgRef.current;
    if (idx === null || !svg || !editPoints) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.min(0.99, Math.max(0.01, (event.clientX - rect.left) / rect.width));
    const ny = Math.min(0.99, Math.max(0.01, (event.clientY - rect.top) / rect.height));
    const next = editPoints.map((pt, i) =>
      i === idx ? { x: Number(nx.toFixed(4)), y: Number(ny.toFixed(4)) } : pt
    );
    setEditPoints(next);
    const contour = imageLensPointsToUnitContour(next);
    if (contour.length >= 8) {
      onContourChange(contour);
    }
  };

  const confidencePercent = lastResult ? Math.round(lastResult.overallConfidence * 100) : 0;

  return (
    <div className="space-y-4 rounded-2xl border border-[#D4E4E7] bg-[#F7FCFD] p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0B1F22]">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#054A50] text-white">
              <Scan className="h-3.5 w-3.5" />
            </span>
            Reference-Guided Modelling (Front / Left / Right / Top)
          </h3>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">
            Load product views below to trace a unique lens contour, bridge height/style, rim
            thickness, temple drop, bow curve, and colours directly in the browser (no paid AI
            APIs). Drag contour points on the Front photo to fine-tune the exact silhouette.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {galleryAssets.length > 0 && (
            <AdminButton
              variant="secondary"
              size="sm"
              disabled={disabled || analyzing}
              onClick={autoFillFromGallery}
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Fill from gallery
            </AdminButton>
          )}
          <AdminButton
            variant="primary"
            size="sm"
            disabled={disabled || analyzing || loadedCount === 0}
            onClick={() => void handleAnalyze()}
          >
            {analyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>
              {analyzing ? 'Analyzing views…' : 'Analyze & generate geometry'}
            </span>
          </AdminButton>
        </div>
      </div>

      {/* 4 Reference View Slots */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SLOT_DEFS.map((slot) => {
          const entry = slots[slot.id];
          return (
            <div
              key={slot.id}
              className="flex flex-col overflow-hidden rounded-xl border border-[#DCE8EA] bg-white"
            >
              <div className="flex items-center justify-between border-b border-[#EEF3F4] px-2.5 py-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-[#054A50]">
                  {slot.label}
                </span>
                {entry && (
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Clear ${slot.label} reference`}
                    onClick={() => clearSlot(slot.id)}
                    className="rounded p-0.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className="relative flex h-24 items-center justify-center bg-[#F4F8F9]">
                {entry ? (
                  <img
                    src={entry.url}
                    alt={`${slot.label} eyewear reference`}
                    className="h-full w-full object-contain p-1.5"
                  />
                ) : (
                  <p className="px-2 text-center text-[10px] leading-snug text-slate-400">
                    {slot.hint}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1 border-t border-[#EEF3F4] p-1.5">
                <input
                  ref={(el) => {
                    fileInputs.current[slot.id] = el;
                  }}
                  type="file"
                  accept={ACCEPTED_TYPES.join(',')}
                  className="sr-only"
                  onChange={(e) => {
                    setSlotFile(slot.id, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => fileInputs.current[slot.id]?.click()}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#DCE3E3] bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:border-[#054A50] hover:text-[#054A50] disabled:opacity-50"
                >
                  <Upload className="h-3 w-3" />
                  Upload
                </button>
                {galleryAssets.length > 0 && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      setPickerSlot((prev) => (prev === slot.id ? null : slot.id))
                    }
                    className="inline-flex items-center justify-center rounded-lg border border-[#DCE3E3] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#054A50] hover:bg-[#EDF5F6] disabled:opacity-50"
                    title="Pick from product gallery"
                  >
                    Gallery
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline gallery picker for selected slot */}
      {pickerSlot && galleryAssets.length > 0 && (
        <div className="rounded-xl border border-[#CFE1E4] bg-white p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#054A50]">
              Choose gallery image for {pickerSlot.toUpperCase()} reference:
            </span>
            <button
              type="button"
              onClick={() => setPickerSlot(null)}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
            >
              Cancel
            </button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {galleryAssets.map((asset) => (
              <button
                key={asset.id}
                type="button"
                onClick={() => setSlotFromGallery(pickerSlot, asset)}
                className="h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-[#DCE3E3] bg-[#F4F8F9] hover:border-[#054A50] hover:ring-2 hover:ring-[#054A50]/20"
              >
                <img
                  src={asset.url}
                  alt={asset.alt || 'Gallery image'}
                  className="h-full w-full object-contain p-1"
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Ghost overlay comparison controls */}
      {loadedCount > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E2ECEE] bg-white px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => onOverlayEnabledChange(!overlayEnabled)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
              overlayEnabled
                ? 'border-[#054A50] bg-[#054A50] text-white'
                : 'border-[#DCE3E3] bg-white text-slate-700 hover:border-[#054A50]'
            }`}
          >
            {overlayEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>{overlayEnabled ? 'Overlay ON in 3D preview' : 'Compare overlay in 3D preview'}</span>
          </button>
          {overlayEnabled && (
            <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
              <span>Opacity</span>
              <input
                type="range"
                min={0.1}
                max={0.85}
                step={0.05}
                value={overlayOpacity}
                onChange={(e) => onOverlayOpacityChange(Number(e.target.value))}
                className="h-1.5 w-24 accent-[#054A50]"
              />
              <span className="w-8 tabular-nums text-[#054A50]">
                {Math.round(overlayOpacity * 100)}%
              </span>
            </label>
          )}
          {hasCustomContour && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setEditPoints(null);
                onClearContour();
              }}
              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              Reset contour to preset
            </button>
          )}
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-800">
          {error}
        </p>
      )}

      {/* Interactive Front Lens Contour Refiner */}
      {slots.front?.url && editPoints && editPoints.length >= 8 && (
        <div className="space-y-2 rounded-xl border border-[#DCE8EA] bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-[#0B1F22]">
              Interactive Right-Lens Contour Editor (drag any dot to sculpt the 3D opening)
            </p>
            <span className="text-[10.5px] font-medium text-[#054A50]">
              {editPoints.length} control points · mirrored to left lens
            </span>
          </div>
          <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-lg border border-[#E5ECEE] bg-[#F4F8F9]">
            <img
              src={slots.front.url}
              alt="Front contour editing canvas"
              className="block w-full select-none object-contain"
              draggable={false}
            />
            <svg
              ref={svgRef}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full touch-none"
              onPointerMove={updatePointFromEvent}
              onPointerUp={() => {
                draggingIndexRef.current = null;
              }}
              onPointerLeave={() => {
                draggingIndexRef.current = null;
              }}
            >
              <polygon
                points={editPoints.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                fill="rgba(5, 74, 80, 0.14)"
                stroke="#054A50"
                strokeWidth={0.7}
              />
              {editPoints.map((pt, idx) => (
                <circle
                  key={idx}
                  cx={pt.x * 100}
                  cy={pt.y * 100}
                  r={1.6}
                  fill="#F7D426"
                  stroke="#054A50"
                  strokeWidth={0.6}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (e.currentTarget.ownerSVGElement as SVGSVGElement | null)?.setPointerCapture?.(
                      e.pointerId
                    );
                    draggingIndexRef.current = idx;
                  }}
                />
              ))}
            </svg>
          </div>
        </div>
      )}

      {/* Analysis summary */}
      {lastResult && lastResult.notes.length > 0 && (
        <div className="rounded-xl border border-[#DCE8EA] bg-white px-3.5 py-2.5 text-[11px] text-slate-600">
          <div className="mb-1 flex items-center gap-2 font-semibold text-[#054A50]">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            <span>
              Reference analysis complete · {confidencePercent}% confidence (
              {confidencePercent >= 75
                ? 'High'
                : confidencePercent >= 50
                  ? 'Fair'
                  : 'Refine manually'}
              )
            </span>
          </div>
          <ul className="ml-5 list-disc space-y-0.5 text-[11px] text-slate-500">
            {lastResult.notes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
