'use client';

import { Check } from 'lucide-react';
import { useStore } from '@/context/StoreContext';

export function GlobalToast() {
  const { toastMessage } = useStore();
  if (!toastMessage) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-gray-950 text-white text-xs font-semibold shadow-lg"
    >
      <Check className="w-3.5 h-3.5 text-emerald-400" />
      <span>{toastMessage}</span>
    </div>
  );
}
