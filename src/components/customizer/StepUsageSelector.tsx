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
  USAGE_COMPARISON_ROWS,
  USAGE_OPTIONS,
} from '../../lib/lensConfig';
import { LensUsageId } from '../../types/eyewear';

interface StepUsageSelectorProps {
  selectedUsageId: LensUsageId;
  onSelectUsage: (usageId: LensUsageId) => void;
  onContinue: () => void;
}

export function StepUsageSelector({
  selectedUsageId,
  onSelectUsage,
  onContinue,
}: StepUsageSelectorProps) {
  const [progressiveExpanded, setProgressiveExpanded] = useState(
    selectedUsageId.startsWith('progressive')
  );
  const [showCompare, setShowCompare] = useState(false);
  const [showHelper, setShowHelper] = useState(false);

  const singleVision = USAGE_OPTIONS.find((u) => u.id === 'single-vision')!;
  const progressiveOptions = USAGE_OPTIONS.filter((u) => u.group === 'progressive');
  const readers = USAGE_OPTIONS.find((u) => u.id === 'readers')!;
  const bifocal = USAGE_OPTIONS.find((u) => u.id === 'bifocal')!;
  const nonRx = USAGE_OPTIONS.find((u) => u.id === 'non-prescription')!;

  const isProgressiveSelected = selectedUsageId.startsWith('progressive');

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

      {/* Collapsible Lens Comparison Table */}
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
              {USAGE_COMPARISON_ROWS.map((row) => (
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

      {/* Not sure? Helper Banner matching reference */}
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
            {[
              { label: 'Driving or single distance', target: 'single-vision' as LensUsageId },
              { label: 'All-day far + near + desk', target: 'progressive-premium' as LensUsageId },
              { label: 'Reading books & phone', target: 'readers' as LensUsageId },
              { label: 'Blue light / Sun without RX', target: 'non-prescription' as LensUsageId },
            ].map((pick) => (
              <button
                key={pick.target}
                type="button"
                onClick={() => {
                  onSelectUsage(pick.target);
                  if (pick.target.startsWith('progressive')) setProgressiveExpanded(true);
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

      <div className="flex items-center gap-3 text-xs text-gray-500 font-medium">
        <div className="flex-1 h-px bg-gray-200" />
        <span>Or choose an option below</span>
        <div className="flex-1 h-px bg-gray-200" />
      </div>

      {/* Single Vision */}
      <button
        type="button"
        onClick={() => {
          onSelectUsage('single-vision');
          setProgressiveExpanded(false);
        }}
        className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
          selectedUsageId === 'single-vision'
            ? 'border-[#054A50] bg-[#E3F2F6]/35 ring-1 ring-[#054A50]'
            : 'border-gray-200 bg-white hover:border-gray-400'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-gray-50 border border-gray-200 flex items-center justify-center shrink-0">
            <Eye className="w-4 h-4 text-[#054A50]" />
          </div>
          <div>
            <p className="font-bold text-sm text-gray-950">{singleVision.title}</p>
            <p className="text-xs text-gray-600 mt-0.5">{singleVision.subtitle}</p>
          </div>
        </div>
        <span className="text-xs font-bold text-[#054A50] shrink-0">Included</span>
      </button>

      {/* Expandable Progressives (No Line) Card matching screenshot 59f69ad6 */}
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
            if (next && !isProgressiveSelected) {
              onSelectUsage('progressive-premium');
            }
          }}
          className="w-full p-4 text-left flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#E3F2F6]/60 border border-[#CBE6EE] flex items-center justify-center shrink-0">
              <span className="text-[11px] font-extrabold text-[#054A50]">3-IN-1</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="font-bold text-sm text-gray-950">Progressives (No Line)</p>
                <span className="text-[11px] font-semibold text-[#054A50] bg-[#E3F2F6] px-2 py-0.5 rounded">
                  From +$49.00
                </span>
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
            <p className="text-xs font-bold text-gray-900">All-Purpose Progressives</p>
            <div className="space-y-2.5">
              {progressiveOptions
                .filter((p) => p.id === 'progressive-premium' || p.id === 'progressive-standard')
                .map((opt) => {
                  const active = selectedUsageId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectUsage(opt.id)}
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
                          <p className="font-bold text-sm text-gray-950">{opt.shortTitle}</p>
                        </div>
                        <span className="font-bold text-xs text-gray-950 tabular-nums shrink-0">
                          +${opt.priceAdd.toFixed(2)}
                        </span>
                      </div>
                      <ul className="mt-2 space-y-1 text-xs text-gray-600 list-disc list-inside">
                        {opt.bullets.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
            </div>

            <p className="text-xs font-bold text-gray-900 pt-1">Work &amp; Hobby Progressives</p>
            <div className="space-y-2.5">
              {progressiveOptions
                .filter((p) => p.id === 'progressive-mid' || p.id === 'progressive-near')
                .map((opt) => {
                  const active = selectedUsageId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectUsage(opt.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                        active
                          ? 'border-[#054A50] bg-[#E3F2F6]/35 ring-1 ring-[#054A50]'
                          : 'border-gray-200 bg-white hover:border-gray-400'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-sm text-gray-950">{opt.shortTitle}</p>
                        <span className="font-bold text-xs text-gray-950 tabular-nums shrink-0">
                          +${opt.priceAdd.toFixed(2)}
                        </span>
                      </div>
                      <ul className="mt-2 space-y-1 text-xs text-gray-600 list-disc list-inside">
                        {opt.bullets.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Readers, Bifocal, Non-Prescription */}
      {[readers, bifocal, nonRx].map((opt) => {
        const active = selectedUsageId === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              onSelectUsage(opt.id);
              setProgressiveExpanded(false);
            }}
            className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
              active
                ? 'border-[#054A50] bg-[#E3F2F6]/35 ring-1 ring-[#054A50]'
                : 'border-gray-200 bg-white hover:border-gray-400'
            }`}
          >
            <div>
              <p className="font-bold text-sm text-gray-950">{opt.title}</p>
              <p className="text-xs text-gray-600 mt-0.5">{opt.subtitle}</p>
            </div>
            <span className="text-xs font-bold text-[#054A50] tabular-nums shrink-0">
              {opt.priceAdd === 0 ? 'Included' : `+$${opt.priceAdd.toFixed(2)}`}
            </span>
          </button>
        );
      })}

      {/* Continue Button */}
      <button
        type="button"
        onClick={onContinue}
        className="w-full h-12 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
      >
        <span>Continue</span>
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
