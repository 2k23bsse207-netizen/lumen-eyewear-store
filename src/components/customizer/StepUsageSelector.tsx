'use client';

import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Columns3,
  Eye,
  HelpCircle,
  Sparkles,
} from 'lucide-react';
import {
  buildUsageComparisonRows,
  formatOptionAddPrice,
  getStartingPriceLabel,
  getUsageConfig,
  type ProductCustomizationOption,
} from '@/lib/productCustomizationShared';

interface StepUsageSelectorProps {
  usageOptions: ProductCustomizationOption[];
  selectedUsageCode: string;
  onSelectUsage: (usageCode: string) => void;
  onContinue: () => void;
}

export function StepUsageSelector({
  usageOptions,
  selectedUsageCode,
  onSelectUsage,
  onContinue,
}: StepUsageSelectorProps) {
  const progressiveOptions = usageOptions.filter(
    (u) => getUsageConfig(u).usageGroup === 'progressive'
  );
  const singleVisionOptions = usageOptions.filter(
    (u) => getUsageConfig(u).usageGroup === 'single-vision'
  );
  const otherOptions = usageOptions.filter((u) => {
    const group = getUsageConfig(u).usageGroup;
    return group !== 'single-vision' && group !== 'progressive';
  });

  const isProgressiveSelected = progressiveOptions.some(
    (p) => p.code === selectedUsageCode
  );
  const [progressiveExpanded, setProgressiveExpanded] = useState(isProgressiveSelected);
  const [showCompare, setShowCompare] = useState(false);
  const [showHelper, setShowHelper] = useState(false);

  const comparisonRows = buildUsageComparisonRows(usageOptions);
  const progressiveStartingLabel = getStartingPriceLabel(progressiveOptions);

  const allPurposeProgressives = progressiveOptions.filter(
    (p) => p.code !== 'progressive-mid' && p.code !== 'progressive-near'
  );
  const workHobbyProgressives = progressiveOptions.filter(
    (p) => p.code === 'progressive-mid' || p.code === 'progressive-near'
  );

  const helperPicks = [
    {
      label: 'Driving or single distance',
      target: singleVisionOptions[0]?.code,
    },
    {
      label: 'All-day far + near + desk',
      target:
        progressiveOptions.find((p) => p.code === 'progressive-premium')?.code ??
        progressiveOptions[0]?.code,
    },
    {
      label: 'Reading books & phone',
      target: usageOptions.find((u) => getUsageConfig(u).usageGroup === 'readers')?.code,
    },
    {
      label: 'Blue light / Sun without RX',
      target: usageOptions.find(
        (u) => getUsageConfig(u).usageGroup === 'non-prescription'
      )?.code,
    },
  ].filter((p): p is { label: string; target: string } => Boolean(p.target));

  return (
    <div className="space-y-5">
      <div className="text-center">
        <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
          How will you use your glasses?
        </h2>
        <button
          type="button"
          onClick={() => setShowCompare((c) => !c)}
          className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline cursor-pointer"
        >
          <Columns3 className="w-3.5 h-3.5" />
          <span>{showCompare ? 'Hide comparison table' : 'Compare lens options'}</span>
        </button>
      </div>

      {showCompare && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F6F9FA] border-b border-gray-200 text-gray-900">
                <th className="py-2.5 px-3 font-bold">Feature</th>
                <th className="py-2.5 px-3 font-bold">Single Vision</th>
                <th className="py-2.5 px-3 font-bold text-[#054A50]">Progressives</th>
                <th className="py-2.5 px-3 font-bold">Readers</th>
                <th className="py-2.5 px-3 font-bold">Non-RX</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {comparisonRows.map((row) => (
                <tr key={row.metric}>
                  <td className="py-2.5 px-3 font-semibold text-gray-800">{row.metric}</td>
                  <td className="py-2.5 px-3 text-gray-600">{row.single}</td>
                  <td className="py-2.5 px-3 text-gray-900 font-medium">{row.progressive}</td>
                  <td className="py-2.5 px-3 text-gray-600">{row.readers}</td>
                  <td className="py-2.5 px-3 text-gray-600">{row.nonRx}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {helperPicks.length > 0 && (
        <div className="rounded-xl border border-[#054A50]/40 bg-[#F7FAFB] p-4">
          <button
            type="button"
            onClick={() => setShowHelper((h) => !h)}
            className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-[#E3F2F6] text-[#054A50] flex items-center justify-center shrink-0">
                <HelpCircle className="w-4 h-4" />
              </div>
              <div>
                <p className="font-bold text-sm text-gray-950">
                  Not sure? We&apos;ll recommend one
                </p>
                <p className="text-xs text-gray-600 mt-0.5">
                  Pick what you mainly wear glasses for and we&apos;ll pre-select the ideal lens design.
                </p>
              </div>
            </div>
            {showHelper ? (
              <ChevronUp className="w-4 h-4 text-gray-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gray-500 shrink-0" />
            )}
          </button>

          {showHelper && (
            <div className="mt-3 pt-3 border-t border-gray-200 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {helperPicks.map((pick) => (
                <button
                  key={pick.label}
                  type="button"
                  onClick={() => {
                    onSelectUsage(pick.target);
                    if (progressiveOptions.some((p) => p.code === pick.target)) {
                      setProgressiveExpanded(true);
                    }
                    setShowHelper(false);
                  }}
                  className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:border-[#054A50] hover:text-[#054A50] text-left flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#054A50] shrink-0" />
                  <span>{pick.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-3 text-xs text-gray-500 font-medium">
        <div className="flex-1 h-px bg-gray-200" />
        <span>Or choose an option below</span>
        <div className="flex-1 h-px bg-gray-200" />
      </div>

      {singleVisionOptions.map((opt) => {
        const active = selectedUsageCode === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => {
              onSelectUsage(opt.code);
              setProgressiveExpanded(false);
            }}
            className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
              active
                ? 'border-[#054A50] bg-[#E3F2F6]/35 ring-1 ring-[#054A50]'
                : 'border-gray-200 bg-white hover:border-gray-400'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-gray-50 border border-gray-200 flex items-center justify-center shrink-0">
                <Eye className="w-4 h-4 text-[#054A50]" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-bold text-sm text-gray-950">{opt.name}</p>
                  {opt.badge && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#054A50] bg-[#E3F2F6] px-1.5 py-0.5 rounded">
                      {opt.badge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-600 mt-0.5">{opt.description}</p>
              </div>
            </div>
            <span className="text-xs font-bold text-[#054A50] tabular-nums shrink-0">
              {formatOptionAddPrice(opt.priceAdd)}
            </span>
          </button>
        );
      })}

      {progressiveOptions.length > 0 && (
        <div
          className={`rounded-xl border transition-all ${
            isProgressiveSelected || progressiveExpanded
              ? 'border-[#054A50] bg-white shadow-xs'
              : 'border-gray-200 bg-white hover:border-gray-400'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              const next = !progressiveExpanded;
              setProgressiveExpanded(next);
              if (next && !isProgressiveSelected && progressiveOptions[0]) {
                onSelectUsage(progressiveOptions[0].code);
              }
            }}
            className="w-full p-4 text-left flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#E3F2F6]/60 border border-[#CBE6EE] flex items-center justify-center shrink-0">
                <span className="text-[11px] font-extrabold text-[#054A50]">3-IN-1</span>
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-bold text-sm text-gray-950">Progressives (No Line)</p>
                  {progressiveStartingLabel && (
                    <span className="text-[11px] font-semibold text-[#054A50] bg-[#E3F2F6] px-2 py-0.5 rounded tabular-nums">
                      From {progressiveStartingLabel}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-600 mt-0.5">
                  The no-line multifocal. Seamless vision across near, mid, and far distances with no visible line.
                </p>
              </div>
            </div>
            {progressiveExpanded ? (
              <ChevronUp className="w-4 h-4 text-gray-600 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gray-600 shrink-0" />
            )}
          </button>

          {progressiveExpanded && (
            <div className="px-4 pb-4 space-y-4 border-t border-gray-100 pt-3">
              {allPurposeProgressives.length > 0 && (
                <>
                  <p className="text-xs font-bold text-gray-900">All-Purpose Progressives</p>
                  <div className="space-y-2.5">
                    {allPurposeProgressives.map((opt) => {
                      const cfg = getUsageConfig(opt);
                      const active = selectedUsageCode === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => onSelectUsage(opt.code)}
                          className={`w-full rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-indigo-500 bg-indigo-50/30 ring-1 ring-indigo-500'
                              : 'border-gray-200 bg-white hover:border-gray-400'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              {opt.badge && (
                                <span className="block text-[11px] font-bold text-indigo-700 mb-0.5">
                                  {opt.badge}
                                </span>
                              )}
                              <p className="font-bold text-sm text-gray-950">
                                {cfg.shortTitle || opt.name}
                              </p>
                            </div>
                            <span className="font-bold text-xs text-gray-950 tabular-nums shrink-0">
                              {formatOptionAddPrice(opt.priceAdd)}
                            </span>
                          </div>
                          {cfg.bullets.length > 0 && (
                            <ul className="mt-2 space-y-1 text-xs text-gray-600 list-disc list-inside">
                              {cfg.bullets.map((b) => (
                                <li key={b}>{b}</li>
                              ))}
                            </ul>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {workHobbyProgressives.length > 0 && (
                <>
                  <p className="text-xs font-bold text-gray-900 pt-1">
                    Work &amp; Hobby Progressives
                  </p>
                  <div className="space-y-2.5">
                    {workHobbyProgressives.map((opt) => {
                      const cfg = getUsageConfig(opt);
                      const active = selectedUsageCode === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => onSelectUsage(opt.code)}
                          className={`w-full rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-[#054A50] bg-[#E3F2F6]/35 ring-1 ring-[#054A50]'
                              : 'border-gray-200 bg-white hover:border-gray-400'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              {opt.badge && (
                                <span className="block text-[11px] font-bold text-[#054A50] mb-0.5">
                                  {opt.badge}
                                </span>
                              )}
                              <p className="font-bold text-sm text-gray-950">
                                {cfg.shortTitle || opt.name}
                              </p>
                            </div>
                            <span className="font-bold text-xs text-gray-950 tabular-nums shrink-0">
                              {formatOptionAddPrice(opt.priceAdd)}
                            </span>
                          </div>
                          {cfg.bullets.length > 0 && (
                            <ul className="mt-2 space-y-1 text-xs text-gray-600 list-disc list-inside">
                              {cfg.bullets.map((b) => (
                                <li key={b}>{b}</li>
                              ))}
                            </ul>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {otherOptions.map((opt) => {
        const active = selectedUsageCode === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => {
              onSelectUsage(opt.code);
              setProgressiveExpanded(false);
            }}
            className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
              active
                ? 'border-[#054A50] bg-[#E3F2F6]/35 ring-1 ring-[#054A50]'
                : 'border-gray-200 bg-white hover:border-gray-400'
            }`}
          >
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-bold text-sm text-gray-950">{opt.name}</p>
                {opt.badge && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#054A50] bg-[#E3F2F6] px-1.5 py-0.5 rounded">
                    {opt.badge}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-600 mt-0.5">{opt.description}</p>
            </div>
            <span className="text-xs font-bold text-[#054A50] tabular-nums shrink-0">
              {formatOptionAddPrice(opt.priceAdd)}
            </span>
          </button>
        );
      })}

      <button
        type="button"
        disabled={!selectedUsageCode}
        onClick={onContinue}
        className="w-full h-12 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
      >
        <span>Continue</span>
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
