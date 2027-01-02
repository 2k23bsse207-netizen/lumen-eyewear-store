'use client';

import { useMemo, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  FRAME_COMPONENT_IDS,
  FRAME_COMPONENT_LABELS,
  FRAME_FINISHES,
  GRADIENT_DIRECTIONS,
  MATERIAL_PATTERN_TYPES,
  resolveComponentAppearance,
  type ComponentMaterialConfig,
  type ComponentMaterialsMap,
  type ExtractedPaletteColor,
  type FrameComponentId,
  type FrameFinish,
  type GlassesConfigInput,
  type GradientDirection,
  type MaterialPatternType,
  type ResolvedGlassesConfig,
} from '@/lib/eyewear3d/types';
import { renderPatternPreviewDataUrl } from '@/lib/eyewear3d/textures';

const PATTERN_LABELS: Record<MaterialPatternType, string> = {
  solid: 'Solid',
  tortoiseshell: 'Tortoise',
  marble: 'Marble',
  mottled: 'Mottled',
  gradient: 'Gradient',
  crystal: 'Crystal',
  'two-tone': 'Two-tone',
};

const FINISH_LABELS: Record<FrameFinish, string> = {
  gloss: 'Gloss',
  matte: 'Matte',
  metal: 'Metal',
};

const DIRECTION_LABELS: Record<GradientDirection, string> = {
  vertical: 'Top → Bottom',
  horizontal: 'Left → Right',
  diagonal: 'Diagonal',
};

const MIRROR_PARTNER: Partial<Record<FrameComponentId, FrameComponentId>> = {
  leftRim: 'rightRim',
  rightRim: 'leftRim',
  leftEndpiece: 'rightEndpiece',
  rightEndpiece: 'leftEndpiece',
  leftTemple: 'rightTemple',
  rightTemple: 'leftTemple',
  leftTempleTip: 'rightTempleTip',
  rightTempleTip: 'leftTempleTip',
};

interface MaterialComponentEditorProps {
  config: ResolvedGlassesConfig;
  onUpdateConfig: (
    patch: GlassesConfigInput,
    options?: { clearKeys?: Array<keyof GlassesConfigInput> }
  ) => void;
  disabled?: boolean;
}

export default function MaterialComponentEditor({
  config,
  onUpdateConfig,
  disabled = false,
}: MaterialComponentEditorProps) {
  const [selectedComponent, setSelectedComponent] = useState<FrameComponentId>('leftRim');
  const [newSwatchHex, setNewSwatchHex] = useState('#b5742b');

  const framePattern: MaterialPatternType = config.framePattern ?? 'solid';
  const secondaryHex = config.frameSecondaryColor ?? '#b5742b';
  const accentHex = config.frameAccentColor ?? '#26140c';
  const palette: ExtractedPaletteColor[] = config.materialPalette ?? [];
  const componentMap: ComponentMaterialsMap = config.componentMaterials ?? {};

  const activeAppearance = useMemo(
    () => resolveComponentAppearance(config, selectedComponent),
    [config, selectedComponent]
  );
  const activeOverride = componentMap[selectedComponent];
  const mirrorTarget = MIRROR_PARTNER[selectedComponent];

  const frameTilePreview = useMemo(() => {
    return renderPatternPreviewDataUrl(
      {
        pattern: framePattern,
        primaryColor: config.frameColor,
        secondaryColor: config.frameSecondaryColor,
        accentColor: config.frameAccentColor,
        gradientDirection: config.gradientDirection ?? 'vertical',
        scale: config.patternScale ?? 1,
        rotationDeg: config.patternRotationDeg ?? 0,
        useExtractedTexture: config.useExtractedFrameTexture ?? Boolean(config.framePatternPatchDataUrl),
        extractedPatchDataUrl: config.framePatternPatchDataUrl,
      },
      96
    );
  }, [
    framePattern,
    config.frameColor,
    config.frameSecondaryColor,
    config.frameAccentColor,
    config.gradientDirection,
    config.patternScale,
    config.patternRotationDeg,
    config.useExtractedFrameTexture,
    config.framePatternPatchDataUrl,
  ]);

  const componentTilePreview = useMemo(() => {
    return renderPatternPreviewDataUrl(
      {
        pattern: activeAppearance.pattern,
        primaryColor: activeAppearance.color,
        secondaryColor: activeAppearance.secondaryColor,
        accentColor: activeAppearance.accentColor,
        gradientDirection: activeAppearance.gradientDirection,
        scale: activeAppearance.patternScale,
        rotationDeg: activeAppearance.patternRotationDeg,
        useExtractedTexture: activeAppearance.useExtractedTexture,
        extractedPatchDataUrl: activeAppearance.extractedPatchDataUrl,
      },
      72
    );
  }, [activeAppearance]);

  const patchComponent = (
    component: FrameComponentId,
    patch: ComponentMaterialConfig
  ) => {
    if (disabled) return;
    const nextMap: ComponentMaterialsMap = {
      ...componentMap,
      [component]: {
        ...(componentMap[component] ?? {}),
        ...patch,
      },
    };
    onUpdateConfig({ componentMaterials: nextMap });
  };

  const resetComponent = (component: FrameComponentId) => {
    if (disabled) return;
    const nextMap: ComponentMaterialsMap = { ...componentMap };
    delete nextMap[component];
    if (Object.keys(nextMap).length === 0) {
      onUpdateConfig({}, { clearKeys: ['componentMaterials'] });
    } else {
      onUpdateConfig({ componentMaterials: nextMap });
    }
  };

  const mirrorToOppositeSide = () => {
    if (disabled || !mirrorTarget) return;
    const copy: ComponentMaterialConfig = activeOverride
      ? { ...activeOverride }
      : {
          color: activeAppearance.color,
          finish: activeAppearance.finish,
          pattern: activeAppearance.pattern,
          roughness: activeAppearance.roughness,
          metalness: activeAppearance.metalness,
          transparency: activeAppearance.transparency,
          visible: activeAppearance.visible,
        };
    patchComponent(mirrorTarget, copy);
  };

  const resetAllMaterials = () => {
    if (disabled) return;
    onUpdateConfig(
      {
        framePattern: 'solid',
        frameTransparency: 0,
      },
      {
        clearKeys: [
          'frameSecondaryColor',
          'frameAccentColor',
          'frameRoughness',
          'frameMetalness',
          'patternScale',
          'patternRotationDeg',
          'gradientDirection',
          'framePatternPatchDataUrl',
          'useExtractedFrameTexture',
          'componentMaterials',
        ],
      }
    );
  };

  const updatePaletteEntry = (index: number, hex: string) => {
    if (disabled) return;
    const next = palette.map((entry, i) => (i === index ? { ...entry, hex } : entry));
    onUpdateConfig({ materialPalette: next });
  };

  const removePaletteEntry = (index: number) => {
    if (disabled) return;
    const next = palette.filter((_, i) => i !== index);
    if (next.length === 0) {
      onUpdateConfig({}, { clearKeys: ['materialPalette'] });
    } else {
      onUpdateConfig({ materialPalette: next });
    }
  };

  const addPaletteEntry = () => {
    if (disabled || palette.length >= 8) return;
    onUpdateConfig({
      materialPalette: [
        ...palette,
        { hex: newSwatchHex, weight: 0.1, role: 'accent' },
      ],
    });
  };

  const overriddenCount = Object.keys(componentMap).length;
  const hasFramePattern = framePattern !== 'solid';
  const showDirectionControl =
    framePattern === 'gradient' || framePattern === 'two-tone';

  return (
    <div className="space-y-4 rounded-2xl border border-[#D4E4E7] bg-white p-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EEF3F4] pb-3">
        <div>
          <h4 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-[0.06em] text-[#054A50]">
            <Palette className="h-3.5 w-3.5" />
            Multi-Color, Pattern & Component Materials
          </h4>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
            Configure frame patterns, palette swatches, extracted photo textures, and independent PBR finishes per component.
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={resetAllMaterials}
          className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3E3] bg-[#FAFCFC] px-2.5 py-1 text-[10.5px] font-semibold text-slate-600 transition-colors hover:border-[#054A50] hover:text-[#054A50] disabled:opacity-50"
        >
          <RotateCcw className="h-3 w-3" />
          Reset materials
        </button>
      </div>

      {/* Extracted / Editable Colour Palette */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[#0B1F22]">
            Colour Palette ({palette.length})
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="color"
              value={newSwatchHex}
              disabled={disabled}
              aria-label="New palette colour"
              onChange={(e) => setNewSwatchHex(e.target.value)}
              className="h-5 w-6 cursor-pointer rounded border border-[#DCE3E3] bg-transparent p-0"
            />
            <button
              type="button"
              disabled={disabled || palette.length >= 8}
              onClick={addPaletteEntry}
              className="inline-flex items-center gap-1 rounded-md border border-[#DCE3E3] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#054A50] hover:bg-[#EDF5F6] disabled:opacity-40"
            >
              <Plus className="h-3 w-3" />
              Add
            </button>
          </div>
        </div>
        {palette.length === 0 ? (
          <p className="text-[10.5px] text-slate-400">
            Analyze reference photos above or click Add to build a multi-tone palette.
          </p>
        ) : (
          <div className="space-y-1.5">
            {palette.map((entry, idx) => (
              <div
                key={`${idx}-${entry.role ?? 'swatch'}`}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E8EEEF] bg-[#FBFDFD] px-2.5 py-1.5"
              >
                <input
                  type="color"
                  value={entry.hex}
                  disabled={disabled}
                  aria-label={`Palette colour ${idx + 1}`}
                  onChange={(e) => updatePaletteEntry(idx, e.target.value)}
                  className="h-6 w-7 cursor-pointer rounded border border-black/10 bg-transparent p-0"
                />
                <span className="font-mono text-[10.5px] font-semibold uppercase text-[#0B1F22]">
                  {entry.hex}
                </span>
                <span className="text-[10px] capitalize text-slate-400">
                  {entry.role ?? 'tone'} · {Math.round(entry.weight * 100)}%
                </span>
                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onUpdateConfig({ frameColor: entry.hex })}
                    className="rounded border border-[#DCE3E3] bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:border-[#054A50] hover:text-[#054A50]"
                    title="Set as primary frame colour"
                  >
                    1st
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onUpdateConfig({ frameSecondaryColor: entry.hex })}
                    className="rounded border border-[#DCE3E3] bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:border-[#054A50] hover:text-[#054A50]"
                    title="Set as secondary pattern colour"
                  >
                    2nd
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => patchComponent(selectedComponent, { color: entry.hex })}
                    className="rounded border border-[#DCE3E3] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#054A50] hover:bg-[#EDF5F6]"
                    title={`Apply to ${FRAME_COMPONENT_LABELS[selectedComponent]}`}
                  >
                    Part
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Remove palette colour ${entry.hex}`}
                    onClick={() => removePaletteEntry(idx)}
                    className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Frame Pattern & Texture Controls */}
      <div className="space-y-3 border-t border-[#EEF3F4] pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#0B1F22]">
            Frame Pattern & Texture Map
          </span>
          {config.framePatternPatchDataUrl && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10.5px] font-medium text-[#054A50]">
              <input
                type="checkbox"
                checked={config.useExtractedFrameTexture ?? true}
                disabled={disabled}
                onChange={(e) =>
                  onUpdateConfig({ useExtractedFrameTexture: e.target.checked })
                }
                className="accent-[#054A50]"
              />
              Use photo patch
            </label>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1 sm:grid-cols-7">
          {MATERIAL_PATTERN_TYPES.map((pat) => {
            const active = framePattern === pat;
            return (
              <button
                key={pat}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() =>
                  onUpdateConfig({
                    framePattern: pat,
                    ...(pat !== 'solid' && !config.frameSecondaryColor
                      ? { frameSecondaryColor: secondaryHex }
                      : {}),
                  })
                }
                className={`rounded-lg border px-1.5 py-1.5 text-[10px] font-semibold transition-colors disabled:opacity-50 ${
                  active
                    ? 'border-[#054A50] bg-[#054A50] text-white'
                    : 'border-[#DCE3E3] bg-white text-slate-600 hover:border-[#054A50]/60'
                }`}
              >
                {PATTERN_LABELS[pat]}
              </button>
            );
          })}
        </div>

        {hasFramePattern && (
          <div className="flex flex-col gap-3 rounded-xl border border-[#E2ECEE] bg-[#F8FCFC] p-3 sm:flex-row">
            {frameTilePreview && (
              <div className="shrink-0 space-y-1">
                <img
                  src={frameTilePreview}
                  alt={`${framePattern} texture tile preview`}
                  className="h-20 w-20 rounded-lg border border-[#CFE1E4] object-cover"
                />
                <p className="text-center text-[9.5px] font-medium text-slate-500">
                  {config.useExtractedFrameTexture && config.framePatternPatchDataUrl
                    ? 'Photo tile'
                    : 'Procedural'}
                </p>
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-[10.5px] font-medium text-slate-600">
                  <input
                    type="color"
                    value={config.frameColor}
                    disabled={disabled}
                    onChange={(e) => onUpdateConfig({ frameColor: e.target.value })}
                    className="h-5 w-6 cursor-pointer rounded border border-black/10 p-0"
                  />
                  Primary
                </label>
                <label className="flex items-center gap-1.5 text-[10.5px] font-medium text-slate-600">
                  <input
                    type="color"
                    value={secondaryHex}
                    disabled={disabled}
                    onChange={(e) => onUpdateConfig({ frameSecondaryColor: e.target.value })}
                    className="h-5 w-6 cursor-pointer rounded border border-black/10 p-0"
                  />
                  Secondary
                </label>
                <label className="flex items-center gap-1.5 text-[10.5px] font-medium text-slate-600">
                  <input
                    type="color"
                    value={accentHex}
                    disabled={disabled}
                    onChange={(e) => onUpdateConfig({ frameAccentColor: e.target.value })}
                    className="h-5 w-6 cursor-pointer rounded border border-black/10 p-0"
                  />
                  Accent
                </label>
              </div>

              {showDirectionControl && (
                <div className="flex flex-wrap gap-1">
                  {GRADIENT_DIRECTIONS.map((dir) => {
                    const active = (config.gradientDirection ?? 'vertical') === dir;
                    return (
                      <button
                        key={dir}
                        type="button"
                        disabled={disabled}
                        onClick={() => onUpdateConfig({ gradientDirection: dir })}
                        className={`rounded-md border px-2 py-1 text-[10px] font-semibold ${
                          active
                            ? 'border-[#054A50] bg-[#E3F2F6] text-[#054A50]'
                            : 'border-[#DCE3E3] bg-white text-slate-600'
                        }`}
                      >
                        {DIRECTION_LABELS[dir]}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block space-y-0.5 text-[10.5px] font-medium text-slate-600">
                  <span className="flex justify-between">
                    <span>Pattern scale</span>
                    <span className="tabular-nums text-[#054A50]">
                      {(config.patternScale ?? 1).toFixed(2)}×
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.25}
                    max={4}
                    step={0.05}
                    value={config.patternScale ?? 1}
                    disabled={disabled}
                    onChange={(e) =>
                      onUpdateConfig({ patternScale: Number(e.target.value) })
                    }
                    className="h-1.5 w-full accent-[#054A50]"
                  />
                </label>
                <label className="block space-y-0.5 text-[10.5px] font-medium text-slate-600">
                  <span className="flex justify-between">
                    <span>Rotation</span>
                    <span className="tabular-nums text-[#054A50]">
                      {Math.round(config.patternRotationDeg ?? 0)}°
                    </span>
                  </span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={config.patternRotationDeg ?? 0}
                    disabled={disabled}
                    onChange={(e) =>
                      onUpdateConfig({ patternRotationDeg: Number(e.target.value) })
                    }
                    className="h-1.5 w-full accent-[#054A50]"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Frame PBR roughness / metalness fine-tuning */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block space-y-0.5 text-[10.5px] font-medium text-slate-600">
            <span className="flex justify-between">
              <span>Frame roughness</span>
              <span className="tabular-nums text-[#054A50]">
                {(
                  config.frameRoughness ??
                  resolveComponentAppearance(config, 'bridge').roughness
                ).toFixed(2)}
              </span>
            </span>
            <input
              type="range"
              min={0.02}
              max={1}
              step={0.02}
              value={
                config.frameRoughness ??
                resolveComponentAppearance(config, 'bridge').roughness
              }
              disabled={disabled}
              onChange={(e) =>
                onUpdateConfig({ frameRoughness: Number(e.target.value) })
              }
              className="h-1.5 w-full accent-[#054A50]"
            />
          </label>
          <label className="block space-y-0.5 text-[10.5px] font-medium text-slate-600">
            <span className="flex justify-between">
              <span>Frame metalness</span>
              <span className="tabular-nums text-[#054A50]">
                {(
                  config.frameMetalness ??
                  resolveComponentAppearance(config, 'bridge').metalness
                ).toFixed(2)}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={
                config.frameMetalness ??
                resolveComponentAppearance(config, 'bridge').metalness
              }
              disabled={disabled}
              onChange={(e) =>
                onUpdateConfig({ frameMetalness: Number(e.target.value) })
              }
              className="h-1.5 w-full accent-[#054A50]"
            />
          </label>
        </div>
      </div>

      {/* Component-Specific Material Inspector */}
      <div className="space-y-3 border-t border-[#EEF3F4] pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0B1F22]">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#054A50]" />
            Component Inspector
            {overriddenCount > 0 && (
              <span className="text-[10px] font-medium text-slate-400">
                · {overriddenCount} customized
              </span>
            )}
          </span>
        </div>

        {/* Component picker grid */}
        <div className="flex flex-wrap gap-1">
          {FRAME_COMPONENT_IDS.map((compId) => {
            const active = selectedComponent === compId;
            const ovr = componentMap[compId];
            const hidden = ovr?.visible === false;
            return (
              <button
                key={compId}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => setSelectedComponent(compId)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors disabled:opacity-50 ${
                  active
                    ? 'border-[#054A50] bg-[#054A50] text-white'
                    : ovr
                      ? 'border-[#89BCC3] bg-[#EDF6F8] text-[#054A50]'
                      : 'border-[#DCE3E3] bg-white text-slate-600 hover:border-[#054A50]/50'
                } ${hidden ? 'line-through opacity-70' : ''}`}
              >
                {FRAME_COMPONENT_LABELS[compId]}
              </button>
            );
          })}
        </div>

        {/* Selected Component Controls */}
        <div className="space-y-3 rounded-xl border border-[#DCE8EA] bg-[#F8FCFC] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {componentTilePreview ? (
                <img
                  src={componentTilePreview}
                  alt={`${FRAME_COMPONENT_LABELS[selectedComponent]} pattern preview`}
                  className="h-7 w-7 rounded border border-black/15 object-cover"
                />
              ) : (
                <span
                  className="h-6 w-6 rounded border border-black/15"
                  style={{ backgroundColor: activeAppearance.color }}
                />
              )}
              <div>
                <p className="text-[11.5px] font-semibold text-[#0B1F22]">
                  {FRAME_COMPONENT_LABELS[selectedComponent]}
                </p>
                <p className="text-[10px] text-slate-500">
                  {activeAppearance.isOverridden ? 'Custom override' : 'Inherited default'} ·{' '}
                  {PATTERN_LABELS[activeAppearance.pattern]} · {FINISH_LABELS[activeAppearance.finish]}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  patchComponent(selectedComponent, {
                    visible: !activeAppearance.visible,
                  })
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#DCE3E3] bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:border-[#054A50]"
                title={activeAppearance.visible ? 'Hide component' : 'Show component'}
              >
                {activeAppearance.visible ? (
                  <>
                    <Eye className="h-3 w-3 text-[#054A50]" />
                    Visible
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3 w-3 text-slate-400" />
                    Hidden
                  </>
                )}
              </button>
              {mirrorTarget && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={mirrorToOppositeSide}
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCE3E3] bg-white px-2 py-1 text-[10px] font-semibold text-[#054A50] hover:bg-[#EDF5F6]"
                  title={`Copy appearance to ${FRAME_COMPONENT_LABELS[mirrorTarget]}`}
                >
                  <Copy className="h-3 w-3" />
                  Mirror
                </button>
              )}
              {activeAppearance.isOverridden && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => resetComponent(selectedComponent)}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {FRAME_FINISHES.map((fin) => (
              <button
                key={fin}
                type="button"
                disabled={disabled}
                aria-pressed={activeAppearance.finish === fin}
                onClick={() => patchComponent(selectedComponent, { finish: fin })}
                className={`rounded-md border px-2 py-1 text-[10.5px] font-semibold ${
                  activeAppearance.finish === fin
                    ? 'border-[#054A50] bg-[#E3F2F6] text-[#054A50]'
                    : 'border-[#DCE3E3] bg-white text-slate-600'
                }`}
              >
                {FINISH_LABELS[fin]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-[10.5px] font-medium text-slate-600">
              <input
                type="color"
                value={activeAppearance.color}
                disabled={disabled}
                onChange={(e) =>
                  patchComponent(selectedComponent, { color: e.target.value })
                }
                className="h-5 w-6 cursor-pointer rounded border border-black/10 p-0"
              />
              Colour
            </label>
            <label className="flex items-center gap-1.5 text-[10.5px] font-medium text-slate-600">
              <input
                type="color"
                value={activeAppearance.secondaryColor ?? secondaryHex}
                disabled={disabled}
                onChange={(e) =>
                  patchComponent(selectedComponent, {
                    secondaryColor: e.target.value,
                  })
                }
                className="h-5 w-6 cursor-pointer rounded border border-black/10 p-0"
              />
              Secondary
            </label>
            <select
              value={activeAppearance.pattern}
              disabled={disabled}
              aria-label={`${FRAME_COMPONENT_LABELS[selectedComponent]} pattern`}
              onChange={(e) =>
                patchComponent(selectedComponent, {
                  pattern: e.target.value as MaterialPatternType,
                })
              }
              className="ml-auto rounded-md border border-[#DCE3E3] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#0B1F22] focus:border-[#054A50] focus:outline-none"
            >
              {MATERIAL_PATTERN_TYPES.map((pat) => (
                <option key={pat} value={pat}>
                  {PATTERN_LABELS[pat]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="block space-y-0.5 text-[10px] font-medium text-slate-600">
              <span className="flex justify-between">
                <span>Roughness</span>
                <span className="tabular-nums text-[#054A50]">
                  {activeAppearance.roughness.toFixed(2)}
                </span>
              </span>
              <input
                type="range"
                min={0.02}
                max={1}
                step={0.02}
                value={activeAppearance.roughness}
                disabled={disabled}
                onChange={(e) =>
                  patchComponent(selectedComponent, {
                    roughness: Number(e.target.value),
                  })
                }
                className="h-1.5 w-full accent-[#054A50]"
              />
            </label>
            <label className="block space-y-0.5 text-[10px] font-medium text-slate-600">
              <span className="flex justify-between">
                <span>Metalness</span>
                <span className="tabular-nums text-[#054A50]">
                  {activeAppearance.metalness.toFixed(2)}
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={activeAppearance.metalness}
                disabled={disabled}
                onChange={(e) =>
                  patchComponent(selectedComponent, {
                    metalness: Number(e.target.value),
                  })
                }
                className="h-1.5 w-full accent-[#054A50]"
              />
            </label>
            <label className="block space-y-0.5 text-[10px] font-medium text-slate-600">
              <span className="flex justify-between">
                <span>Transparency</span>
                <span className="tabular-nums text-[#054A50]">
                  {Math.round(activeAppearance.transparency * 100)}%
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={activeAppearance.transparency}
                disabled={disabled}
                onChange={(e) =>
                  patchComponent(selectedComponent, {
                    transparency: Number(e.target.value),
                  })
                }
                className="h-1.5 w-full accent-[#054A50]"
              />
            </label>
          </div>

          {activeAppearance.extractedPatchDataUrl && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10.5px] font-medium text-[#054A50]">
              <input
                type="checkbox"
                checked={activeAppearance.useExtractedTexture}
                disabled={disabled}
                onChange={(e) =>
                  patchComponent(selectedComponent, {
                    useExtractedTexture: e.target.checked,
                  })
                }
                className="accent-[#054A50]"
              />
              Use extracted photo texture for {FRAME_COMPONENT_LABELS[selectedComponent]}
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
