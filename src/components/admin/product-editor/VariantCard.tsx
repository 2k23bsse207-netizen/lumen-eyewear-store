'use client';

import { useState } from 'react';
import { AlertCircle, ChevronDown, Plus, Trash2, X } from 'lucide-react';
import type {
  FrameShape,
  FrameSwatch,
  LensTintType,
  ProductImageAsset,
} from '@/types/eyewear';
import {
  ProductGalleryPanel,
  type MediaMetaDraft,
  type QueuedImage,
} from '@/components/admin/product-editor/ProductGalleryPanel';

const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

interface VariantCardProps {
  swatch: FrameSwatch;
  index: number;
  isOpen: boolean;
  canRemove: boolean;
  basePrice: number;
  effectivePrice: number;
  primarySku: string;
  stockMode: 'pooled' | 'variant';
  stockValid: boolean;
  shape?: FrameShape;
  lensType?: LensTintType;
  hasProduct: boolean;
  galleryAssets: ProductImageAsset[];
  galleryCover?: string;
  queued: QueuedImage[];
  metaDrafts: Record<string, MediaMetaDraft>;
  mediaBusy: boolean;
  mediaError?: string | null;
  validationError?: string;
  onToggleOpen: () => void;
  onUpdate: (patch: Partial<FrameSwatch>) => void;
  onRemove: () => void;
  onPickFiles: (
    files: File[],
    meta: { angle: QueuedImage['angle']; alt?: string }
  ) => void;
  onRemoveQueued: (key: string) => void;
  onReorder: (assetIds: string[]) => void;
  onSetCover: (assetId: string) => void;
  onDeleteAsset: (assetId: string) => void;
  onMetaDraftChange: (assetId: string, draft: MediaMetaDraft) => void;
  onSaveMeta: (assetId: string) => void;
}

/**
 * Clean expandable colour-variant card. Displays only colour preview, name,
 * and SKU when collapsed; expands to variant identity, optional SKU/pricing/stock,
 * and its own independent image gallery.
 */
export function VariantCard({
  swatch,
  isOpen,
  canRemove,
  basePrice,
  effectivePrice,
  primarySku,
  stockMode,
  stockValid,
  hasProduct,
  galleryAssets,
  galleryCover,
  queued,
  metaDrafts,
  mediaBusy,
  mediaError,
  validationError,
  onToggleOpen,
  onUpdate,
  onRemove,
  onPickFiles,
  onRemoveQueued,
  onReorder,
  onSetCover,
  onDeleteAsset,
  onMetaDraftChange,
  onSaveMeta,
}: VariantCardProps) {
  const [secondaryManuallyShown, setSecondaryManuallyShown] = useState(false);

  const displayName = swatch.name.trim() || 'Untitled variant';
  const hasValidPrimary = HEX_COLOR_PATTERN.test(swatch.hex.trim());
  const hasSecondary = Boolean(swatch.secondaryHex?.trim());
  const showSecondaryField =
    hasSecondary ||
    secondaryManuallyShown ||
    swatch.pattern === 'two-tone' ||
    swatch.pattern === 'tortoise';

  const summaryParts: string[] = [];
  if (swatch.sku?.trim()) summaryParts.push(`SKU ${swatch.sku.trim()}`);
  if (stockMode === 'variant') {
    summaryParts.push(stockValid ? `${swatch.stock} in stock` : 'Stock required');
  }
  const totalMedia = galleryAssets.length + queued.length;
  if (totalMedia > 0) {
    summaryParts.push(`${totalMedia} photo${totalMedia === 1 ? '' : 's'}`);
  }

  const fieldClass =
    'w-full h-9 px-3 rounded-lg border border-slate-200 bg-[#F8FAFB] text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15 transition-colors';

  return (
    <div
      id={`variant-card-${swatch.id}`}
      className={`scroll-mt-28 rounded-xl border bg-white overflow-hidden transition-colors ${
        validationError
          ? 'border-rose-300'
          : isOpen
            ? 'border-[#054A50]/35 shadow-xs'
            : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      {/* Collapsed Header — name, colour preview, SKU */}
      <div
        className={`flex items-center gap-3 px-4 py-3 transition-colors ${
          isOpen ? 'bg-[#F8FAFB]/80 border-b border-slate-100' : 'bg-white'
        }`}
      >
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer group"
        >
          <ChevronDown
            className={`w-4 h-4 text-slate-400 group-hover:text-[#054A50] shrink-0 transition-transform duration-200 ${
              isOpen ? '' : '-rotate-90'
            }`}
          />

          <span
            aria-hidden="true"
            className={`w-6 h-6 rounded-full shrink-0 border ${
              hasValidPrimary ? 'border-black/15' : 'border-dashed border-slate-300 bg-slate-100'
            }`}
            style={
              hasValidPrimary
                ? {
                    background:
                      hasSecondary && swatch.secondaryHex
                        ? `linear-gradient(135deg, ${swatch.hex} 50%, ${swatch.secondaryHex} 50%)`
                        : swatch.hex,
                  }
                : undefined
            }
          />

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`text-sm font-semibold truncate ${
                  swatch.name.trim() ? 'text-slate-950' : 'text-slate-400'
                }`}
              >
                {displayName}
              </span>
              {validationError && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                  <AlertCircle className="w-3 h-3" />
                  Needs attention
                </span>
              )}
            </div>

            {summaryParts.length > 0 && (
              <p className="text-xs text-slate-500 tabular-nums mt-0.5 truncate">
                {summaryParts.join(' · ')}
              </p>
            )}
          </div>
        </button>

        <button
          type="button"
          disabled={!canRemove}
          onClick={onRemove}
          aria-label={`Remove ${displayName}`}
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer transition-colors shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Expanded Configuration & Independent Variant Gallery */}
      {isOpen && (
        <div className="p-4 sm:p-5 space-y-5">
          {validationError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
            <div className="lg:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Variant name
              </label>
              <input
                type="text"
                value={swatch.name}
                onChange={(e) => onUpdate({ name: e.target.value })}
                placeholder="e.g. Matte Black"
                className={fieldClass}
              />
            </div>

            <div className="lg:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Primary colour
              </label>
              <div className="flex gap-1.5">
                <input
                  type="color"
                  value={hasValidPrimary ? swatch.hex : '#18181B'}
                  onChange={(e) => onUpdate({ hex: e.target.value })}
                  aria-label={`${displayName} primary colour picker`}
                  className="w-9 h-9 shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 cursor-pointer"
                />
                <input
                  type="text"
                  value={swatch.hex}
                  onChange={(e) => onUpdate({ hex: e.target.value })}
                  placeholder="#18181B"
                  className={`${fieldClass} font-mono`}
                />
              </div>
            </div>

            <div className="lg:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Pattern
              </label>
              <select
                value={swatch.pattern || 'solid'}
                onChange={(e) =>
                  onUpdate({
                    pattern: e.target.value as FrameSwatch['pattern'],
                  })
                }
                className={fieldClass}
              >
                <option value="solid">Solid</option>
                <option value="tortoise">Tortoise</option>
                <option value="crystal">Crystal</option>
                <option value="two-tone">Two-Tone</option>
              </select>
            </div>
          </div>

          <div
            className={`grid grid-cols-1 gap-3.5 ${
              stockMode === 'variant' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
            }`}
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                SKU <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={swatch.sku || ''}
                onChange={(e) => onUpdate({ sku: e.target.value || undefined })}
                placeholder={primarySku ? `Inherits ${primarySku}` : 'Optional'}
                className={fieldClass}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Price adjustment (USD)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={
                    typeof swatch.priceDelta === 'number'
                      ? String(swatch.priceDelta)
                      : ''
                  }
                  onChange={(e) => {
                    const raw = e.target.value;
                    onUpdate({
                      priceDelta: raw === '' ? undefined : Number(raw),
                    });
                  }}
                  placeholder="0.00"
                  className={`${fieldClass} tabular-nums`}
                />
                {basePrice > 0 && (
                  <span className="text-xs font-semibold text-slate-600 tabular-nums whitespace-nowrap shrink-0">
                    = ${effectivePrice.toFixed(2)}
                  </span>
                )}
              </div>
            </div>

            {stockMode === 'variant' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Stock quantity
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={
                    typeof swatch.stock === 'number' ? String(swatch.stock) : ''
                  }
                  onChange={(e) => {
                    const raw = e.target.value;
                    onUpdate({
                      stock: raw === '' ? undefined : Number(raw),
                    });
                  }}
                  placeholder="0"
                  className={`${fieldClass} tabular-nums`}
                />
              </div>
            )}
          </div>

          {/* Optional Secondary Colour — only visible when relevant or toggled */}
          {showSecondaryField ? (
            <div className="max-w-xs">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Secondary colour <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <div className="flex gap-1.5">
                <input
                  type="color"
                  value={
                    swatch.secondaryHex && HEX_COLOR_PATTERN.test(swatch.secondaryHex)
                      ? swatch.secondaryHex
                      : '#B87C44'
                  }
                  onChange={(e) => onUpdate({ secondaryHex: e.target.value })}
                  aria-label={`${displayName} secondary colour picker`}
                  className="w-9 h-9 shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 cursor-pointer"
                />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={swatch.secondaryHex ?? ''}
                    onChange={(e) =>
                      onUpdate({ secondaryHex: e.target.value || undefined })
                    }
                    placeholder="#B87C44"
                    className={`${fieldClass} font-mono ${swatch.secondaryHex ? 'pr-7' : ''}`}
                  />
                  {swatch.secondaryHex && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdate({ secondaryHex: undefined });
                        setSecondaryManuallyShown(false);
                      }}
                      aria-label={`Clear ${displayName} secondary colour`}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSecondaryManuallyShown(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-[#054A50] cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add secondary colour</span>
            </button>
          )}

          {/* Independent Variant Gallery */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <p className="text-xs font-bold text-slate-900">
              {displayName} Images
            </p>
            <ProductGalleryPanel
              hasProduct={hasProduct}
              scope={swatch.id}
              scopeLabel={`${displayName} images`}
              assets={galleryAssets}
              coverImageId={galleryCover}
              queued={queued}
              metaDrafts={metaDrafts}
              busy={mediaBusy}
              error={mediaError}
              compact
              onPickFiles={onPickFiles}
              onRemoveQueued={onRemoveQueued}
              onReorder={onReorder}
              onSetCover={onSetCover}
              onDeleteAsset={onDeleteAsset}
              onMetaDraftChange={onMetaDraftChange}
              onSaveMeta={onSaveMeta}
            />
          </div>
        </div>
      )}
    </div>
  );
}
