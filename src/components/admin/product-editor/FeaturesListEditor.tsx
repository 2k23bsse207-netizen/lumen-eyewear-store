'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';

interface FeaturesListEditorProps {
  /** Newline-delimited features string (preserves existing editor state/payload). */
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
}

/** Splits the newline-delimited string into editable rows while preserving non-empty order. */
export function parseFeaturesList(value: string): string[] {
  if (!value) return [];
  return value.split('\n').map((line) => line.replace(/\r/g, ''));
}

export function serializeFeaturesList(items: string[]): string {
  return items.join('\n');
}

/**
 * Minimal interactive list for eyewear highlights. Reads and writes the existing
 * newline-delimited `featuresText` string so API payloads stay identical.
 */
export function FeaturesListEditor({
  value,
  onChange,
  disabled = false,
}: FeaturesListEditorProps) {
  const [draftFeature, setDraftFeature] = useState('');
  const visibleItems = parseFeaturesList(value).filter((line) => line.trim().length > 0);

  const commitItems = (next: string[]) => {
    onChange(serializeFeaturesList(next));
  };

  const handleAdd = () => {
    const trimmed = draftFeature.trim();
    if (!trimmed || disabled) return;
    commitItems([...visibleItems, trimmed]);
    setDraftFeature('');
  };

  const handleUpdate = (index: number, nextText: string) => {
    const next = [...visibleItems];
    next[index] = nextText;
    commitItems(next);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= visibleItems.length) return;
    const next = [...visibleItems];
    const current = next[index]!;
    next[index] = next[target]!;
    next[target] = current;
    commitItems(next);
  };

  const handleRemove = (index: number) => {
    commitItems(visibleItems.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-3">
      {visibleItems.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {visibleItems.map((feature, index) => (
            <li
              key={`feat-${index}`}
              className="flex items-center gap-2 px-3 py-1.5 bg-white hover:bg-slate-50/70 transition-colors"
            >
              <span className="w-5 text-[11px] font-bold text-slate-400 tabular-nums text-center shrink-0">
                {index + 1}
              </span>
              <input
                type="text"
                value={feature}
                disabled={disabled}
                onChange={(e) => handleUpdate(index, e.target.value)}
                aria-label={`Feature ${index + 1}`}
                className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-transparent bg-transparent text-sm text-slate-900 focus:bg-white focus:border-[#054A50] focus:outline-none focus:ring-2 focus:ring-[#054A50]/15 disabled:opacity-60"
              />
              <div className="inline-flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={disabled || index === 0}
                  onClick={() => handleMove(index, -1)}
                  aria-label={`Move feature ${index + 1} up`}
                  className="p-1.5 rounded-md text-slate-400 hover:text-[#054A50] hover:bg-[#E3F2F6]/60 disabled:opacity-25 cursor-pointer transition-colors"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={disabled || index === visibleItems.length - 1}
                  onClick={() => handleMove(index, 1)}
                  aria-label={`Move feature ${index + 1} down`}
                  className="p-1.5 rounded-md text-slate-400 hover:text-[#054A50] hover:bg-[#E3F2F6]/60 disabled:opacity-25 cursor-pointer transition-colors"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => handleRemove(index)}
                  aria-label={`Remove feature ${index + 1}`}
                  className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={draftFeature}
          disabled={disabled}
          onChange={(e) => setDraftFeature(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder="Add a key feature"
          className="flex-1 min-w-0 h-10 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFB] text-sm text-slate-950 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/15 disabled:opacity-60 transition-colors"
        />
        <button
          type="button"
          disabled={disabled || !draftFeature.trim()}
          onClick={handleAdd}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 hover:border-[#054A50] hover:text-[#054A50] disabled:opacity-45 cursor-pointer transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>
      </div>
    </div>
  );
}
