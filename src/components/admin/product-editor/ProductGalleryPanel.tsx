'use client';

import { useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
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
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';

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

/** A file picked in the editor, waiting for (or running through) its save-time upload. */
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
  /** False before the first save — gallery work is still queued, never lost. */
  hasProduct: boolean;
  scope: 'product' | string;
  scopeLabel: string;
  shape: FrameShape;
  lensType: LensTintType;
  previewSwatch?: FrameSwatch | null;
  assets: ProductImageAsset[];
  coverImageId?: string;
  queued: QueuedImage[];
  metaDrafts: Record<string, MediaMetaDraft>;
  busy?: boolean;
  error?: string | null;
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
 * One independent image gallery: either the main product gallery or a single
 * frame-colour variant gallery. Saved assets support reorder/cover/delete/
 * metadata edits; newly picked files show local previews with live progress
 * and upload when the product is saved.
 */
export function ProductGalleryPanel({
  hasProduct,
  scope,
  scopeLabel,
  shape,
  lensType,
  previewSwatch,
  assets,
  coverImageId,
  queued,
  metaDrafts,
  busy = false,
  error,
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

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || busy) return;
    const list = Array.from(files);
    onPickFiles(list, {
      angle: uploadAngle,
      ...(uploadAlt.trim() ? { alt: uploadAlt.trim() } : {}),
    });
    setUploadAlt('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const canAddMore = assets.length + queued.length < MAX_GALLERY_IMAGES;

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Upload box — files queue with local previews and upload on Save. */}
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Default Angle Label
              </label>
              <select
                value={uploadAngle}
                disabled={busy}
                onChange={(e) => setUploadAngle(e.target.value as EyewearImageAngle)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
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
                Alt Text (optional)
              </label>
              <input
                type="text"
                value={uploadAlt}
                disabled={busy}
                onChange={(e) => setUploadAlt(e.target.value)}
                placeholder={scopeLabel}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
              />
            </div>
          </div>

          <div>
            <input
              ref={fileInputRef}
              id={inputId}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              multiple
              disabled={busy || !canAddMore}
              onChange={(e) => handleFiles(e.target.files)}
              className="hidden"
            />
            <label
              htmlFor={inputId}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer ${
                busy || !canAddMore ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Add Images</span>
            </label>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          JPEG, PNG, WebP or AVIF up to 8 MB each — {assets.length} of{' '}
          {MAX_GALLERY_IMAGES} used
          {queued.length > 0 ? `, ${queued.length} waiting to upload` : ''}. Files
          upload when you save.
        </p>
      </div>

      {/* Queued files: local previews with progress / error + remove. */}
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
              <div className="relative h-28 bg-[#F8FAFB] flex items-center justify-center">
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="w-full h-full object-contain"
                />
                <button
                  type="button"
                  disabled={item.state === 'uploading' || busy}
                  onClick={() => onRemoveQueued(item.key)}
                  aria-label={`Remove ${item.file.name} from upload queue`}
                  className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-white/90 border border-slate-200 text-slate-500 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
                {item.state === 'queued' && (
                  <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-white/90 border border-slate-200 text-[10px] font-bold text-slate-600">
                    Waiting
                  </span>
                )}
                {item.state === 'uploading' && (
                  <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#054A50] text-white text-[10px] font-bold tabular-nums">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {item.progress}%
                  </span>
                )}
              </div>
              <div className="px-2.5 py-2 border-t border-slate-100">
                {item.state === 'error' ? (
                  <p className="text-[10px] font-semibold text-rose-700 line-clamp-2">
                    {item.error || 'Upload failed — will retry on save.'}
                  </p>
                ) : (
                  <p className="text-[10px] text-slate-500 truncate">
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

      {/* Saved asset grid */}
      {assets.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row items-center gap-5">
          <div className="w-28 h-16 rounded-lg bg-[#F8FAFB] border border-slate-200 p-2 flex items-center justify-center shrink-0">
            <EyewearFrameSVG
              shape={shape}
              swatch={previewSwatch ?? undefined}
              lensType={lensType}
              variant="front"
            />
          </div>
          <div className="text-center sm:text-left">
            <p className="text-sm font-semibold text-slate-900">
              No images in {scopeLabel} yet
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {hasProduct
                ? 'Pick photos above — they queue with previews and upload when you save.'
                : 'Save the product first; files you pick now upload right after saving.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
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
                className={`rounded-xl border bg-white overflow-hidden flex flex-col ${
                  isCover
                    ? 'border-[#054A50] ring-1 ring-[#054A50]/20'
                    : 'border-slate-200'
                }`}
              >
                <div className="relative h-36 bg-[#F8FAFB] flex items-center justify-center p-3 border-b border-slate-100">
                  <img
                    src={asset.url}
                    alt={asset.alt || scopeLabel}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                  {isCover && (
                    <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#054A50] text-white text-[10px] font-bold">
                      <Star className="w-3 h-3 fill-current" />
                      Cover
                    </span>
                  )}
                  <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-white/90 border border-slate-200 text-[10px] font-semibold text-slate-600 tabular-nums">
                    #{idx + 1}
                  </span>
                </div>

                <div className="p-3 space-y-2.5 flex-1 flex flex-col">
                  <select
                    value={localMeta.angle}
                    disabled={busy}
                    onChange={(e) =>
                      onMetaDraftChange(asset.id, {
                        ...localMeta,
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
                    placeholder="Image alt text"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                  />

                  <div className="flex items-center justify-between gap-1.5 pt-1 mt-auto">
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
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-[#054A50] disabled:opacity-30 cursor-pointer"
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
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-[#054A50] disabled:opacity-30 cursor-pointer"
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
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#054A50] text-white text-[11px] font-semibold cursor-pointer"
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
                          className="px-2 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:border-[#054A50] cursor-pointer"
                        >
                          Cover
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDeleteAsset(asset.id)}
                        aria-label="Delete image"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-300 cursor-pointer"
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
      )}
    </div>
  );
}
