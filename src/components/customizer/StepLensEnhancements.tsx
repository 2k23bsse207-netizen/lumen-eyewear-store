'use client';

import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Layers,
  Shield,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  formatOptionAddPrice,
  getCoatingConfig,
  getLensIndexConfig,
  getLensTypeConfig,
  getRecommendedHighIndexCode,
  safeHexColor,
  type ProductCustomizationOption,
} from '@/lib/productCustomizationShared';
import { PrescriptionData } from '@/types/eyewear';

interface StepLensEnhancementsProps {
  lensTypeOptions: ProductCustomizationOption[];
  compatibleIndexes: ProductCustomizationOption[];
  compatibleCoatings: ProductCustomizationOption[];
  polarizationOption: ProductCustomizationOption | null;
  prescription: PrescriptionData;
  selectedLensTypeCode: string;
  selectedTintColor: string;
  isPolarized: boolean;
  selectedIndexCode: string;
  selectedCoatingCode: string;
  onSelectLensType: (typeCode: string) => void;
  onSelectTintColor: (colorLabel: string) => void;
  onTogglePolarized: (polarized: boolean) => void;
  onSelectIndex: (indexCode: string) => void;
  onSelectCoating: (coatingCode: string) => void;
  onContinue: () => void;
  recommendedLensTypeCodes?: string[];
  recommendedIndexCodes?: string[];
  recommendedCoatingCodes?: string[];
}

export function StepLensEnhancements({
  lensTypeOptions,
  compatibleIndexes,
  compatibleCoatings,
  polarizationOption,
  prescription,
  selectedLensTypeCode,
  selectedTintColor,
  isPolarized,
  selectedIndexCode,
  selectedCoatingCode,
  onSelectLensType,
  onSelectTintColor,
  onTogglePolarized,
  onSelectIndex,
  onSelectCoating,
  onContinue,
  recommendedLensTypeCodes = [],
  recommendedIndexCodes = [],
  recommendedCoatingCodes = [],
}: StepLensEnhancementsProps) {
  const recommendedLensTypeSet = new Set(recommendedLensTypeCodes);
  const recommendedIndexSet = new Set(recommendedIndexCodes);
  const recommendedCoatingSet = new Set(recommendedCoatingCodes);
  const [subStep, setSubStep] = useState<'type' | 'index' | 'coating'>('type');

  const activeLensType =
    lensTypeOptions.find((t) => t.code === selectedLensTypeCode) ??
    lensTypeOptions[0] ??
    null;
  const activeLensTypeCfg = activeLensType ? getLensTypeConfig(activeLensType) : null;
  const recommendedIndex = getRecommendedHighIndexCode(prescription, compatibleIndexes);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-2 bg-[#F4F7F8] p-1 rounded-xl border border-gray-200">
        {[
          { id: 'type' as const, label: '1. Lens Type' },
          { id: 'index' as const, label: '2. Material & Index' },
          { id: 'coating' as const, label: '3. Coatings' },
        ].map((tab) => {
          const active = subStep === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubStep(tab.id)}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer truncate ${
                active
                  ? 'bg-white text-[#054A50] shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {subStep === 'type' && (
        <div className="space-y-3.5">
          <div className="text-center">
            <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
              What type of lens do you need?
            </h2>
            <p className="text-xs text-gray-600 mt-1">
              Choose clear everyday optics, blue-light defense, photochromic Transitions®, or polarized sun tints.
            </p>
          </div>

          <div className="space-y-3">
            {lensTypeOptions.map((opt) => {
              const cfg = getLensTypeConfig(opt);
              const active = selectedLensTypeCode === opt.code;
              const showPolarization = Boolean(cfg.allowsPolarized && polarizationOption);
              const hasTintChoices = Boolean(cfg.tintChoices && cfg.tintChoices.length > 0);
              return (
                <div
                  key={opt.code}
                  className={`rounded-xl border transition-all ${
                    active
                      ? 'border-[#054A50] bg-[#E3F2F6]/30 ring-1 ring-[#054A50]'
                      : 'border-gray-200 bg-white hover:border-gray-400'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectLensType(opt.code)}
                    className="w-full p-4 text-left flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {opt.badge && (
                          <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10px] font-bold uppercase tracking-wider">
                            {opt.badge}
                          </span>
                        )}
                        {recommendedLensTypeSet.has(opt.code) && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold uppercase tracking-wider">
                            Recommended
                          </span>
                        )}
                        <span className="font-bold text-sm text-gray-950">
                          {opt.name}
                        </span>
                      </div>

                      {cfg.highlightNote && (
                        <p className="text-[11px] font-semibold text-[#054A50] flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          <span>{cfg.highlightNote}</span>
                        </p>
                      )}

                      <p className="text-xs text-gray-600 leading-relaxed">
                        {opt.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-gray-950 tabular-nums">
                        {formatOptionAddPrice(opt.priceAdd)}
                      </span>
                      {active ? (
                        <ChevronUp className="w-4 h-4 text-[#054A50]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-gray-400" />
                      )}
                    </div>
                  </button>

                  {active && (hasTintChoices || showPolarization) && (
                    <div className="px-4 pb-4 pt-3 border-t border-gray-200/80 space-y-3">
                      {hasTintChoices && cfg.tintChoices && (
                        <div>
                          <span className="block text-[11px] font-bold uppercase tracking-wider text-gray-700 mb-2">
                            Select Tint Shade:{' '}
                            <strong className="text-gray-950">{selectedTintColor}</strong>
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {cfg.tintChoices.map((shade) => {
                              const picked = selectedTintColor === shade.label;
                              return (
                                <button
                                  key={shade.id}
                                  type="button"
                                  onClick={() => onSelectTintColor(shade.label)}
                                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer ${
                                    picked
                                      ? 'border-[#054A50] bg-white text-[#054A50] font-bold shadow-xs'
                                      : 'border-gray-300 bg-white/80 text-gray-700 hover:border-gray-500'
                                  }`}
                                >
                                  <span
                                    className="w-3.5 h-3.5 rounded-full border border-black/15"
                                    style={{ backgroundColor: safeHexColor(shade.hex) }}
                                  />
                                  <span>{shade.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {showPolarization && polarizationOption && (
                        <label className="flex items-center justify-between gap-3 rounded-xl border border-[#054A50]/30 bg-white p-3 cursor-pointer">
                          <div className="flex items-start gap-2.5">
                            <Sun className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
                            <div>
                              <p className="text-xs font-bold text-gray-950">
                                {polarizationOption.name}
                              </p>
                              <p className="text-[11px] text-gray-600">
                                {polarizationOption.description}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-bold text-[#054A50] tabular-nums">
                              {formatOptionAddPrice(polarizationOption.priceAdd)}
                            </span>
                            <input
                              type="checkbox"
                              checked={isPolarized}
                              onChange={(e) => onTogglePolarized(e.target.checked)}
                              className="w-4 h-4 rounded border-gray-300 text-[#054A50] focus:ring-[#054A50]"
                            />
                          </div>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setSubStep('index')}
            className="w-full h-12 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
          >
            <span>Continue to Lens Index</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {subStep === 'index' && (
        <div className="space-y-4">
          <div className="text-center">
            <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
              Select a lens index
            </h2>
            <p className="text-xs text-gray-600 mt-1">
              Compatible options for{' '}
              <strong className="text-gray-900">{activeLensType?.name ?? 'selected lens'}</strong>. Higher index means thinner, lighter lenses.
            </p>
          </div>

          {compatibleIndexes.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              No lens index options are compatible with your current selection. Please choose another lens type or usage.
            </div>
          ) : (
            <div className="space-y-3">
              {compatibleIndexes.map((idx) => {
                const cfg = getLensIndexConfig(idx);
                const active = selectedIndexCode === idx.code;
                const isOpticianPick = recommendedIndex === idx.code;
                return (
                  <button
                    key={idx.code}
                    type="button"
                    onClick={() => onSelectIndex(idx.code)}
                    className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
                      active
                        ? 'border-[#054A50] bg-[#E3F2F6]/35 ring-1 ring-[#054A50]'
                        : 'border-gray-200 bg-white hover:border-gray-400'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Layers className="w-4 h-4 text-[#054A50]" />
                        <span className="font-bold text-sm text-gray-950">{idx.name}</span>
                        {idx.badge && (
                          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase tracking-wider">
                            {idx.badge}
                          </span>
                        )}
                        {recommendedIndexSet.has(idx.code) && (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold uppercase tracking-wider">
                            Recommended
                          </span>
                        )}
                        {isOpticianPick && (
                          <span className="px-2 py-0.5 rounded bg-[#E3F2F6] text-[#054A50] text-[10px] font-bold uppercase tracking-wider">
                            Optician Pick
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-600">{idx.description}</p>
                      <p className="text-[11px] font-medium text-gray-500">
                        • {cfg.thicknessNote} ({cfg.recommendedSphRange})
                      </p>
                    </div>

                    <span className="text-xs font-bold text-gray-950 tabular-nums shrink-0">
                      {formatOptionAddPrice(idx.priceAdd)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubStep('type')}
              className="px-5 h-12 rounded-full border border-gray-300 bg-white text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              disabled={compatibleIndexes.length === 0}
              onClick={() => setSubStep('coating')}
              className="flex-1 h-12 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
            >
              <span>Continue to Coatings</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {subStep === 'coating' && (
        <div className="space-y-4">
          <div className="text-center">
            <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
              Add a protective coating to your lenses
            </h2>
            <p className="text-xs text-gray-600 mt-1">
              {activeLensTypeCfg?.forcesIdGuardCoating
                ? `The ${activeLensType?.name ?? 'selected'} lens comes with enhanced anti-reflective protection.`
                : 'Upgrade durability, smudge resistance, and nighttime anti-glare clarity.'}
            </p>
          </div>

          {compatibleCoatings.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              No protective coatings are compatible with your current selection. Please adjust your lens type or index.
            </div>
          ) : (
            <div className="space-y-3">
              {compatibleCoatings.map((coat) => {
                const cfg = getCoatingConfig(coat);
                const active = selectedCoatingCode === coat.code;
                return (
                  <button
                    key={coat.code}
                    type="button"
                    onClick={() => onSelectCoating(coat.code)}
                    className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
                      active
                        ? 'border-[#054A50] bg-[#E3F2F6]/35 ring-1 ring-[#054A50]'
                        : 'border-gray-200 bg-white hover:border-gray-400'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Shield className="w-4 h-4 text-[#054A50]" />
                        <span className="font-bold text-sm text-gray-950">{coat.name}</span>
                        {coat.badge && (
                          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase tracking-wider">
                            {coat.badge}
                          </span>
                        )}
                        {recommendedCoatingSet.has(coat.code) && (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold uppercase tracking-wider">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-600">{coat.description}</p>
                      {cfg.bullets.length > 0 && (
                        <ul className="space-y-0.5 text-[11px] text-gray-600">
                          {cfg.bullets.map((b) => (
                            <li key={b} className="flex items-center gap-1.5">
                              <Check className="w-3 h-3 text-[#054A50] shrink-0" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <span className="text-xs font-bold text-gray-950 tabular-nums shrink-0">
                      {formatOptionAddPrice(coat.priceAdd)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubStep('index')}
              className="px-5 h-12 rounded-full border border-gray-300 bg-white text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              disabled={compatibleCoatings.length === 0}
              onClick={onContinue}
              className="flex-1 h-12 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
            >
              <span>Continue to Add-Ons &amp; Review</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
