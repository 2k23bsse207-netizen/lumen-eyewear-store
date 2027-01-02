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
import {
  extractMaterialsFromReferenceViews,
  resampleReferenceRegion,
  type DetectedComponentRegion,
  type MultiViewMaterialExtractionResult,
  type NormalizedBox,
} from '@/lib/eyewear3d/materialExtractor';
import type {
  ComponentMaterialsMap,
  ContourPoint,
  FrameComponentId,
  GlassesConfigInput,
} from '@/lib/eyewear3d/types';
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
  onApplyExtraction: (
    patch: GlassesConfigInput,
    result: MultiViewExtractionResult,
    materialResult?: MultiViewMaterialExtractionResult | null
  ) => void;
  onApplyRegionMaterial?: (
    component: FrameComponentId,
    region: DetectedComponentRegion
  ) => void;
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
  onApplyRegionMaterial,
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
  const boxSvgRef = useRef<SVGSVGElement | null>(null);
  const draggingIndexRef = useRef<number | null>(null);
  const boxDragRef = useRef<{
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    initial: NormalizedBox;
  } | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [resampling, setResampling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<MultiViewExtractionResult | null>(null);
  const [lastMaterialResult, setLastMaterialResult] =
    useState<MultiViewMaterialExtractionResult | null>(null);
  const [regions, setRegions] = useState<DetectedComponentRegion[]>([]);
  const [showRegionOverlays, setShowRegionOverlays] = useState(true);
  const [selectedRegionKey, setSelectedRegionKey] = useState<string | null>(null);
  const [editPoints, setEditPoints] = useState<ContourPoint[] | null>(null);
  const [pickerSlot, setPickerSlot] = useState<ReferenceSlot | null>(null);

  const loadedCount = SLOT_DEFS.filter((s) => Boolean(slots[s.id]?.url)).length;
  const regionKey = (r: DetectedComponentRegion) => `${r.view}:${r.component}`;
  const selectedRegion =
    regions.find((r) => regionKey(r) === selectedRegionKey) ?? null;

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
      const [result, matResult] = await Promise.all([
        extractFromReferenceViews(views, {
          referenceFrameWidthMm,
        }),
        extractMaterialsFromReferenceViews(views),
      ]);
      setLastResult(result);
      setLastMaterialResult(matResult);
      setRegions(matResult.regions);
      if (matResult.regions.length > 0) {
        setSelectedRegionKey(regionKey(matResult.regions[0]!));
      }
      if (result.front?.imageRightLensPoints?.length) {
        setEditPoints(result.front.imageRightLensPoints);
      }
      const mergedPatch: GlassesConfigInput = {
        ...result.patch,
        ...matResult.patch,
        ...(matResult.patch.componentMaterials
          ? {
              componentMaterials: {
                ...(result.patch.componentMaterials ?? {}),
                ...matResult.patch.componentMaterials,
              } as ComponentMaterialsMap,
            }
          : {}),
      };
      if (Object.keys(mergedPatch).length === 0) {
        setError(
          result.notes[0] ||
            'Could not extract frame geometry from these photos. Try cleaner studio images on a solid background.'
        );
      } else {
        onApplyExtraction(mergedPatch, result, matResult);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to analyze reference photos.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleBoxPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = boxDragRef.current;
    const svg = boxSvgRef.current;
    if (!drag || !svg || !selectedRegion) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = (event.clientX - drag.startX) / rect.width;
    const dy = (event.clientY - drag.startY) / rect.height;
    let nextBox: NormalizedBox;
    if (drag.mode === 'move') {
      const nx = Math.min(1 - drag.initial.width, Math.max(0, drag.initial.x + dx));
      const ny = Math.min(1 - drag.initial.height, Math.max(0, drag.initial.y + dy));
      nextBox = {
        ...drag.initial,
        x: Number(nx.toFixed(4)),
        y: Number(ny.toFixed(4)),
      };
    } else {
      const nw = Math.min(1 - drag.initial.x, Math.max(0.04, drag.initial.width + dx));
      const nh = Math.min(1 - drag.initial.y, Math.max(0.04, drag.initial.height + dy));
      nextBox = {
        ...drag.initial,
        width: Number(nw.toFixed(4)),
        height: Number(nh.toFixed(4)),
      };
    }
    const key = regionKey(selectedRegion);
    setRegions((prev) => prev.map((r) => (regionKey(r) === key ? { ...r, box: nextBox } : r)));
  };

  const handleResampleSelectedRegion = async () => {
    if (!selectedRegion || resampling || disabled) return;
    const slotUrl = slots[selectedRegion.view]?.url;
    if (!slotUrl) return;
    setResampling(true);
    setError(null);
    try {
      const updated = await resampleReferenceRegion(
        slotUrl,
        selectedRegion.view,
        selectedRegion.component,
        selectedRegion.box
      );
      if (!updated) {
        setError(
          `Not enough clean frame pixels inside ${selectedRegion.label}. Move or widen the box onto the frame.`
        );
        return;
      }
      const key = regionKey(selectedRegion);
      setRegions((prev) => prev.map((r) => (regionKey(r) === key ? updated : r)));
      onApplyRegionMaterial?.(updated.component, updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to re-sample this region.');
    } finally {
      setResampling(false);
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
                  <>
                    <img
                      src={entry.url}
                      alt={`${slot.label} eyewear reference`}
                      className="h-full w-full object-contain p-1.5"
                    />
                    {showRegionOverlays &&
                      regions.some((r) => r.view === slot.id) && (
                        <svg
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          className="absolute inset-0 h-full w-full p-1.5"
                        >
                          {regions
                            .filter((r) => r.view === slot.id)
                            .map((r) => {
                              const k = regionKey(r);
                              const active = selectedRegionKey === k;
                              return (
                                <rect
                                  key={k}
                                  x={r.box.x * 100}
                                  y={r.box.y * 100}
                                  width={r.box.width * 100}
                                  height={r.box.height * 100}
                                  fill={active ? `${r.primaryHex}33` : 'transparent'}
                                  stroke={active ? '#F7D426' : '#054A50'}
                                  strokeWidth={active ? 1.8 : 1.0}
                                  className="cursor-pointer"
                                  onClick={() => setSelectedRegionKey(k)}
                                />
                              );
                            })}
                        </svg>
                      )}
                  </>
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
          {regions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRegionOverlays((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                showRegionOverlays
                  ? 'border-[#054A50] bg-[#E3F2F6] text-[#054A50]'
                  : 'border-[#DCE3E3] bg-white text-slate-600 hover:border-[#054A50]'
              }`}
            >
              <Scan className="h-3.5 w-3.5" />
              <span>{showRegionOverlays ? 'Region boxes ON' : 'Show region boxes'}</span>
            </button>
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

      {/* Interactive Component Sampling Box Editor */}
      {selectedRegion && slots[selectedRegion.view]?.url && (
        <div className="space-y-2.5 rounded-xl border border-[#DCE8EA] bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-[#0B1F22]">
                Material Region Editor · {selectedRegion.label} ({selectedRegion.view.toUpperCase()})
              </p>
              <p className="text-[10px] text-slate-500">
                Drag box to reposition, drag corner handle to resize, then re-sample real pixels.
              </p>
            </div>
            <AdminButton
              variant="secondary"
              size="sm"
              disabled={disabled || resampling}
              onClick={() => void handleResampleSelectedRegion()}
            >
              {resampling && <Loader2 className="h-3 w-3 animate-spin" />}
              Re-sample region
            </AdminButton>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-slate-600">
            <span
              className="h-4 w-4 rounded border border-black/15"
              style={{ backgroundColor: selectedRegion.primaryHex }}
            />
            <span className="font-mono font-semibold uppercase text-[#0B1F22]">
              {selectedRegion.primaryHex}
            </span>
            <span className="capitalize">
              · {selectedRegion.pattern} · {Math.round(selectedRegion.confidence * 100)}% confidence
              ({selectedRegion.sampleCount} px)
            </span>
            {selectedRegion.finishHint && (
              <span className="capitalize text-[#054A50]">
                · hint: {selectedRegion.finishHint}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {regions.map((r) => {
              const k = regionKey(r);
              const active = k === selectedRegionKey;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSelectedRegionKey(k)}
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold ${
                    active
                      ? 'border-[#054A50] bg-[#054A50] text-white'
                      : 'border-[#DCE3E3] bg-[#FBFDFD] text-slate-600 hover:border-[#054A50]/50'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-black/15"
                    style={{ backgroundColor: r.primaryHex }}
                  />
                  {r.label}
                </button>
              );
            })}
          </div>
          <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-lg border border-[#E5ECEE] bg-[#F4F8F9]">
            <img
              src={slots[selectedRegion.view]!.url}
              alt={`${selectedRegion.view} sampling canvas`}
              className="block w-full select-none object-contain"
              draggable={false}
            />
            <svg
              ref={boxSvgRef}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full touch-none"
              onPointerMove={handleBoxPointerMove}
              onPointerUp={() => {
                boxDragRef.current = null;
              }}
              onPointerLeave={() => {
                boxDragRef.current = null;
              }}
            >
              <rect
                x={selectedRegion.box.x * 100}
                y={selectedRegion.box.y * 100}
                width={selectedRegion.box.width * 100}
                height={selectedRegion.box.height * 100}
                fill={`${selectedRegion.primaryHex}28`}
                stroke="#054A50"
                strokeWidth={0.8}
                className="cursor-move"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.currentTarget.ownerSVGElement as SVGSVGElement | null)?.setPointerCapture?.(
                    e.pointerId
                  );
                  boxDragRef.current = {
                    mode: 'move',
                    startX: e.clientX,
                    startY: e.clientY,
                    initial: selectedRegion.box,
                  };
                }}
              />
              <rect
                x={(selectedRegion.box.x + selectedRegion.box.width) * 100 - 2.2}
                y={(selectedRegion.box.y + selectedRegion.box.height) * 100 - 2.2}
                width={4.4}
                height={4.4}
                fill="#F7D426"
                stroke="#054A50"
                strokeWidth={0.6}
                className="cursor-nwse-resize"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.currentTarget.ownerSVGElement as SVGSVGElement | null)?.setPointerCapture?.(
                    e.pointerId
                  );
                  boxDragRef.current = {
                    mode: 'resize',
                    startX: e.clientX,
                    startY: e.clientY,
                    initial: selectedRegion.box,
                  };
                }}
              />
            </svg>
          </div>
        </div>
      )}

      {/* Analysis summary */}
      {(lastResult || lastMaterialResult) && (
        <div className="rounded-xl border border-[#DCE8EA] bg-white px-3.5 py-2.5 text-[11px] text-slate-600">
          <div className="mb-1 flex flex-wrap items-center gap-2 font-semibold text-[#054A50]">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            <span>
              Geometry {confidencePercent}% (
              {confidencePercent >= 75
                ? 'High'
                : confidencePercent >= 50
                  ? 'Fair'
                  : 'Refine manually'}
              )
              {lastMaterialResult
                ? ` · Material ${lastMaterialResult.framePattern} (${Math.round(
                    lastMaterialResult.overallConfidence * 100
                  )}%)`
                : ''}
            </span>
          </div>
          {lastMaterialResult && lastMaterialResult.palette.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {lastMaterialResult.palette.map((c, idx) => (
                <span key={idx} className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-600">
                  <span
                    className="h-3 w-3 rounded border border-black/15"
                    style={{ backgroundColor: c.hex }}
                  />
                  {c.hex} ({Math.round(c.weight * 100)}%)
                </span>
              ))}
            </div>
          )}
          <ul className="ml-5 list-disc space-y-0.5 text-[11px] text-slate-500">
            {[
              ...(lastResult?.notes ?? []),
              ...(lastMaterialResult?.notes ?? []),
            ].map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
