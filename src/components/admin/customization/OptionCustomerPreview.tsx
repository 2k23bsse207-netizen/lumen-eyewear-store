'use client';

import { Check, Info } from 'lucide-react';
import { formatOptionPrice } from '@/lib/adminCustomizationShared';
import type {
  AddOnOptionConfig,
  CoatingOptionConfig,
  CustomizationGroup,
  CustomizationOptionConfig,
  EngravingOptionConfig,
  LensIndexOptionConfig,
  LensTypeOptionConfig,
  PolarizationOptionConfig,
  QuickSelectOptionConfig,
  UsageOptionConfig,
} from '@/types/customization';

const SAFE_HEX_REGEX = /^#[0-9A-Fa-f]{6}$/;

function safeHex(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return SAFE_HEX_REGEX.test(trimmed) ? trimmed : null;
}

const PREVIEW_TINT_SWATCH: Record<string, { label: string; bg: string }> = {
  clear: { label: 'Clear optical lens', bg: '#F8FAFC' },
  'sun-green': { label: 'Sun tint', bg: '#2F4F4F' },
  bluelight: { label: 'Blue-light filter', bg: '#DBEAFE' },
  'sport-iridium': { label: 'Sport mirror', bg: '#475569' },
  'transition-amber': { label: 'Adaptive amber', bg: '#D97706' },
  'rose-tint': { label: 'Rose tint', bg: '#F472B6' },
};

export interface OptionCustomerPreviewProps {
  group: CustomizationGroup;
  name: string;
  description: string;
  badge?: string | null;
  priceAdd: number;
  isActive: boolean;
  config: CustomizationOptionConfig;
}

export function OptionCustomerPreview({
  group,
  name,
  description,
  badge,
  priceAdd,
  isActive,
  config,
}: OptionCustomerPreviewProps) {
  const displayName = name.trim() || 'Untitled option';
  const displayDescription = description.trim();
  const displayBadge = badge?.trim();

  const usageCfg = group === 'usage' ? (config as UsageOptionConfig) : null;
  const lensTypeCfg = group === 'lens-type' ? (config as LensTypeOptionConfig) : null;
  const lensIndexCfg = group === 'lens-index' ? (config as LensIndexOptionConfig) : null;
  const coatingCfg = group === 'coating' ? (config as CoatingOptionConfig) : null;
  const polarizationCfg =
    group === 'polarization' ? (config as PolarizationOptionConfig) : null;
  const addonCfg = group === 'addon' ? (config as AddOnOptionConfig) : null;
  const engravingCfg = group === 'engraving' ? (config as EngravingOptionConfig) : null;
  const quickSelectCfg =
    group === 'quick-select' ? (config as QuickSelectOptionConfig) : null;

  const bullets =
    usageCfg?.bullets?.filter(Boolean) ??
    coatingCfg?.bullets?.filter(Boolean) ??
    [];

  const previewTintKey = lensTypeCfg?.previewTint ?? quickSelectCfg?.tint ?? null;
  const previewTintMeta = previewTintKey ? PREVIEW_TINT_SWATCH[previewTintKey] : null;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Customer Preview
        </p>
        {!isActive && (
          <span className="text-[11px] font-medium text-amber-700">
            Hidden while inactive
          </span>
        )}
      </div>

      <div
        className={`rounded-xl border p-4 transition-colors ${
          isActive
            ? 'border-[#054A50]/25 bg-[#F8FAFB]'
            : 'border-dashed border-slate-300 bg-slate-50 opacity-75'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-slate-950">
                {quickSelectCfg?.pdpLabel?.trim() || displayName}
              </p>
              {displayBadge && (
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[#054A50]">
                  · {displayBadge}
                </span>
              )}
            </div>
            {usageCfg?.shortTitle?.trim() && usageCfg.shortTitle.trim() !== displayName && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                Summary label: {usageCfg.shortTitle.trim()}
              </p>
            )}
            {(quickSelectCfg?.subtitle?.trim() || displayDescription) && (
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {quickSelectCfg?.subtitle?.trim() || displayDescription}
              </p>
            )}
          </div>
          <span className="text-sm font-semibold text-[#054A50] whitespace-nowrap tabular-nums">
            {formatOptionPrice(priceAdd)}
          </span>
        </div>

        {/* Lens / Quick-select tint indicator */}
        {previewTintMeta && (
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
            <span
              className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
              style={{ backgroundColor: previewTintMeta.bg }}
              aria-hidden="true"
            />
            <span>{previewTintMeta.label}</span>
          </div>
        )}

        {/* Lens type tint choices */}
        {lensTypeCfg?.tintChoices && lensTypeCfg.tintChoices.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {lensTypeCfg.tintChoices.map((choice, idx) => {
              const hex = safeHex(choice.hex) ?? '#CBD5E1';
              return (
                <span
                  key={`${choice.id || idx}-${choice.label}`}
                  className="inline-flex items-center gap-1.5 text-[11px] text-slate-700"
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                    style={{ backgroundColor: hex }}
                    aria-hidden="true"
                  />
                  <span>{choice.label || 'Tint'}</span>
                </span>
              );
            })}
          </div>
        )}

        {/* Highlight note for lens type */}
        {lensTypeCfg?.highlightNote?.trim() && (
          <p className="mt-2.5 flex items-center gap-1.5 text-xs text-[#054A50]">
            <Info className="w-3.5 h-3.5 shrink-0" />
            <span>{lensTypeCfg.highlightNote.trim()}</span>
          </p>
        )}

        {/* Feature bullets */}
        {bullets.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {bullets.map((line, idx) => (
              <li
                key={`${idx}-${line.slice(0, 12)}`}
                className="flex items-start gap-2 text-xs text-slate-700"
              >
                <Check className="w-3.5 h-3.5 text-[#054A50] shrink-0 mt-0.5" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        )}

        {/* Group-specific metadata lines */}
        {usageCfg && (usageCfg.requiresRx || usageCfg.requiresAdd) && (
          <p className="mt-3 text-[11px] font-medium text-slate-600">
            {[
              usageCfg.requiresRx ? 'Requires prescription' : null,
              usageCfg.requiresAdd ? 'Requires ADD power' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

        {lensTypeCfg && (lensTypeCfg.allowsPolarized || lensTypeCfg.forcesIdGuardCoating) && (
          <p className="mt-3 text-[11px] font-medium text-slate-600">
            {[
              lensTypeCfg.allowsPolarized ? 'Supports polarized upgrade' : null,
              lensTypeCfg.forcesIdGuardCoating ? 'Applies ID-Guard coating automatically' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

        {lensIndexCfg && (
          <p className="mt-3 text-[11px] text-slate-600">
            <span className="font-medium text-slate-800">{lensIndexCfg.thicknessNote}</span>
            {lensIndexCfg.recommendedSphRange
              ? ` · Recommended SPH ${lensIndexCfg.recommendedSphRange}`
              : ''}
          </p>
        )}

        {polarizationCfg && (
          <p className="mt-3 text-[11px] font-medium text-slate-600">
            Cart &amp; order summary label: {polarizationCfg.summaryLabel || 'Polarized UV400'}
          </p>
        )}

        {addonCfg && (
          <p className="mt-3 text-[11px] text-slate-600">
            Availability:{' '}
            {addonCfg.compatibleWith === 'non-sunglass'
              ? 'Non-sunglass lenses only'
              : 'All compatible lenses'}
          </p>
        )}

        {engravingCfg && (
          <div className="mt-3 space-y-2 text-[11px] text-slate-600">
            <p>
              {engravingCfg.placement === 'inside' ? 'Inside temple' : 'Outside temple'} · Up to{' '}
              <span className="tabular-nums font-medium text-slate-800">
                {engravingCfg.maxChars}
              </span>{' '}
              characters
            </p>
            {engravingCfg.allowedFonts && engravingCfg.allowedFonts.length > 0 && (
              <p>Fonts: {engravingCfg.allowedFonts.join(', ')}</p>
            )}
            {safeHex(engravingCfg.defaultColorHex) && (
              <p className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                  style={{ backgroundColor: safeHex(engravingCfg.defaultColorHex)! }}
                  aria-hidden="true"
                />
                <span>
                  Default color:{' '}
                  <span className="font-mono text-slate-700">
                    {engravingCfg.defaultColorHex}
                  </span>
                </span>
              </p>
            )}
            {engravingCfg.allowedColors && engravingCfg.allowedColors.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {engravingCfg.allowedColors.map((color, idx) => {
                  const hex = safeHex(color.hex) ?? '#CBD5E1';
                  return (
                    <span
                      key={`${color.id || idx}-${color.label}`}
                      className="inline-flex items-center gap-1.5 text-[11px] text-slate-700"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                        style={{ backgroundColor: hex }}
                        aria-hidden="true"
                      />
                      <span>{color.label || 'Color'}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {quickSelectCfg && !quickSelectCfg.showInQuickView && (
          <p className="mt-3 text-[11px] text-slate-500">Shown on product page only</p>
        )}
      </div>
    </div>
  );
}
