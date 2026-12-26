import {
  CoatingId,
  EngravingConfig,
  LensIndexId,
  LensTintType,
  LensTypeId,
  LensUsageId,
  PrescriptionData,
} from '@/types/eyewear';

export interface UsageOption {
  id: LensUsageId;
  group: 'single-vision' | 'progressive' | 'readers' | 'bifocal' | 'non-prescription';
  title: string;
  shortTitle: string;
  subtitle: string;
  priceAdd: number;
  badge?: string;
  bullets: string[];
  requiresRx: boolean;
  requiresAdd: boolean;
}

export const USAGE_OPTIONS: UsageOption[] = [
  {
    id: 'single-vision',
    group: 'single-vision',
    title: 'Single Vision',
    shortTitle: 'Single Vision',
    subtitle: 'Corrects for one distance (near or far). The most common prescription.',
    priceAdd: 0,
    bullets: [
      'Full-lens clarity tailored for driving, distance, or reading',
      'Zero distortion zones or adaptation period',
      'Included free with standard 1.57 mid-index lenses',
    ],
    requiresRx: true,
    requiresAdd: false,
  },
  {
    id: 'progressive-premium',
    group: 'progressive',
    title: 'All-Purpose Progressive · Premium',
    shortTitle: 'Premium Progressive',
    subtitle: 'Wider viewing corridor (~40% wider than Standard) with smooth distance transitions.',
    priceAdd: 89.0,
    badge: 'Recommended',
    bullets: [
      'Wider viewing area (~40% wider than Standard)',
      'Smoother switch between reading, screens, and driving',
      'Fastest, easiest adaptation for everyday multifocal wear',
    ],
    requiresRx: true,
    requiresAdd: true,
  },
  {
    id: 'progressive-standard',
    group: 'progressive',
    title: 'All-Purpose Progressive · Standard',
    shortTitle: 'Standard Progressive',
    subtitle: 'Budget-friendly no-line multifocal for reading, devices, and driving.',
    priceAdd: 49.0,
    bullets: [
      'No visible multifocal line across all three viewing zones',
      'Comfortable, balanced focus for everyday errands & screen time',
      'Budget-friendly all-purpose progressive design',
    ],
    requiresRx: true,
    requiresAdd: true,
  },
  {
    id: 'progressive-mid',
    group: 'progressive',
    title: 'Work & Hobby Progressive · Mid-Range',
    shortTitle: 'Mid-Range Workspace',
    subtitle: 'Up to 10 feet viewing distance for office meetings, TV, and dual monitors.',
    priceAdd: 59.0,
    bullets: [
      'Up to 10 feet crystal-clear room & desk viewing distance',
      'Ideal for conference rooms, studio monitors, and cooking',
      'Not intended for highway driving or far distance',
    ],
    requiresRx: true,
    requiresAdd: true,
  },
  {
    id: 'progressive-near',
    group: 'progressive',
    title: 'Work & Hobby Progressive · Near-Range',
    shortTitle: 'Near-Range Desk',
    subtitle: 'Up to 3 feet viewing distance optimized for heavy computer & close-up work.',
    priceAdd: 59.0,
    bullets: [
      'Up to 3 feet ultra-wide desk & laptop focus zone',
      'Minimizes neck tilt during multi-hour close-up tasks',
      'Not intended for walking around or driving',
    ],
    requiresRx: true,
    requiresAdd: true,
  },
  {
    id: 'readers',
    group: 'readers',
    title: 'Readers',
    shortTitle: 'Reading Lenses',
    subtitle: 'Magnified near vision tailored specifically for books, menus, and phones.',
    priceAdd: 12.0,
    bullets: [
      'Custom prescription strength or simple +1.00 to +3.00 magnification',
      'Edge-to-edge sharp focus at 14–18 inches',
      'Lightweight single-focal reading lens optics',
    ],
    requiresRx: true,
    requiresAdd: false,
  },
  {
    id: 'bifocal',
    group: 'bifocal',
    title: 'Bifocal (Visible Line)',
    shortTitle: 'Bifocal (Lined)',
    subtitle: 'Near and distance vision divided by a crisp, classic visible segment line.',
    priceAdd: 24.0,
    bullets: [
      'Distinct upper distance field and lower reading D-segment',
      'Zero peripheral blur compared to progressive corridors',
      'Great for longtime lined bifocal wearers',
    ],
    requiresRx: true,
    requiresAdd: true,
  },
  {
    id: 'non-prescription',
    group: 'non-prescription',
    title: 'Non-prescription',
    shortTitle: 'Non-prescription',
    subtitle: 'Zero-power fashion, blue-light filtering, or polarized sun protection.',
    priceAdd: 0,
    bullets: [
      'No doctor prescription required—ships fastest',
      'Upgradeable with Blokz® Blue Light, Transitions®, or Polarized Sun',
      'Includes anti-scratch UV400 clear lenses at no extra cost',
    ],
    requiresRx: false,
    requiresAdd: false,
  },
];

export const USAGE_COMPARISON_ROWS = [
  {
    metric: 'Viewing Zones',
    single: '1 zone (Near OR Far)',
    progressive: '3 zones (Far, Mid, Near)',
    readers: '1 close-up zone',
    nonRx: 'Plano (No correction)',
  },
  {
    metric: 'Visible Line',
    single: 'None',
    progressive: 'None (Seamless)',
    readers: 'None',
    nonRx: 'None',
  },
  {
    metric: 'Best For',
    single: 'Driving or everyday clarity',
    progressive: 'All-day work, devices & road',
    readers: 'Books, tablets & crafts',
    nonRx: 'Style, screen or UV protection',
  },
  {
    metric: 'Starting Add-On',
    single: 'Included ($0)',
    progressive: '+$49.00',
    readers: '+$12.00',
    nonRx: 'Included ($0)',
  },
];

export interface LensTypeOption {
  id: LensTypeId;
  title: string;
  subtitle: string;
  badge?: string;
  highlightNote?: string;
  priceAdd: number;
  previewTint: LensTintType;
  tintChoices?: { id: string; label: string; hex: string }[];
  allowsPolarized?: boolean;
  polarizedUpcharge?: number;
  forcesIdGuardCoating?: boolean;
}

export const LENS_TYPE_OPTIONS: LensTypeOption[] = [
  {
    id: 'clear',
    title: 'Clear',
    subtitle: 'Regular optical lenses for crisp indoor & outdoor everyday wear.',
    highlightNote: 'Anti-scratch UV protection included',
    priceAdd: 0,
    previewTint: 'clear',
  },
  {
    id: 'bluelight',
    title: 'Blokz® Blue Light',
    subtitle: 'Shield your vision from high-energy blue light emitted by sunlight and digital screens.',
    badge: 'New',
    highlightNote: 'Virtually clear with minimal yellow cast',
    priceAdd: 16.95,
    previewTint: 'bluelight',
  },
  {
    id: 'transitions',
    title: 'Transitions® & Photochromic',
    subtitle: 'Light-adaptive lenses that darken outdoors in seconds and return clear indoors.',
    highlightNote: 'Transitions® GEN S™ · 100% UV400',
    priceAdd: 49.0,
    previewTint: 'transition-amber',
    tintChoices: [
      { id: 'grey', label: 'Signature Grey', hex: '#4B5563' },
      { id: 'amber', label: 'Warm Amber', hex: '#B45309' },
      { id: 'emerald', label: 'Emerald Green', hex: '#1E5646' },
    ],
  },
  {
    id: 'sunglasses',
    title: 'Sunglasses (Permanent Tint)',
    subtitle: 'Tinted outdoor lenses with 100% UV protection and optional glare-cutting polarization.',
    highlightNote: 'Polarized option available (+$8.00)',
    priceAdd: 24.95,
    previewTint: 'sun-green',
    allowsPolarized: true,
    polarizedUpcharge: 8.0,
    tintChoices: [
      { id: 'green', label: 'Classic G-15 Green', hex: '#234235' },
      { id: 'grey', label: 'Dark Charcoal', hex: '#1F2937' },
      { id: 'amber', label: 'Copper Amber', hex: '#7C4A21' },
      { id: 'rose', label: 'Rose Sunset', hex: '#88344B' },
    ],
  },
  {
    id: 'id-guard',
    title: 'Lumen ID Guard™',
    subtitle: 'Defends against near-infrared light exposure and helps disrupt unwanted infrared tracking.',
    badge: 'New',
    highlightNote: 'Includes Enhanced Anti-Reflective with subtle pink sheen',
    priceAdd: 29.95,
    previewTint: 'rose-tint',
    forcesIdGuardCoating: true,
  },
  {
    id: 'night-driving',
    title: 'Night Driving Lenses',
    subtitle: 'Reduces headlight and streetlamp glare with NeoContrast™ subtle yellow contrast optics.',
    highlightNote: 'Engineered for dusk, rain & night highways',
    priceAdd: 28.0,
    previewTint: 'transition-amber',
  },
  {
    id: 'fl-41',
    title: 'FL-41 Light Sensitivity',
    subtitle: 'Precision rose-tinted FL-41 filter soothing fluorescent, sunlight, and migraine sensitivity.',
    highlightNote: '50% Indoor / Outdoor Rose Tint',
    priceAdd: 34.0,
    previewTint: 'rose-tint',
  },
];

export interface LensIndexOption {
  id: LensIndexId;
  title: string;
  subtitle: string;
  thicknessNote: string;
  recommendedSphRange: string;
  priceAdd: number;
}

export const LENS_INDEX_OPTIONS: LensIndexOption[] = [
  {
    id: '1.57-standard',
    title: '1.57 Standard Mid-Index',
    subtitle: 'Reliable everyday optical clarity for mild prescriptions.',
    thicknessNote: 'Standard profile · Best for ±0.00 to ±2.00 SPH',
    recommendedSphRange: 'Mild RX',
    priceAdd: 0,
  },
  {
    id: '1.59-poly',
    title: '1.59 Polycarbonate Impact-Resistant',
    subtitle: 'Shatter-resistant lightweight safety lens ideal for active wear and kids.',
    thicknessNote: '15% thinner · Built-in UV400 impact shield',
    recommendedSphRange: 'Active & Sports',
    priceAdd: 14.95,
  },
  {
    id: '1.61-high',
    title: '1.61 High-Index Thin',
    subtitle: 'Optician favorite—20% thinner and lighter for moderate prescriptions.',
    thicknessNote: '20% thinner than 1.50 lenses · Sleek edge finish',
    recommendedSphRange: 'Moderate RX (±2.25 to ±4.75)',
    priceAdd: 19.95,
  },
  {
    id: '1.67-ultra',
    title: '1.67 Super High-Index',
    subtitle: 'Ultra-thin, featherweight optics eliminating edge thickness for strong RX.',
    thicknessNote: '30% thinner than 1.50 lenses · Minimal magnification',
    recommendedSphRange: 'Strong RX (±5.00+)',
    priceAdd: 39.95,
  },
];

export interface CoatingOption {
  id: CoatingId;
  title: string;
  subtitle: string;
  bullets: string[];
  priceAdd: number;
  badge?: string;
}

export const LENS_COATING_OPTIONS: CoatingOption[] = [
  {
    id: 'standard-uv',
    title: 'Standard Anti-Scratch & UV400',
    subtitle: 'Essential hard coat protection against everyday surface scratches and UV rays.',
    bullets: ['Hardened anti-scratch surface', 'Blocks 100% UVA & UVB'],
    priceAdd: 0,
  },
  {
    id: 'ar-hydrophobic',
    title: 'Water-Repellent Anti-Reflective',
    subtitle: 'Cuts distracting headlight & overhead reflections while repelling water droplets.',
    bullets: [
      'Reduces 99% of surface lens glare',
      'Hydrophobic coating beads away rain & smudges',
      'Crystal-clear eye contact on video calls',
    ],
    badge: 'Popular',
    priceAdd: 14.95,
  },
  {
    id: 'oleophobic-anti-fog',
    title: 'Oleophobic + Anti-Fog Elite',
    subtitle: 'Our cleanest coating—resists fingerprints, facial oils, humidity, and fogging.',
    bullets: [
      'Super-oleophobic fingerprint & oil barrier',
      'Anti-fog resilience for winter commutes',
      'Premium dual-sided anti-reflective finish',
    ],
    priceAdd: 21.95,
  },
  {
    id: 'id-guard-ar',
    title: 'ID Guard™ Enhanced Anti-Reflective',
    subtitle: 'Reflects near-infrared light with a subtle signature pink sheen and water resistance.',
    bullets: [
      'Features subtle iridescent pink sheen',
      'Repels water & smudges',
      'Reduces surface glare',
    ],
    badge: 'Recommended',
    priceAdd: 0,
  },
];

export interface AddOnItem {
  id: 'clip-on-sun' | 'premium-care-kit';
  title: string;
  subtitle: string;
  priceAdd: number;
  compatibleWith: 'non-sunglass' | 'all';
}

export const EXTRA_ADD_ONS: AddOnItem[] = [
  {
    id: 'clip-on-sun',
    title: 'Magnetic Polarized Sun Clip-On',
    subtitle: 'Snap-on UV400 polarized dark-grey shade custom-fitted to this frame width.',
    priceAdd: 12.95,
    compatibleWith: 'non-sunglass',
  },
  {
    id: 'premium-care-kit',
    title: 'Deluxe Case, Anti-Fog Spray & Travel Cloth',
    subtitle: '30ml lens mist, dual microfiber cloths, and mini hinge screwdriver.',
    priceAdd: 6.95,
    compatibleWith: 'all',
  },
];

export const ENGRAVING_COLORS = [
  { id: 'blue', label: 'Cobalt Blue', hex: '#1D4ED8' },
  { id: 'white', label: 'Frost White', hex: '#F8FAFC' },
  { id: 'black', label: 'Ink Black', hex: '#111827' },
  { id: 'red', label: 'Crimson Red', hex: '#DC2626' },
  { id: 'purple', label: 'Royal Purple', hex: '#7E22CE' },
  { id: 'amber', label: 'Amber Gold', hex: '#F59E0B' },
  { id: 'yellow', label: 'Sun Yellow', hex: '#EAB308' },
  { id: 'pink', label: 'Blush Pink', hex: '#F9A8D4' },
];

export const ENGRAVING_FONTS: EngravingConfig['outsideFont'][] = [
  'Arial',
  'Times',
  'Script',
  'Calligraphy',
];

export const ENGRAVING_INSIDE_PRICE = 1.95;
export const ENGRAVING_OUTSIDE_PRICE = 3.95;
export const ENGRAVING_MAX_CHARS = 15;
export const DEFAULT_POLARIZED_UPCHARGE = 8.0;

export function getLensPolarizedUpcharge(
  lensType?: Pick<LensTypeOption, 'polarizedUpcharge'> | null
): number {
  return typeof lensType?.polarizedUpcharge === 'number' && Number.isFinite(lensType.polarizedUpcharge)
    ? lensType.polarizedUpcharge
    : DEFAULT_POLARIZED_UPCHARGE;
}

export function normalizeEngravingConfig(
  engraving?: EngravingConfig | null
): EngravingConfig | undefined {
  if (!engraving) return undefined;
  const insideEnabled = Boolean(engraving.insideEnabled);
  const outsideEnabled = Boolean(engraving.outsideEnabled);
  if (!insideEnabled && !outsideEnabled) return undefined;
  return {
    insideEnabled,
    insideText: insideEnabled ? engraving.insideText.trim() : '',
    outsideEnabled,
    outsideText: outsideEnabled ? engraving.outsideText.trim() : '',
    outsideColor: engraving.outsideColor?.trim() || ENGRAVING_COLORS[4].hex,
    outsideFont: ENGRAVING_FONTS.includes(engraving.outsideFont)
      ? engraving.outsideFont
      : 'Arial',
  };
}

export function getCompatibleCoatings(lensTypeId: LensTypeId): CoatingOption[] {
  if (lensTypeId === 'id-guard') {
    return LENS_COATING_OPTIONS.filter((c) => c.id === 'id-guard-ar');
  }
  return LENS_COATING_OPTIONS.filter((c) => c.id !== 'id-guard-ar');
}

export function getCompatibleIndexes(
  lensTypeId: LensTypeId,
  usageId: LensUsageId
): LensIndexOption[] {
  if (lensTypeId === 'sunglasses') {
    return LENS_INDEX_OPTIONS.filter((idx) => idx.id !== '1.57-standard');
  }
  if (usageId.startsWith('progressive')) {
    return LENS_INDEX_OPTIONS.filter((idx) => idx.id !== '1.59-poly');
  }
  return LENS_INDEX_OPTIONS;
}

function buildRangeOptions(min: number, max: number, step: number, includePlus = true): string[] {
  const out: string[] = [];
  for (let v = min; v <= max + 0.001; v += step) {
    const rounded = Math.round(v * 100) / 100;
    if (Math.abs(rounded) < 0.001) {
      out.push('0.00');
    } else if (rounded > 0 && includePlus) {
      out.push(`+${rounded.toFixed(2)}`);
    } else {
      out.push(rounded.toFixed(2));
    }
  }
  return out;
}

export const SPH_VALUES = buildRangeOptions(-10.0, 6.0, 0.25, true);
export const CYL_VALUES = buildRangeOptions(-4.0, 4.0, 0.25, true);
export const ADD_VALUES = ['None', ...buildRangeOptions(0.75, 3.5, 0.25, true)];
export const PD_SINGLE_VALUES = Array.from({ length: 27 }, (_, i) => String(52 + i));
export const PD_DUAL_VALUES = buildRangeOptions(25.0, 40.0, 0.5, false);

export const MAX_PRESCRIPTION_FILE_SIZE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_PRESCRIPTION_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.heic',
  '.heif',
  '.pdf',
] as const;
export const ALLOWED_PRESCRIPTION_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/heic',
  'image/heif',
  'application/pdf',
] as const;

export function formatPrescriptionFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validatePrescriptionFile(file: {
  name?: string;
  size?: number;
  type?: string;
}): { valid: boolean; error?: string; formattedSize?: string } {
  const name = file.name?.trim() || '';
  if (!name) {
    return {
      valid: false,
      error: 'Please select a valid prescription file (JPG, PNG, HEIC, or PDF up to 10 MB).',
    };
  }

  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : '';
  const hasAllowedExtension = (
    ALLOWED_PRESCRIPTION_EXTENSIONS as readonly string[]
  ).includes(ext);

  const mime = file.type?.trim().toLowerCase() || '';
  const hasAllowedMime =
    !mime || (ALLOWED_PRESCRIPTION_MIME_TYPES as readonly string[]).includes(mime);

  if (!hasAllowedExtension || !hasAllowedMime) {
    return {
      valid: false,
      error: 'Unsupported file type. Please choose a JPG, PNG, HEIC, or PDF file.',
    };
  }

  const size = file.size;
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
    return {
      valid: false,
      error: 'Selected prescription file is empty or unreadable.',
    };
  }

  if (size > MAX_PRESCRIPTION_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: 'Prescription file exceeds the 10 MB maximum file size.',
    };
  }

  return {
    valid: true,
    formattedSize: formatPrescriptionFileSize(size),
  };
}

export const DEFAULT_PRESCRIPTION: PrescriptionData = {
  method: 'manual',
  od: { sph: '-1.25', cyl: '-0.50', axis: '90', add: 'None' },
  os: { sph: '-1.50', cyl: '0.00', axis: '', add: 'None' },
  pdMode: 'single',
  pdSingle: '63',
  pdRight: '31.50',
  pdLeft: '31.50',
};

function isValidAddPower(raw: string): boolean {
  const trimmed = raw?.trim() || '';
  if (!trimmed || trimmed === 'None') return false;
  const val = Number(trimmed);
  if (!Number.isFinite(val)) return false;
  if (val < 0.75 || val > 3.5) return false;
  return Math.abs(Math.round(val * 4) - val * 4) < 1e-9;
}

export function validatePrescription(
  rx: PrescriptionData,
  usageId: string,
  usageMeta?: { requiresRx: boolean; requiresAdd: boolean }
): { valid: boolean; errors: string[] } {
  const usage = usageMeta ?? USAGE_OPTIONS.find((u) => u.id === usageId);
  if (!usage) {
    return { valid: false, errors: ['Please select a valid lens usage option.'] };
  }

  if (!usage.requiresRx) {
    return { valid: true, errors: [] };
  }

  if (rx.method === 'later') {
    return { valid: true, errors: [] };
  }

  if (rx.method === 'non-rx') {
    return {
      valid: false,
      errors: [
        'Please enter your prescription, select a file, or choose Provide Later for prescription lenses.',
      ],
    };
  }

  const errors: string[] = [];

  if (rx.method === 'upload') {
    if (!rx.uploadedFileName?.trim()) {
      errors.push('Please select a prescription image (JPG, PNG, HEIC) or PDF file (max 10 MB).');
    } else {
      const fileResult = validatePrescriptionFile({
        name: rx.uploadedFileName,
        size: rx.uploadedFileBytes,
        type: rx.uploadedFileType,
      });
      if (!fileResult.valid && fileResult.error) {
        errors.push(fileResult.error);
      }
    }
    return { valid: errors.length === 0, errors };
  }

  const checkSphAndCyl = (eyeLabel: string, sph: string, cyl: string, axis: string) => {
    const sphNum = Number(sph);
    if (!sph?.trim() || !Number.isFinite(sphNum) || sphNum < -20 || sphNum > 20) {
      errors.push(`${eyeLabel} Sphere (SPH) must be a valid power.`);
    }

    const cylNum = Number(cyl);
    if (!cyl?.trim() || !Number.isFinite(cylNum) || cylNum < -10 || cylNum > 10) {
      errors.push(`${eyeLabel} Cylinder (CYL) must be a valid power.`);
    } else if (Math.abs(cylNum) > 0) {
      const axisNum = Number(axis);
      if (!axis.trim() || !Number.isInteger(axisNum) || axisNum < 1 || axisNum > 180) {
        errors.push(`${eyeLabel} Axis must be between 1 and 180 when CYL is non-zero.`);
      }
    }
  };

  checkSphAndCyl('Right Eye (OD)', rx.od.sph, rx.od.cyl, rx.od.axis);
  checkSphAndCyl('Left Eye (OS)', rx.os.sph, rx.os.cyl, rx.os.axis);

  if (usage.requiresAdd) {
    if (!isValidAddPower(rx.od.add)) {
      errors.push(
        'Right Eye (OD) ADD power is required (+0.75 to +3.50) for multifocal / bifocal lenses.'
      );
    }
    if (!isValidAddPower(rx.os.add)) {
      errors.push(
        'Left Eye (OS) ADD power is required (+0.75 to +3.50) for multifocal / bifocal lenses.'
      );
    }
  }

  if (rx.pdMode === 'single') {
    const pd = Number(rx.pdSingle);
    if (!rx.pdSingle?.trim() || !Number.isFinite(pd) || pd < 48 || pd > 80) {
      errors.push('Please select a valid Pupillary Distance (48–80 mm).');
    }
  } else {
    const rightPd = Number(rx.pdRight);
    const leftPd = Number(rx.pdLeft);
    if (!rx.pdRight?.trim() || !Number.isFinite(rightPd) || rightPd < 25 || rightPd > 40) {
      errors.push('Please select a valid Right Eye (OD) Pupillary Distance (25.0–40.0 mm).');
    }
    if (!rx.pdLeft?.trim() || !Number.isFinite(leftPd) || leftPd < 25 || leftPd > 40) {
      errors.push('Please select a valid Left Eye (OS) Pupillary Distance (25.0–40.0 mm).');
    }
  }

  return { valid: errors.length === 0, errors };
}

export function normalizePrescriptionForUsage(
  rx: PrescriptionData,
  usageId: LensUsageId
): PrescriptionData {
  const usage = USAGE_OPTIONS.find((u) => u.id === usageId);
  if (!usage?.requiresRx) {
    return {
      method: 'non-rx',
      od: { sph: '0.00', cyl: '0.00', axis: '', add: 'None' },
      os: { sph: '0.00', cyl: '0.00', axis: '', add: 'None' },
      pdMode: rx.pdMode,
      pdSingle: rx.pdSingle,
      pdRight: rx.pdRight,
      pdLeft: rx.pdLeft,
    };
  }

  if (rx.method === 'later') {
    return {
      method: 'later',
      od: { sph: '0.00', cyl: '0.00', axis: '', add: 'None' },
      os: { sph: '0.00', cyl: '0.00', axis: '', add: 'None' },
      pdMode: rx.pdMode,
      pdSingle: rx.pdSingle,
      pdRight: rx.pdRight,
      pdLeft: rx.pdLeft,
      clinicName: rx.clinicName?.trim() || undefined,
    };
  }

  if (rx.method === 'upload') {
    return {
      method: 'upload',
      od: { sph: '0.00', cyl: '0.00', axis: '', add: 'None' },
      os: { sph: '0.00', cyl: '0.00', axis: '', add: 'None' },
      pdMode: rx.pdMode,
      pdSingle: rx.pdSingle,
      pdRight: rx.pdRight,
      pdLeft: rx.pdLeft,
      uploadedFileName: rx.uploadedFileName?.trim() || undefined,
      uploadedFileSize: rx.uploadedFileSize?.trim() || undefined,
      uploadedFileBytes: rx.uploadedFileBytes,
      uploadedFileType: rx.uploadedFileType?.trim() || undefined,
      uploadedFileStored: false,
      clinicName: rx.clinicName?.trim() || undefined,
    };
  }

  const normalizeEye = (eye: PrescriptionData['od']) => {
    const cylVal = parseFloat(eye.cyl);
    const hasCyl = !Number.isNaN(cylVal) && Math.abs(cylVal) > 0;
    return {
      sph: eye.sph,
      cyl: eye.cyl,
      axis: hasCyl ? eye.axis.trim() : '',
      add: usage.requiresAdd ? eye.add : 'None',
    };
  };

  return {
    method: 'manual',
    od: normalizeEye(rx.od),
    os: normalizeEye(rx.os),
    pdMode: rx.pdMode,
    pdSingle: rx.pdSingle,
    pdRight: rx.pdRight,
    pdLeft: rx.pdLeft,
  };
}

function formatSingleEyeSummary(
  label: 'OD' | 'OS',
  eye: PrescriptionData['od'],
  includeAdd: boolean
): string {
  const cylVal = parseFloat(eye.cyl);
  const cylPart =
    !Number.isNaN(cylVal) && Math.abs(cylVal) > 0
      ? ` (${eye.cyl} x ${eye.axis})`
      : '';
  const addPart =
    includeAdd && eye.add && eye.add !== 'None' ? ` ADD ${eye.add}` : '';
  return `${label} ${eye.sph}${cylPart}${addPart}`;
}

export function formatPrescriptionSummary(
  rx: PrescriptionData,
  usageId: LensUsageId
): string {
  const usage = USAGE_OPTIONS.find((u) => u.id === usageId);
  if (!usage?.requiresRx) return 'Non-prescription (Plano)';
  if (rx.method === 'later') return 'Provide Prescription Later';
  if (rx.method === 'upload') {
    const fileLabel = rx.uploadedFileName || 'RX File';
    const sizeLabel = rx.uploadedFileSize ? ` (${rx.uploadedFileSize})` : '';
    return `Selected file (not uploaded/stored): ${fileLabel}${sizeLabel}`;
  }

  const pdText =
    rx.pdMode === 'single'
      ? `PD ${rx.pdSingle} mm`
      : `PD R ${rx.pdRight} / L ${rx.pdLeft} mm`;

  return `${formatSingleEyeSummary('OD', rx.od, usage.requiresAdd)} / ${formatSingleEyeSummary(
    'OS',
    rx.os,
    usage.requiresAdd
  )} · ${pdText}`;
}

export function serializePrescriptionKey(
  rx: PrescriptionData,
  usageId: LensUsageId
): string {
  const normalized = normalizePrescriptionForUsage(rx, usageId);
  if (normalized.method === 'non-rx') return 'non-rx';
  if (normalized.method === 'later') {
    return `later:${normalized.clinicName || ''}`;
  }
  if (normalized.method === 'upload') {
    return [
      'upload',
      normalized.uploadedFileName || '',
      normalized.uploadedFileBytes ?? '',
      normalized.uploadedFileType || '',
      normalized.clinicName || '',
    ].join(':');
  }
  return [
    'manual',
    `od:${normalized.od.sph}/${normalized.od.cyl}/${normalized.od.axis}/${normalized.od.add}`,
    `os:${normalized.os.sph}/${normalized.os.cyl}/${normalized.os.axis}/${normalized.os.add}`,
    normalized.pdMode === 'single'
      ? `pd1:${normalized.pdSingle}`
      : `pd2:${normalized.pdRight}/${normalized.pdLeft}`,
  ].join(':');
}

export function formatStructuredPrescriptionLines(
  rx: PrescriptionData | undefined,
  fallbackSummary: string
): string[] {
  if (!rx) return [fallbackSummary];
  if (rx.method === 'non-rx') return ['Non-prescription (Plano zero-power lenses)'];
  if (rx.method === 'later') {
    return [
      'Provide Prescription Later',
      ...(rx.clinicName ? [`Clinic: ${rx.clinicName}`] : []),
    ];
  }
  if (rx.method === 'upload') {
    const lines = [
      `File selected (metadata only — not uploaded/stored): ${
        rx.uploadedFileName || 'RX File'
      }${rx.uploadedFileSize ? ` · ${rx.uploadedFileSize}` : ''}`,
    ];
    if (rx.clinicName) {
      lines.push(`Clinic: ${rx.clinicName}`);
    }
    return lines;
  }

  const formatEyeDetail = (eyeLabel: string, eye: PrescriptionData['od']) => {
    const parts = [`SPH ${eye.sph}`, `CYL ${eye.cyl}`];
    if (Math.abs(parseFloat(eye.cyl) || 0) > 0 && eye.axis) {
      parts.push(`AXIS ${eye.axis}°`);
    }
    if (eye.add && eye.add !== 'None') {
      parts.push(`ADD ${eye.add}`);
    }
    return `${eyeLabel}: ${parts.join(' · ')}`;
  };

  const pdLine =
    rx.pdMode === 'single'
      ? `PD (Single): ${rx.pdSingle} mm`
      : `PD (Dual): OD ${rx.pdRight} mm / OS ${rx.pdLeft} mm`;

  return [
    formatEyeDetail('OD (Right)', rx.od),
    formatEyeDetail('OS (Left)', rx.os),
    pdLine,
  ];
}

export function getRecommendedHighIndex(rx: PrescriptionData): LensIndexId {
  if (rx.method !== 'manual') return '1.57-standard';
  const maxAbsSph = Math.max(
    Math.abs(parseFloat(rx.od.sph) || 0),
    Math.abs(parseFloat(rx.os.sph) || 0)
  );
  if (maxAbsSph >= 5.0) return '1.67-ultra';
  if (maxAbsSph >= 2.25) return '1.61-high';
  return '1.57-standard';
}

export function hasStrongRxWarning(rx: PrescriptionData): boolean {
  if (rx.method === 'later') return true;
  if (rx.method !== 'manual') return false;
  const maxAbsSph = Math.max(
    Math.abs(parseFloat(rx.od.sph) || 0),
    Math.abs(parseFloat(rx.os.sph) || 0)
  );
  return maxAbsSph >= 4.0;
}
