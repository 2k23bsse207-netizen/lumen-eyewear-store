'use client';

import { memo } from 'react';
import { Check } from 'lucide-react';
import { useToastMessage } from '@/context/ToastContext';

export const GlobalToast = memo(function GlobalToast() {
  const toastMessage = useToastMessage();
  if (!toastMessage) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 pointer-events-none flex items-center gap-2 px-4 py-2.5 rounded-full bg-gray-950 text-white text-xs font-semibold shadow-lg"
    >
      <Check className="w-3.5 h-3.5 text-emerald-400" />
      <span>{toastMessage}</span>
    </div>
  );
});
