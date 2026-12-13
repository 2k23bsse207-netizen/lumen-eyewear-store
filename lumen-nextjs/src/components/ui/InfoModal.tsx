'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';

interface InfoModalProps {
  info: { title: string; body: string } | null;
  onClose: () => void;
}

export function InfoModal({ info, onClose }: InfoModalProps) {
  useEffect(() => {
    if (!info) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [info, onClose]);

  if (!info) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 w-full max-w-md bg-white rounded-2xl p-6 shadow-xl border border-gray-100"
      >
        <div className="flex items-start justify-between gap-4">
          <h3 className="font-display font-bold text-lg text-gray-950">{info.title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-3 text-sm text-gray-600 leading-relaxed">{info.body}</p>
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-full bg-gray-950 text-white text-xs font-semibold hover:bg-gray-800 cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
