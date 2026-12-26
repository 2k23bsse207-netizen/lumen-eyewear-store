'use client';

import {
  forwardRef,
  useEffect,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

/**
 * Shared Lumen Eyewear Admin design primitives.
 * White luxury canvas (#F7F9F9) + crisp white surfaces (#FFFFFF) + hairline borders
 * (#E5EAEA) + Lumen deep teal (#054A50) primary accent.
 */

export const ADMIN_SURFACE_CLASS =
  'rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)]';

export const ADMIN_INPUT_CLASS =
  'w-full h-10 px-3 rounded-lg border border-[#DCE3E3] bg-white text-[13px] text-slate-900 placeholder:text-slate-400 transition-[border-color,box-shadow] duration-150 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/12 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed';

export const ADMIN_SELECT_CLASS =
  'h-10 px-3 pr-8 rounded-lg border border-[#DCE3E3] bg-white text-[13px] text-slate-900 transition-[border-color,box-shadow] duration-150 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/12 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed';

export const ADMIN_TEXTAREA_CLASS =
  'w-full px-3 py-2.5 rounded-lg border border-[#DCE3E3] bg-white text-[13px] text-slate-900 placeholder:text-slate-400 transition-[border-color,box-shadow] duration-150 focus:outline-none focus:border-[#054A50] focus:ring-2 focus:ring-[#054A50]/12 disabled:bg-slate-50 disabled:text-slate-400 resize-y';

export const ADMIN_LABEL_CLASS = 'block text-xs font-semibold text-slate-700 mb-1.5';

export const ADMIN_TH_CLASS =
  'py-3 px-4 text-[11px] font-semibold tracking-[0.02em] text-slate-500 border-b border-[#EAEFEF] bg-[#FAFCFC] whitespace-nowrap';

export const ADMIN_TD_CLASS = 'py-3.5 px-4 text-[13px] text-slate-700 align-middle';

export function AdminPageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="font-display font-bold text-[26px] leading-tight tracking-[-0.02em] text-[#0B1F22] [text-wrap:balance]">
            {title}
          </h1>
          {meta && <span className="text-xs text-slate-500 tabular-nums">{meta}</span>}
        </div>
        {description && (
          <p className="text-[13px] leading-relaxed text-slate-500 mt-1 max-w-2xl">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function AdminCard({
  children,
  className = '',
  padding = 'p-5 sm:p-6',
}: {
  children: ReactNode;
  className?: string;
  padding?: string;
}) {
  return <section className={`${ADMIN_SURFACE_CLASS} ${padding} ${className}`}>{children}</section>;
}

export function AdminStatCard({
  label,
  value,
  hint,
  icon,
  emphasis = 'default',
  onClick,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  emphasis?: 'default' | 'teal' | 'amber' | 'rose' | 'emerald';
  onClick?: () => void;
}) {
  const iconTone =
    emphasis === 'teal'
      ? 'bg-[#EDF5F6] text-[#054A50]'
      : emphasis === 'amber'
      ? 'bg-amber-50 text-amber-700'
      : emphasis === 'rose'
      ? 'bg-rose-50 text-rose-700'
      : emphasis === 'emerald'
      ? 'bg-emerald-50 text-emerald-700'
      : 'bg-[#F3F6F6] text-slate-600';

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="text-[12.5px] font-medium text-slate-500">{label}</span>
        {icon && (
          <span
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconTone}`}
          >
            {icon}
          </span>
        )}
      </div>
      <p className="font-display font-bold text-[28px] leading-none tracking-[-0.025em] text-[#0B1F22] mt-3 tabular-nums">
        {value}
      </p>
      {hint && <p className="text-xs text-slate-500 mt-2 tabular-nums leading-snug">{hint}</p>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${ADMIN_SURFACE_CLASS} p-5 text-left w-full hover:border-[#C7D6D8] hover:shadow-[0_4px_18px_rgba(5,40,44,0.06)] transition-all duration-150 cursor-pointer`}
      >
        {body}
      </button>
    );
  }

  return <div className={`${ADMIN_SURFACE_CLASS} p-5`}>{body}</div>;
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerSoft';
type ButtonSize = 'sm' | 'md';

export const AdminButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
  }
>(function AdminButton(
  { variant = 'secondary', size = 'md', className = '', type = 'button', ...props },
  ref
) {
  const sizes =
    size === 'sm' ? 'h-8 px-3 text-xs gap-1.5 rounded-lg' : 'h-9 px-4 text-[13px] gap-2 rounded-lg';

  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-[#054A50] text-white border border-[#054A50] hover:bg-[#03373C] hover:border-[#03373C] shadow-[0_1px_2px_rgba(5,74,80,0.18)]',
    secondary:
      'bg-white text-slate-800 border border-[#DCE3E3] hover:border-[#B9C9CB] hover:bg-[#F9FBFC]',
    ghost: 'bg-transparent text-slate-600 border border-transparent hover:bg-[#F1F5F5] hover:text-slate-900',
    danger:
      'bg-rose-600 text-white border border-rose-600 hover:bg-rose-700 hover:border-rose-700',
    dangerSoft:
      'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 hover:border-rose-300',
  };

  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#054A50]/25 ${sizes} ${variants[variant]} ${className}`}
      {...props}
    />
  );
});

export type AdminBadgeTone = 'teal' | 'emerald' | 'amber' | 'rose' | 'sky' | 'slate';

export function AdminBadge({
  tone = 'slate',
  children,
  className = '',
}: {
  tone?: AdminBadgeTone;
  children: ReactNode;
  className?: string;
}) {
  const tones: Record<AdminBadgeTone, string> = {
    teal: 'bg-[#EDF5F6] text-[#054A50] border-[#D3E5E7]',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    amber: 'bg-amber-50 text-amber-800 border-amber-200/80',
    rose: 'bg-rose-50 text-rose-700 border-rose-200/80',
    sky: 'bg-sky-50 text-sky-700 border-sky-200/80',
    slate: 'bg-[#F3F6F6] text-slate-600 border-[#E2E8E8]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function AdminSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: ReadonlyArray<{ id: T; label: string; count?: number }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F1F5F5] border border-[#E5EAEA] overflow-x-auto max-w-full"
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              active
                ? 'bg-white text-[#0B1F22] shadow-[0_1px_2px_rgba(5,25,28,0.08)]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span
                className={`text-[11px] tabular-nums ${
                  active ? 'text-[#054A50]' : 'text-slate-400'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function AdminField({
  label,
  hint,
  error,
  required,
  children,
  className = '',
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className={ADMIN_LABEL_CLASS}>
        {label}
        {required && <span className="text-rose-600 ml-0.5">*</span>}
      </label>
      {children}
      {error ? (
        <p className="text-[11px] text-rose-600 mt-1">{error}</p>
      ) : hint ? (
        <p className="text-[11px] text-slate-500 mt-1">{hint}</p>
      ) : null}
    </div>
  );
}

export const AdminInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function AdminInput({ className = '', ...props }, ref) {
  return <input ref={ref} className={`${ADMIN_INPUT_CLASS} ${className}`} {...props} />;
});

export const AdminSelect = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement>
>(function AdminSelect({ className = '', ...props }, ref) {
  return <select ref={ref} className={`${ADMIN_SELECT_CLASS} ${className}`} {...props} />;
});

export const AdminTextarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function AdminTextarea({ className = '', ...props }, ref) {
  return <textarea ref={ref} className={`${ADMIN_TEXTAREA_CLASS} ${className}`} {...props} />;
});

export function AdminFeedbackBanner({
  type,
  message,
  onDismiss,
}: {
  type: 'success' | 'error' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const styles =
    type === 'success'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
      : type === 'error'
      ? 'bg-rose-50 border-rose-200 text-rose-900'
      : 'bg-[#EDF5F6] border-[#CFE1E4] text-[#054A50]';

  const Icon =
    type === 'success' ? CheckCircle2 : type === 'error' ? AlertCircle : Info;

  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-[13px] font-medium ${styles}`}
    >
      <span className="flex items-center gap-2.5 min-w-0">
        <Icon className="w-4 h-4 shrink-0" />
        <span className="break-words">{message}</span>
      </span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="p-1 rounded-md hover:bg-black/5 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

export function AdminEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="py-14 px-6 text-center rounded-xl border border-dashed border-[#DCE3E3] bg-[#FAFCFC] flex flex-col items-center justify-center gap-2">
      <div className="w-11 h-11 rounded-xl bg-white border border-[#E5EAEA] text-slate-400 flex items-center justify-center mb-1">
        {icon}
      </div>
      <p className="font-display font-semibold text-[15px] text-[#0B1F22]">{title}</p>
      {description && (
        <p className="text-[13px] text-slate-500 max-w-sm leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function AdminDrawer({
  open,
  onClose,
  title,
  subtitle,
  width = 'max-w-2xl',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-[#07191C]/35 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`relative w-full ${width} bg-white h-full shadow-[0_0_50px_rgba(5,25,28,0.18)] border-l border-[#E5EAEA] flex flex-col z-10`}
      >
        <div className="px-6 py-4 border-b border-[#EAEFEF] flex items-start justify-between gap-4 shrink-0 bg-white">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-lg text-[#0B1F22] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-2 -mr-2 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-[#F1F5F5] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 bg-[#FAFBFB]">{children}</div>

        {footer && (
          <div className="px-6 py-4 border-t border-[#EAEFEF] bg-white flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
}

export function AdminModal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="fixed inset-0 bg-[#07191C]/35 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative w-full ${maxWidth} max-h-[90vh] rounded-2xl border border-[#E5EAEA] bg-white shadow-[0_24px_64px_rgba(5,25,28,0.18)] flex flex-col z-10 overflow-hidden`}
      >
        <div className="px-6 py-4 border-b border-[#EAEFEF] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-lg text-[#0B1F22] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-2 -mr-2 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-[#F1F5F5] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <div className="px-6 py-4 border-t border-[#EAEFEF] bg-[#FAFBFB] flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
}) {
  return (
    <AdminModal
      open={open}
      onClose={loading ? () => {} : onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <AdminButton variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </AdminButton>
          <AdminButton
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Processing...' : confirmLabel}
          </AdminButton>
        </>
      }
    >
      <div className="text-[13.5px] leading-relaxed text-slate-600">{description}</div>
    </AdminModal>
  );
}
