'use client';

import { useId, useRef, useState, type DragEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ImageOff,
  ImagePlus,
  Loader2,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  EyewearImageAngle,
  FrameShape,
  FrameSwatch,
  LensTintType,
  ProductImageAsset,
} from '@/types/eyewear';
import { EYEWEAR_ANGLE_LABELS } from '@/lib/productMedia';

// Mirrors ADMIN_MAX_GALLERY_IMAGES in src/lib/api/adminProductSchema.ts
// (not imported here to keep mongoose/zod schema code out of the client bundle).
const MAX_GALLERY_IMAGES = 24;

const IMAGE_ANGLES: EyewearImageAngle[] = [
  'front',
  'angled',
  'side',
  'model',
  'case',
  'detail',
];

/** A file picked in the editor, waiting for (or running through) its automatic upload. */
export interface QueuedImage {
  key: string;
  /** 'product' for the main gallery, otherwise the swatch id. */
  scope: 'product' | string;
  file: File;
  previewUrl: string;
  angle: EyewearImageAngle;
  alt?: string;
  state: 'queued' | 'uploading' | 'error';
  /** Real upload progress 0-100 while `state === 'uploading'`. */
  progress: number;
  error?: string;
}

export interface MediaMetaDraft {
  alt: string;
  angle: EyewearImageAngle;
}

interface ProductGalleryPanelProps {
  hasProduct: boolean;
  scope: 'product' | string;
  scopeLabel: string;
  shape?: FrameShape;
  lensType?: LensTintType;
  previewSwatch?: FrameSwatch | null;
  assets: ProductImageAsset[];
  coverImageId?: string;
  queued: QueuedImage[];
  metaDrafts: Record<string, MediaMetaDraft>;
  busy?: boolean;
  error?: string | null;
  /** Compact density for galleries embedded inside expanded variant cards. */
  compact?: boolean;
  onPickFiles: (
    files: File[],
    meta: { angle: EyewearImageAngle; alt?: string }
  ) => void;
  onRemoveQueued: (key: string) => void;
  onReorder: (assetIds: string[]) => void;
  onSetCover: (assetId: string) => void;
  onDeleteAsset: (assetId: string) => void;
  onMetaDraftChange: (assetId: string, draft: MediaMetaDraft) => void;
  onSaveMeta: (assetId: string) => void;
}

/**
 * Clean, independent drag-and-drop image gallery for either the main product
 * or a single colour variant. Files can be selected immediately—even on a brand-new
 * product—with instant previews, clear upload states, reordering, cover selection,
 * inline metadata editing, and deletion.
 */
export function ProductGalleryPanel({
  scopeLabel,
  assets,
  coverImageId,
  queued,
  metaDrafts,
  busy = false,
  error,
  compact = false,
  onPickFiles,
  onRemoveQueued,
  onReorder,
  onSetCover,
  onDeleteAsset,
  onMetaDraftChange,
  onSaveMeta,
}: ProductGalleryPanelProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadAngle, setUploadAngle] = useState<EyewearImageAngle>('front');
  const [uploadAlt, setUploadAlt] = useState('');
  const [showUploadOptions, setShowUploadOptions] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, true>>({});

  const markImageFailed = (url: string) => {
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const clearImageFailed = (url: string) => {
    setFailedUrls((prev) => {
      if (!prev[url]) return prev;
      const next = { ...prev };
      delete next[url];
      return next;
    });
  };

  const canAddMore = assets.length + queued.length < MAX_GALLERY_IMAGES;
  const uploadDisabled = busy || !canAddMore;

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || uploadDisabled) return;
    const list = Array.from(files);
    onPickFiles(list, {
      angle: uploadAngle,
      ...(uploadAlt.trim() ? { alt: uploadAlt.trim() } : {}),
    });
    setUploadAlt('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!uploadDisabled && !isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (uploadDisabled) return;
    handleFiles(event.dataTransfer.files);
  };

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Minimal drag-and-drop upload surface */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed transition-colors ${
          isDragging
            ? 'border-[#054A50] bg-[#E3F2F6]/45'
            : 'border-slate-300 bg-[#F8FAFB]/80 hover:border-[#054A50]/50'
        } ${compact ? 'px-4 py-4' : 'px-5 py-6'}`}
      >
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          multiple
          disabled={uploadDisabled}
          onChange={(e) => handleFiles(e.target.files)}
          className="hidden"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                isDragging
                  ? 'bg-[#054A50] text-white'
                  : 'bg-white text-[#054A50] border border-slate-200/80 shadow-xs'
              } ${compact ? 'w-10 h-10' : 'w-11 h-11'}`}
            >
              <ImagePlus className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">
                {isDragging ? 'Drop images to add' : 'Drag & drop images here'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                JPEG, PNG, WebP or AVIF · max 8 MB · {assets.length}/{MAX_GALLERY_IMAGES}
                {queued.length > 0 ? ` · ${queued.length} ready` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowUploadOptions((prev) => !prev)}
              aria-expanded={showUploadOptions}
              className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-[#054A50] hover:bg-white/80 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span>Options</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  showUploadOptions ? 'rotate-180' : ''
                }`}
              />
            </button>
            <label
              htmlFor={inputId}
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                uploadDisabled ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Add Images</span>
            </label>
          </div>
        </div>

        {/* Collapsible default upload metadata */}
        {showUploadOptions && (
          <div className="mt-4 pt-4 border-t border-slate-200/70 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Default angle
              </label>
              <select
                value={uploadAngle}
                disabled={busy}
                onChange={(e) => setUploadAngle(e.target.value as EyewearImageAngle)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15"
              >
                {IMAGE_ANGLES.map((angle) => (
                  <option key={angle} value={angle}>
                    {EYEWEAR_ANGLE_LABELS[angle]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Default alt text
              </label>
              <input
                type="text"
                value={uploadAlt}
                disabled={busy}
                onChange={(e) => setUploadAlt(e.target.value)}
                placeholder="Optional image description"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15"
              />
            </div>
          </div>
        )}
      </div>

      {/* Selected / uploading files */}
      {queued.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {queued.map((item) => (
            <div
              key={item.key}
              className={`relative rounded-xl border bg-white overflow-hidden ${
                item.state === 'error'
                  ? 'border-rose-300'
                  : item.state === 'uploading'
                    ? 'border-[#054A50]'
                    : 'border-slate-200'
              }`}
            >
              <div className="relative h-28 bg-[#F8FAFB] flex items-center justify-center p-2">
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="w-full h-full object-contain"
                />
                <button
                  type="button"
                  disabled={item.state === 'uploading' || busy}
                  onClick={() => onRemoveQueued(item.key)}
                  aria-label={`Remove ${item.file.name}`}
                  className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-white/95 border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
                {item.state === 'queued' && (
                  <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-white/95 border border-slate-200 text-[10px] font-semibold text-slate-700">
                    Ready
                  </span>
                )}
                {item.state === 'uploading' && (
                  <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#054A50] text-white text-[10px] font-bold tabular-nums">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {item.progress}%
                  </span>
                )}
                {item.state === 'error' && (
                  <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold">
                    Failed
                  </span>
                )}
              </div>
              <div className="px-2.5 py-2 border-t border-slate-100">
                {item.state === 'error' ? (
                  <p className="text-[10px] font-medium text-rose-700 line-clamp-2">
                    {item.error || 'Upload failed — try saving again.'}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-600 truncate">
                    {item.file.name}
                  </p>
                )}
                {item.state === 'uploading' && (
                  <div className="mt-1.5 h-1 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#054A50] transition-[width] duration-200"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Saved images grid (no empty placeholder card or repeated SVG) */}
      {assets.length > 0 && (
        <div className="space-y-2.5">
          {assets.length > 1 && coverImageId && (
            <p className="text-[11px] text-slate-500">
              The cover image always displays first on the storefront; remaining images follow the order below.
            </p>
          )}
          <div
            className={`grid gap-4 ${
              compact
                ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
          {assets.map((asset, idx) => {
            const isCover = coverImageId === asset.id;
            const localMeta = metaDrafts[asset.id] ?? {
              alt: asset.alt ?? '',
              angle: asset.angle ?? 'front',
            };
            const isDirty = Boolean(metaDrafts[asset.id]);

            return (
              <div
                key={asset.id}
                className={`rounded-xl border bg-white overflow-hidden flex flex-col transition-colors ${
                  isCover
                    ? 'border-[#054A50] ring-1 ring-[#054A50]/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div
                  className={`relative bg-[#F8FAFB] flex items-center justify-center p-3 border-b border-slate-100 ${
                    compact ? 'h-32' : 'h-40'
                  }`}
                >
                  {failedUrls[asset.url] ? (
                    <div
                      role="img"
                      aria-label={`Image unavailable: ${asset.alt || scopeLabel}`}
                      className="flex flex-col items-center justify-center gap-1.5 text-center px-3 text-amber-800"
                    >
                      <ImageOff className="w-6 h-6 text-amber-600" />
                      <span className="text-[11px] font-semibold">
                        Image unavailable
                      </span>
                      <span className="text-[10px] text-amber-700/80 leading-tight">
                        File missing or failed to load. Re-upload or delete.
                      </span>
                    </div>
                  ) : (
                    <img
                      src={asset.url}
                      alt={asset.alt || scopeLabel}
                      referrerPolicy="no-referrer"
                      onError={() => markImageFailed(asset.url)}
                      onLoad={() => clearImageFailed(asset.url)}
                      className="w-full h-full object-contain"
                    />
                  )}
                  {isCover && (
                    <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#054A50] text-white text-[10px] font-bold">
                      <Star className="w-3 h-3 fill-current" />
                      Cover
                    </span>
                  )}
                  <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-white/95 border border-slate-200 text-[10px] font-semibold text-slate-600 tabular-nums">
                    #{idx + 1}
                  </span>
                </div>

                <div className="p-3 space-y-2 flex-1 flex flex-col">
                  <select
                    value={localMeta.angle}
                    disabled={busy}
                    onChange={(e) =>
                      onMetaDraftChange(asset.id, {
                        ...localMeta,
                        angle: e.target.value as EyewearImageAngle,
                      })
                    }
                    aria-label={`Angle for image ${idx + 1}`}
                    className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-[#F8FAFB] text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#054A50]"
                  >
                    {IMAGE_ANGLES.map((angle) => (
                      <option key={angle} value={angle}>
                        {EYEWEAR_ANGLE_LABELS[angle]}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={localMeta.alt}
                    disabled={busy}
                    onChange={(e) =>
                      onMetaDraftChange(asset.id, {
                        ...localMeta,
                        alt: e.target.value,
                      })
                    }
                    placeholder="Alt text"
                    aria-label={`Alt text for image ${idx + 1}`}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-[#F8FAFB] text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#054A50]"
                  />

                  <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 mt-auto">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busy || idx === 0}
                        onClick={() =>
                          onReorder(
                            assets.map((a, i) =>
                              i === idx
                                ? assets[idx - 1]!.id
                                : i === idx - 1
                                  ? asset.id
                                  : a.id
                            )
                          )
                        }
                        aria-label="Move image left"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-[#054A50] hover:text-[#054A50] disabled:opacity-30 cursor-pointer transition-colors"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || idx === assets.length - 1}
                        onClick={() =>
                          onReorder(
                            assets.map((a, i) =>
                              i === idx
                                ? assets[idx + 1]!.id
                                : i === idx + 1
                                  ? asset.id
                                  : a.id
                            )
                          )
                        }
                        aria-label="Move image right"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-[#054A50] hover:text-[#054A50] disabled:opacity-30 cursor-pointer transition-colors"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="inline-flex items-center gap-1">
                      {isDirty && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onSaveMeta(asset.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#054A50] text-white text-[11px] font-bold hover:bg-[#03373C] cursor-pointer transition-colors"
                        >
                          <span>Save</span>
                        </button>
                      )}
                      {!isCover && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onSetCover(asset.id)}
                          title="Set as cover"
                          className="px-2 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:border-[#054A50] hover:text-[#054A50] cursor-pointer transition-colors"
                        >
                          Cover
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDeleteAsset(asset.id)}
                        aria-label="Delete image"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-300 hover:bg-rose-50 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}
    </div>
  );
}
