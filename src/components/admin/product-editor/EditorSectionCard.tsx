'use client';

import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

interface EditorSectionCardProps {
  id: string;
  number: string;
  title: string;
  description?: string;
  /** Optional right-aligned summary, counter, or action control. */
  action?: ReactNode;
  /** Highlights the section subtly when validation errors live inside. */
  hasError?: boolean;
  errorCount?: number;
  children: ReactNode;
}

/**
 * Clean numbered section surface (01–07) for the Lumen Eyewear Product Editor.
 * Single-elevation white card with generous breathing room and subtle hairline
 * separation, preserving Lumen's teal (#054A50), ice (#E3F2F6), and slate system.
 */
export function EditorSectionCard({
  id,
  number,
  title,
  description,
  action,
  hasError = false,
  errorCount,
  children,
}: EditorSectionCardProps) {
  return (
    <section
      id={id}
      className={`scroll-mt-24 rounded-2xl border bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors ${
        hasError ? 'border-rose-300' : 'border-slate-200/90'
      }`}
    >
      <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            aria-hidden="true"
            className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-[11px] font-display font-extrabold tabular-nums shrink-0 ${
              hasError
                ? 'bg-rose-50 text-rose-700'
                : 'bg-[#E3F2F6] text-[#054A50]'
            }`}
          >
            {number}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display font-bold text-base sm:text-[17px] text-slate-950 tracking-tight leading-snug">
                {title}
              </h2>
              {hasError && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {errorCount && errorCount > 1
                    ? `${errorCount} issues`
                    : 'Required'}
                </span>
              )}
            </div>
            {description && (
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {description}
              </p>
            )}
          </div>
        </div>

        {action && (
          <div className="flex items-center gap-2 shrink-0 sm:pl-4">
            {action}
          </div>
        )}
      </div>

      <div className="p-5 sm:p-7">{children}</div>
    </section>
  );
}
