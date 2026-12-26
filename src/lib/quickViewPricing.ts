import type { LensTintType } from '@/types/eyewear';

export interface QuickViewLensOption {
  id: string;
  label: string;
  priceAdd: number;
  tint: LensTintType;
}

export interface UnifiedLensPackageOption extends QuickViewLensOption {
  pdpLabel: string;
  subtitle: string;
  showInQuickView: boolean;
  aliases?: string[];
}

export const LENS_PACKAGE_OPTIONS: UnifiedLensPackageOption[] = [
  {
    id: 'single-vision',
    label: 'Standard Clear (Included)',
    pdpLabel: 'Standard Clear Lenses',
    subtitle: 'Anti-scratch 1.57 mid-index lenses included',
    priceAdd: 0,
    tint: 'clear',
    showInQuickView: true,
  },
  {
    id: 'blokz-blue',
    label: 'Blokz® Blue Light (+$16.95)',
    pdpLabel: 'Blokz® Blue Light Blocking',
    subtitle: 'Filters high-energy digital blue light & UV400',
    priceAdd: 16.95,
    tint: 'bluelight',
    showInQuickView: true,
  },
  {
    id: 'polarized-sun',
    label: 'Polarized Sun Tint (+$32.95)',
    pdpLabel: 'Polarized Sun Tint',
    subtitle: 'Glare-cutting outdoor polarization with UV protection',
    priceAdd: 32.95,
    tint: 'sun-green',
    showInQuickView: false,
  },
  {
    id: 'transitions',
    label: 'Transitions® Gen S (+$49.00)',
    pdpLabel: 'Transitions® Gen S™',
    subtitle: 'Clear indoors, darkens in seconds outdoors',
    priceAdd: 49.0,
    tint: 'transition-amber',
    showInQuickView: true,
  },
];

export const QUICK_VIEW_LENS_OPTIONS: QuickViewLensOption[] = LENS_PACKAGE_OPTIONS.filter(
  (opt) => opt.showInQuickView
).map(({ id, label, priceAdd, tint }) => ({ id, label, priceAdd, tint }));

export const QUICK_SELECT_OPTION_IDS: string[] = LENS_PACKAGE_OPTIONS.map((opt) => opt.id);

export function roundCurrency(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function resolveQuickSelectLensOption(
  rawIdOrLabel?: string | null
): UnifiedLensPackageOption | null {
  const trimmed = rawIdOrLabel?.trim();
  if (!trimmed) return null;
  return (
    LENS_PACKAGE_OPTIONS.find(
      (opt) =>
        opt.id === trimmed ||
        opt.label === trimmed ||
        opt.pdpLabel === trimmed ||
        opt.aliases?.includes(trimmed)
    ) ?? null
  );
}

export function getQuickViewLensOption(lensId: string): QuickViewLensOption {
  const matched = resolveQuickSelectLensOption(lensId);
  if (matched) {
    return {
      id: matched.id,
      label: matched.label,
      priceAdd: matched.priceAdd,
      tint: matched.tint,
    };
  }
  return QUICK_VIEW_LENS_OPTIONS[0];
}

export function calculateQuickViewUnitPrice(basePrice: number, lensId: string): number {
  const lens = getQuickViewLensOption(lensId);
  return roundCurrency(basePrice + lens.priceAdd);
}
