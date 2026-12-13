'use client';

import { X } from 'lucide-react';

interface TopAnnouncementBarProps {
  visible: boolean;
  onDismiss: () => void;
  onLearnMore: () => void;
}

export function TopAnnouncementBar({
  visible,
  onDismiss,
  onLearnMore,
}: TopAnnouncementBarProps) {
  if (!visible) return null;

  return (
    <div className="bg-[#F7D426] text-gray-950 h-9 px-4 flex items-center justify-center relative text-xs sm:text-[13px] font-medium">
      <div className="flex items-center gap-2 truncate pr-6">
        <span className="truncate">
          Order by Dec. 12 with Express Delivery for Dec. 24 arrival.
        </span>
        <button
          type="button"
          onClick={onLearnMore}
          className="underline underline-offset-2 font-semibold hover:text-gray-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Learn more
        </button>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss announcement"
        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-900 hover:bg-black/10 rounded transition-colors cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
