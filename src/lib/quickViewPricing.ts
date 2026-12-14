import type { LensTintType } from '@/types/eyewear';

export interface QuickViewLensOption {
  id: string;
  label: string;
  priceAdd: number;
  tint: LensTintType;
}

export const QUICK_VIEW_LENS_OPTIONS: QuickViewLensOption[] = [
  { id: 'single-vision', label: 'Standard Clear (Included)', priceAdd: 0, tint: 'clear' },
  { id: 'blokz-blue', label: 'Blokz® Blue Light (+$16.95)', priceAdd: 16.95, tint: 'bluelight' },
  { id: 'transitions', label: 'Transitions® Gen S (+$49.00)', priceAdd: 49.0, tint: 'transition-amber' },
];

export function roundCurrency(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function getQuickViewLensOption(lensId: string): QuickViewLensOption {
  return (
    QUICK_VIEW_LENS_OPTIONS.find((opt) => opt.id === lensId) ||
    QUICK_VIEW_LENS_OPTIONS[0]
  );
}

export function calculateQuickViewUnitPrice(basePrice: number, lensId: string): number {
  const lens = getQuickViewLensOption(lensId);
  return roundCurrency(basePrice + lens.priceAdd);
}
