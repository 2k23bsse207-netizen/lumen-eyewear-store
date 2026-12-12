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
  getCompatibleCoatings,
  getCompatibleIndexes,
  getRecommendedHighIndex,
  LENS_TYPE_OPTIONS,
} from '../../lib/lensConfig';
import {
  CoatingId,
  LensIndexId,
  LensTypeId,
  LensUsageId,
  PrescriptionData,
} from '../../types/eyewear';

interface StepLensEnhancementsProps {
  usageId: LensUsageId;
  prescription: PrescriptionData;
  selectedLensTypeId: LensTypeId;
  selectedTintColor: string;
  isPolarized: boolean;
  selectedIndexId: LensIndexId;
  selectedCoatingId: CoatingId;
  onSelectLensType: (typeId: LensTypeId) => void;
  onSelectTintColor: (colorLabel: string) => void;
  onTogglePolarized: (polarized: boolean) => void;
  onSelectIndex: (indexId: LensIndexId) => void;
  onSelectCoating: (coatingId: CoatingId) => void;
  onContinue: () => void;
}

export function StepLensEnhancements({
  usageId,
  prescription,
  selectedLensTypeId,
  selectedTintColor,
  isPolarized,
  selectedIndexId,
  selectedCoatingId,
  onSelectLensType,
  onSelectTintColor,
  onTogglePolarized,
  onSelectIndex,
  onSelectCoating,
  onContinue,
}: StepLensEnhancementsProps) {
  const [subStep, setSubStep] = useState<'type' | 'index' | 'coating'>('type');

  const activeLensType = LENS_TYPE_OPTIONS.find((t) => t.id === selectedLensTypeId)!;
  const compatibleIndexes = getCompatibleIndexes(selectedLensTypeId, usageId);
  const compatibleCoatings = getCompatibleCoatings(selectedLensTypeId);
  const recommendedIndex = getRecommendedHighIndex(prescription);

  return (
    <div className="space-y-6">
      {/* Sub-step Quick Tabs inside Lens Stage */}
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

      {/* Sub-stage A: Lens Type */}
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
            {LENS_TYPE_OPTIONS.map((opt) => {
              const active = selectedLensTypeId === opt.id;
              return (
                <div
                  key={opt.id}
                  className={`rounded-xl border transition-all ${
                    active
                      ? 'border-[#054A50] bg-[#E3F2F6]/30 ring-1 ring-[#054A50]'
                      : 'border-gray-200 bg-white hover:border-gray-400'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectLensType(opt.id)}
                    className="w-full p-4 text-left flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {opt.badge && (
                          <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10px] font-bold uppercase tracking-wider">
                            {opt.badge}
                          </span>
                        )}
                        <span className="font-bold text-sm text-gray-950">
                          {opt.title}
                        </span>
                      </div>

                      {opt.highlightNote && (
                        <p className="text-[11px] font-semibold text-[#054A50] flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          <span>{opt.highlightNote}</span>
                        </p>
                      )}

                      <p className="text-xs text-gray-600 leading-relaxed">
                        {opt.subtitle}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-gray-950 tabular-nums">
                        {opt.priceAdd === 0 ? 'Included' : `+$${opt.priceAdd.toFixed(2)}`}
                      </span>
                      {active ? (
                        <ChevronUp className="w-4 h-4 text-[#054A50]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-gray-400" />
                      )}
                    </div>
                  </button>

                  {/* Sub-options when active (Tint swatches / Polarized upgrade) */}
                  {active && (opt.tintChoices || opt.allowsPolarized) && (
                    <div className="px-4 pb-4 pt-3 border-t border-gray-200/80 space-y-3">
                      {opt.tintChoices && (
                        <div>
                          <span className="block text-[11px] font-bold uppercase tracking-wider text-gray-700 mb-2">
                            Select Tint Shade: <strong className="text-gray-950">{selectedTintColor}</strong>
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {opt.tintChoices.map((shade) => {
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
                                    style={{ backgroundColor: shade.hex }}
                                  />
                                  <span>{shade.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {opt.allowsPolarized && (
                        <label className="flex items-center justify-between gap-3 rounded-xl border border-[#054A50]/30 bg-white p-3 cursor-pointer">
                          <div className="flex items-start gap-2.5">
                            <Sun className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
                            <div>
                              <p className="text-xs font-bold text-gray-950">
                                Upgrade to Polarized Lenses
                              </p>
                              <p className="text-[11px] text-gray-600">
                                Eliminates blinding road, water &amp; snow glare with crisp outdoor contrast.
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-bold text-[#054A50] tabular-nums">
                              +${(opt.polarizedUpcharge || 8).toFixed(2)}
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

      {/* Sub-stage B: Lens Index / Thickness matching screenshot 7d24cd81 */}
      {subStep === 'index' && (
        <div className="space-y-4">
          <div className="text-center">
            <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
              Select a lens index
            </h2>
            <p className="text-xs text-gray-600 mt-1">
              Compatible options for <strong className="text-gray-900">{activeLensType.title}</strong>. Higher index means thinner, lighter lenses.
            </p>
          </div>

          <div className="space-y-3">
            {compatibleIndexes.map((idx) => {
              const active = selectedIndexId === idx.id;
              const isOpticianPick = recommendedIndex === idx.id;
              return (
                <button
                  key={idx.id}
                  type="button"
                  onClick={() => onSelectIndex(idx.id)}
                  className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
                    active
                      ? 'border-[#054A50] bg-[#E3F2F6]/35 ring-1 ring-[#054A50]'
                      : 'border-gray-200 bg-white hover:border-gray-400'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Layers className="w-4 h-4 text-[#054A50]" />
                      <span className="font-bold text-sm text-gray-950">{idx.title}</span>
                      {isOpticianPick && (
                        <span className="px-2 py-0.5 rounded bg-[#E3F2F6] text-[#054A50] text-[10px] font-bold uppercase tracking-wider">
                          Optician Pick
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-600">{idx.subtitle}</p>
                    <p className="text-[11px] font-medium text-gray-500">
                      • {idx.thicknessNote} ({idx.recommendedSphRange})
                    </p>
                  </div>

                  <span className="text-xs font-bold text-gray-950 tabular-nums shrink-0">
                    {idx.priceAdd === 0 ? 'Included' : `+$${idx.priceAdd.toFixed(2)}`}
                  </span>
                </button>
              );
            })}
          </div>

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
              onClick={() => setSubStep('coating')}
              className="flex-1 h-12 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
            >
              <span>Continue to Coatings</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Sub-stage C: Protective Coatings matching screenshot 9c153d7d */}
      {subStep === 'coating' && (
        <div className="space-y-4">
          <div className="text-center">
            <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
              Add a protective coating to your lenses
            </h2>
            <p className="text-xs text-gray-600 mt-1">
              {selectedLensTypeId === 'id-guard'
                ? 'The Lumen ID Guard™ lens automatically comes with enhanced anti-reflective protection.'
                : 'Upgrade durability, smudge resistance, and nighttime anti-glare clarity.'}
            </p>
          </div>

          <div className="space-y-3">
            {compatibleCoatings.map((coat) => {
              const active = selectedCoatingId === coat.id;
              return (
                <button
                  key={coat.id}
                  type="button"
                  onClick={() => onSelectCoating(coat.id)}
                  className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
                    active
                      ? 'border-[#054A50] bg-[#E3F2F6]/35 ring-1 ring-[#054A50]'
                      : 'border-gray-200 bg-white hover:border-gray-400'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Shield className="w-4 h-4 text-[#054A50]" />
                      <span className="font-bold text-sm text-gray-950">{coat.title}</span>
                      {coat.badge && (
                        <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase tracking-wider">
                          {coat.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-600">{coat.subtitle}</p>
                    <ul className="space-y-0.5 text-[11px] text-gray-600">
                      {coat.bullets.map((b) => (
                        <li key={b} className="flex items-center gap-1.5">
                          <Check className="w-3 h-3 text-[#054A50] shrink-0" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <span className="text-xs font-bold text-gray-950 tabular-nums shrink-0">
                    {coat.priceAdd === 0 ? 'Included' : `+$${coat.priceAdd.toFixed(2)}`}
                  </span>
                </button>
              );
            })}
          </div>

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
              onClick={onContinue}
              className="flex-1 h-12 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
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
