'use client';

import { Info, Plus, Trash2 } from 'lucide-react';
import type {
  AddOnOptionConfig,
  CoatingOptionConfig,
  CustomizationColorChoice,
  CustomizationGroup,
  CustomizationOptionConfig,
  EngravingOptionConfig,
  LensIndexOptionConfig,
  LensTypeOptionConfig,
  PolarizationOptionConfig,
  QuickSelectOptionConfig,
  UsageOptionConfig,
} from '@/types/customization';
import type { EngravingConfig, LensTintType } from '@/types/eyewear';

const LENS_TINT_OPTIONS: Array<{ value: LensTintType; label: string }> = [
  { value: 'clear', label: 'Clear' },
  { value: 'sun-green', label: 'Sun Green' },
  { value: 'bluelight', label: 'Blue Light' },
  { value: 'sport-iridium', label: 'Sport Iridium' },
  { value: 'transition-amber', label: 'Transition Amber' },
  { value: 'rose-tint', label: 'Rose Tint' },
];

const USAGE_GROUP_OPTIONS: Array<{
  value: UsageOptionConfig['usageGroup'];
  label: string;
}> = [
  { value: 'single-vision', label: 'Single Vision' },
  { value: 'progressive', label: 'Progressive' },
  { value: 'readers', label: 'Readers' },
  { value: 'bifocal', label: 'Bifocal' },
  { value: 'non-prescription', label: 'Non-Prescription' },
];

const ENGRAVING_FONT_OPTIONS: EngravingConfig['outsideFont'][] = [
  'Arial',
  'Times',
  'Script',
  'Calligraphy',
];

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#054A50] focus:outline-none focus:ring-2 focus:ring-[#054A50]/15';

const LABEL_CLASS = 'block text-xs font-medium text-slate-700 mb-1';

export interface OptionGroupFieldsProps {
  group: CustomizationGroup;
  config: CustomizationOptionConfig;
  priceAdd: number;
  onChange: (next: CustomizationOptionConfig) => void;
  idPrefix: string;
  onNavigateGroup?: (group: CustomizationGroup) => void;
}

function StringListEditor({
  idPrefix,
  label,
  placeholder,
  values,
  onChange,
}: {
  idPrefix: string;
  label: string;
  placeholder: string;
  values: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700">{label}</span>
        <button
          type="button"
          onClick={() => onChange([...values, ''])}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#054A50] hover:underline cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add item
        </button>
      </div>
      {values.length === 0 ? (
        <p className="text-xs text-slate-400">No items added yet.</p>
      ) : (
        <div className="space-y-2">
          {values.map((item, idx) => (
            <div key={`${idPrefix}-item-${idx}`} className="flex items-center gap-2">
              <input
                type="text"
                aria-label={`${label} ${idx + 1}`}
                value={item}
                onChange={(e) => {
                  const next = [...values];
                  next[idx] = e.target.value;
                  onChange(next);
                }}
                placeholder={placeholder}
                className={INPUT_CLASS}
              />
              <button
                type="button"
                aria-label={`Remove ${label} ${idx + 1}`}
                onClick={() => onChange(values.filter((_, i) => i !== idx))}
                className="p-2 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ColorChoicesEditor({
  idPrefix,
  label,
  choices,
  onChange,
}: {
  idPrefix: string;
  label: string;
  choices: CustomizationColorChoice[];
  onChange: (next: CustomizationColorChoice[]) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700">{label}</span>
        <button
          type="button"
          onClick={() =>
            onChange([
              ...choices,
              {
                id: `swatch-${choices.length + 1}`,
                label: '',
                hex: '#054A50',
              },
            ])
          }
          className="inline-flex items-center gap-1 text-xs font-medium text-[#054A50] hover:underline cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add swatch
        </button>
      </div>
      {choices.length === 0 ? (
        <p className="text-xs text-slate-400">No color swatches configured.</p>
      ) : (
        <div className="space-y-2">
          {choices.map((choice, idx) => (
            <div
              key={`${idPrefix}-color-${idx}`}
              className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_124px_auto] gap-2 items-center"
            >
              <input
                type="text"
                aria-label={`Swatch ID ${idx + 1}`}
                value={choice.id}
                onChange={(e) => {
                  const next = [...choices];
                  next[idx] = { ...choice, id: e.target.value };
                  onChange(next);
                }}
                placeholder="ID (e.g. smoke-grey)"
                className={INPUT_CLASS}
              />
              <input
                type="text"
                aria-label={`Swatch label ${idx + 1}`}
                value={choice.label}
                onChange={(e) => {
                  const next = [...choices];
                  next[idx] = { ...choice, label: e.target.value };
                  onChange(next);
                }}
                placeholder="Label (e.g. Smoke Grey)"
                className={INPUT_CLASS}
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  aria-label={`Pick color ${idx + 1}`}
                  value={/^#[0-9A-Fa-f]{6}$/.test(choice.hex) ? choice.hex : '#054A50'}
                  onChange={(e) => {
                    const next = [...choices];
                    next[idx] = { ...choice, hex: e.target.value.toUpperCase() };
                    onChange(next);
                  }}
                  className="h-9 w-9 rounded border border-slate-200 cursor-pointer shrink-0 bg-white p-0.5"
                />
                <input
                  type="text"
                  aria-label={`Swatch hex ${idx + 1}`}
                  value={choice.hex}
                  onChange={(e) => {
                    const next = [...choices];
                    next[idx] = { ...choice, hex: e.target.value };
                    onChange(next);
                  }}
                  placeholder="#054A50"
                  className={`${INPUT_CLASS} font-mono text-xs`}
                />
              </div>
              <button
                type="button"
                aria-label={`Remove swatch ${idx + 1}`}
                onClick={() => onChange(choices.filter((_, i) => i !== idx))}
                className="p-2 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer shrink-0 justify-self-end"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function OptionGroupFields({
  group,
  config,
  priceAdd,
  onChange,
  idPrefix,
  onNavigateGroup,
}: OptionGroupFieldsProps) {
  if (group === 'usage') {
    const cfg = config as UsageOptionConfig;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor={`${idPrefix}-usage-group`} className={LABEL_CLASS}>
              Usage Category
            </label>
            <select
              id={`${idPrefix}-usage-group`}
              value={cfg.usageGroup}
              onChange={(e) =>
                onChange({
                  ...cfg,
                  usageGroup: e.target.value as UsageOptionConfig['usageGroup'],
                })
              }
              className={INPUT_CLASS}
            >
              {USAGE_GROUP_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${idPrefix}-short-title`} className={LABEL_CLASS}>
              Short Summary Label
            </label>
            <input
              id={`${idPrefix}-short-title`}
              type="text"
              value={cfg.shortTitle}
              onChange={(e) => onChange({ ...cfg, shortTitle: e.target.value })}
              placeholder="e.g. Distance"
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-5">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(cfg.requiresRx)}
              onChange={(e) => onChange({ ...cfg, requiresRx: e.target.checked })}
              className="rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
            />
            Requires prescription (Rx)
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(cfg.requiresAdd)}
              onChange={(e) => onChange({ ...cfg, requiresAdd: e.target.checked })}
              className="rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
            />
            Requires ADD power
          </label>
        </div>

        <StringListEditor
          idPrefix={`${idPrefix}-usage-bullets`}
          label="Feature Bullets"
          placeholder="e.g. Best for driving and everyday wear"
          values={cfg.bullets ?? []}
          onChange={(bullets) => onChange({ ...cfg, bullets })}
        />
      </div>
    );
  }

  if (group === 'lens-type') {
    const cfg = config as LensTypeOptionConfig;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor={`${idPrefix}-preview-tint`} className={LABEL_CLASS}>
              Preview Tint
            </label>
            <select
              id={`${idPrefix}-preview-tint`}
              value={cfg.previewTint}
              onChange={(e) =>
                onChange({ ...cfg, previewTint: e.target.value as LensTintType })
              }
              className={INPUT_CLASS}
            >
              {LENS_TINT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${idPrefix}-highlight-note`} className={LABEL_CLASS}>
              Highlight Note (optional)
            </label>
            <input
              id={`${idPrefix}-highlight-note`}
              type="text"
              value={cfg.highlightNote ?? ''}
              onChange={(e) =>
                onChange({
                  ...cfg,
                  highlightNote: e.target.value || undefined,
                })
              }
              placeholder="e.g. Blocks harsh screen glare"
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-5">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(cfg.allowsPolarized)}
              onChange={(e) => onChange({ ...cfg, allowsPolarized: e.target.checked })}
              className="rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
            />
            Allow polarization upgrade
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(cfg.forcesIdGuardCoating)}
              onChange={(e) =>
                onChange({ ...cfg, forcesIdGuardCoating: e.target.checked })
              }
              className="rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
            />
            Auto-apply ID-Guard coating
          </label>
        </div>

        {cfg.allowsPolarized && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#E3F2F6]/70 px-3 py-2 text-xs text-[#054A50]">
            <p className="flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Polarization pricing is managed exclusively in the{' '}
                <strong className="font-semibold">Polarization</strong> tab so there is only
                one price source.
              </span>
            </p>
            {onNavigateGroup && (
              <button
                type="button"
                onClick={() => onNavigateGroup('polarization')}
                className="text-xs font-semibold underline underline-offset-2 hover:text-[#03373C] whitespace-nowrap cursor-pointer shrink-0"
              >
                Open Polarization tab →
              </button>
            )}
          </div>
        )}

        <ColorChoicesEditor
          idPrefix={`${idPrefix}-tints`}
          label="Tint Choices"
          choices={cfg.tintChoices ?? []}
          onChange={(tintChoices) =>
            onChange({
              ...cfg,
              tintChoices: tintChoices.length > 0 ? tintChoices : undefined,
            })
          }
        />
      </div>
    );
  }

  if (group === 'lens-index') {
    const cfg = config as LensIndexOptionConfig;
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor={`${idPrefix}-thickness`} className={LABEL_CLASS}>
            Thickness Note
          </label>
          <input
            id={`${idPrefix}-thickness`}
            type="text"
            value={cfg.thicknessNote}
            onChange={(e) => onChange({ ...cfg, thicknessNote: e.target.value })}
            placeholder="e.g. 20% thinner than standard lenses"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-sph-range`} className={LABEL_CLASS}>
            Recommended SPH Range
          </label>
          <input
            id={`${idPrefix}-sph-range`}
            type="text"
            value={cfg.recommendedSphRange}
            onChange={(e) => onChange({ ...cfg, recommendedSphRange: e.target.value })}
            placeholder="e.g. ±2.00 to ±4.00"
            className={INPUT_CLASS}
          />
        </div>
      </div>
    );
  }

  if (group === 'coating') {
    const cfg = config as CoatingOptionConfig;
    return (
      <StringListEditor
        idPrefix={`${idPrefix}-coating-bullets`}
        label="Coating Benefits"
        placeholder="e.g. Reduces glare from night driving headlights"
        values={cfg.bullets ?? []}
        onChange={(bullets) => onChange({ ...cfg, bullets })}
      />
    );
  }

  if (group === 'polarization') {
    const cfg = config as PolarizationOptionConfig;
    return (
      <div className="space-y-4">
        <div>
          <label htmlFor={`${idPrefix}-summary-label`} className={LABEL_CLASS}>
            Summary Label
          </label>
          <input
            id={`${idPrefix}-summary-label`}
            type="text"
            value={cfg.summaryLabel}
            onChange={(e) => onChange({ ...cfg, summaryLabel: e.target.value })}
            placeholder="e.g. Polarized UV400"
            className={INPUT_CLASS}
          />
        </div>
        <p className="flex items-start gap-2 rounded-lg bg-[#E3F2F6]/60 px-3 py-2 text-xs text-[#054A50]">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            The price above (<span className="font-semibold tabular-nums">${priceAdd.toFixed(2)}</span>) is the single authoritative polarization upgrade price applied across all lens types that allow polarization.
          </span>
        </p>
      </div>
    );
  }

  if (group === 'addon') {
    const cfg = config as AddOnOptionConfig;
    return (
      <div className="max-w-xs">
        <label htmlFor={`${idPrefix}-addon-compat`} className={LABEL_CLASS}>
          Lens Compatibility
        </label>
        <select
          id={`${idPrefix}-addon-compat`}
          value={cfg.compatibleWith}
          onChange={(e) =>
            onChange({
              ...cfg,
              compatibleWith: e.target.value as AddOnOptionConfig['compatibleWith'],
            })
          }
          className={INPUT_CLASS}
        >
          <option value="all">All lens types</option>
          <option value="non-sunglass">Non-sunglass lenses only</option>
        </select>
      </div>
    );
  }

  if (group === 'engraving') {
    const cfg = config as EngravingOptionConfig;
    const selectedFonts = cfg.allowedFonts ?? [];

    const toggleFont = (font: EngravingConfig['outsideFont']) => {
      const exists = selectedFonts.includes(font);
      const next = exists
        ? selectedFonts.filter((f) => f !== font)
        : [...selectedFonts, font];
      onChange({
        ...cfg,
        allowedFonts: next.length > 0 ? next : undefined,
      });
    };

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor={`${idPrefix}-placement`} className={LABEL_CLASS}>
              Temple Placement
            </label>
            <select
              id={`${idPrefix}-placement`}
              value={cfg.placement}
              onChange={(e) =>
                onChange({
                  ...cfg,
                  placement: e.target.value as EngravingOptionConfig['placement'],
                })
              }
              className={INPUT_CLASS}
            >
              <option value="inside">Inside temple</option>
              <option value="outside">Outside temple</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${idPrefix}-max-chars`} className={LABEL_CLASS}>
              Max Characters
            </label>
            <input
              id={`${idPrefix}-max-chars`}
              type="number"
              min={1}
              max={60}
              step={1}
              value={cfg.maxChars}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                onChange({
                  ...cfg,
                  maxChars: Number.isFinite(parsed) ? Math.min(60, Math.max(1, parsed)) : 1,
                });
              }}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-default-color`} className={LABEL_CLASS}>
              Default Color Hex (optional)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label="Pick default engraving color"
                value={
                  cfg.defaultColorHex && /^#[0-9A-Fa-f]{6}$/.test(cfg.defaultColorHex)
                    ? cfg.defaultColorHex
                    : '#7E22CE'
                }
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    defaultColorHex: e.target.value.toUpperCase(),
                  })
                }
                className="h-9 w-9 rounded border border-slate-200 cursor-pointer shrink-0 bg-white p-0.5"
              />
              <input
                id={`${idPrefix}-default-color`}
                type="text"
                value={cfg.defaultColorHex ?? ''}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    defaultColorHex: e.target.value.trim() || undefined,
                  })
                }
                placeholder="#7E22CE"
                className={`${INPUT_CLASS} font-mono text-xs`}
              />
            </div>
            {cfg.defaultColorHex &&
              cfg.allowedColors &&
              cfg.allowedColors.length > 0 &&
              !cfg.allowedColors.some(
                (c) => c.hex.toLowerCase() === cfg.defaultColorHex?.toLowerCase()
              ) && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Tip: This color is not in your allowed colors list below.
                </p>
              )}
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-700 mb-2">
            Allowed Fonts (leave unchecked to use defaults)
          </span>
          <div className="flex flex-wrap gap-2">
            {ENGRAVING_FONT_OPTIONS.map((font) => {
              const active = selectedFonts.includes(font);
              return (
                <button
                  key={font}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleFont(font)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[#054A50] bg-[#E3F2F6] text-[#054A50]'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {font}
                </button>
              );
            })}
          </div>
        </div>

        <ColorChoicesEditor
          idPrefix={`${idPrefix}-engraving-colors`}
          label="Allowed Engraving Colors"
          choices={cfg.allowedColors ?? []}
          onChange={(allowedColors) =>
            onChange({
              ...cfg,
              allowedColors: allowedColors.length > 0 ? allowedColors : undefined,
            })
          }
        />
      </div>
    );
  }

  // quick-select
  const cfg = config as QuickSelectOptionConfig;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor={`${idPrefix}-pdp-label`} className={LABEL_CLASS}>
            Product Page Label
          </label>
          <input
            id={`${idPrefix}-pdp-label`}
            type="text"
            value={cfg.pdpLabel}
            onChange={(e) => onChange({ ...cfg, pdpLabel: e.target.value })}
            placeholder="e.g. Clear Everyday"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-qs-tint`} className={LABEL_CLASS}>
            Preview Tint
          </label>
          <select
            id={`${idPrefix}-qs-tint`}
            value={cfg.tint}
            onChange={(e) => onChange({ ...cfg, tint: e.target.value as LensTintType })}
            className={INPUT_CLASS}
          >
            {LENS_TINT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-qs-subtitle`} className={LABEL_CLASS}>
          Subtitle
        </label>
        <input
          id={`${idPrefix}-qs-subtitle`}
          type="text"
          value={cfg.subtitle}
          onChange={(e) => onChange({ ...cfg, subtitle: e.target.value })}
          placeholder="e.g. Crisp anti-reflective clarity"
          className={INPUT_CLASS}
        />
      </div>

      <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          checked={Boolean(cfg.showInQuickView)}
          onChange={(e) => onChange({ ...cfg, showInQuickView: e.target.checked })}
          className="rounded border-slate-300 text-[#054A50] focus:ring-[#054A50]"
        />
        Show in Quick View modal
      </label>

      <StringListEditor
        idPrefix={`${idPrefix}-qs-aliases`}
        label="Legacy Aliases (optional)"
        placeholder="e.g. Clear Prescription"
        values={cfg.aliases ?? []}
        onChange={(aliases) =>
          onChange({
            ...cfg,
            aliases: aliases.length > 0 ? aliases : undefined,
          })
        }
      />
    </div>
  );
}
