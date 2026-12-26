import type {
  AddOnOptionConfig,
  CoatingOptionConfig,
  CustomizationCompatibilityRules,
  CustomizationGroup,
  CustomizationOptionConfig,
  EngravingOptionConfig,
  LensIndexOptionConfig,
  LensTypeOptionConfig,
  PolarizationOptionConfig,
  QuickSelectOptionConfig,
  UsageOptionConfig,
} from '@/types/customization';
import type {
  EngravingConfig,
  PrescriptionData,
  ProductCustomizationDefaults,
  ProductCustomizationRecommendedUpgrades,
} from '@/types/eyewear';

/**
 * Client-safe mirror of the payload returned by `GET /api/products/[slug]/customization`.
 * Never imports mongoose or server modules.
 */
export interface ProductCustomizationOption {
  group: CustomizationGroup;
  code: string;
  name: string;
  description: string;
  badge?: string;
  priceAdd: number;
  displayOrder: number;
  config: CustomizationOptionConfig;
  compatibility: CustomizationCompatibilityRules;
}

export interface ProductCustomizationCatalog {
  productId: string;
  productSlug: string;
  catalogVersion: number;
  groups: {
    usage: ProductCustomizationOption[];
    lensType: ProductCustomizationOption[];
    lensIndex: ProductCustomizationOption[];
    coating: ProductCustomizationOption[];
    polarization: ProductCustomizationOption[];
    addon: ProductCustomizationOption[];
    engraving: ProductCustomizationOption[];
    quickSelect: ProductCustomizationOption[];
  };
  defaults?: ProductCustomizationDefaults;
  recommendedUpgrades?: ProductCustomizationRecommendedUpgrades;
}

export interface ClientSelectionContext {
  usageCode?: string;
  lensTypeCode?: string;
  lensIndexCode?: string;
  coatingCode?: string;
  isPolarized?: boolean;
  requiresRx?: boolean;
}

function norm(code: string): string {
  return code.trim().toLowerCase();
}

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function safeHexColor(value: string | undefined, fallback = '#64748B'): string {
  const trimmed = value?.trim();
  return trimmed && HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

export function formatOptionAddPrice(priceAdd: number): string {
  if (!Number.isFinite(priceAdd) || priceAdd <= 0) return 'Included';
  return `+$${priceAdd.toFixed(2)}`;
}

const TRAILING_PRICE_SUFFIX_RE = /\s*\((?:included|\+\$?\d+(?:\.\d{1,2})?)\)\s*$/i;

export function formatQuickViewOptionLabel(opt: ProductCustomizationOption): string {
  const cfg = getQuickSelectConfig(opt);
  const rawLabel = (cfg?.pdpLabel?.trim() || opt.name.trim()).replace(
    TRAILING_PRICE_SUFFIX_RE,
    ''
  );
  const priceLabel = formatOptionAddPrice(opt.priceAdd);
  return `${rawLabel} (${priceLabel})`;
}

/**
 * Client-side mirror of `checkOptionCompatibility` in `customizationResolver.ts`.
 * Server remains the authoritative validator on cart/preview/checkout.
 */
export function isOptionCompatibleWithContext(
  option: ProductCustomizationOption,
  context: ClientSelectionContext
): boolean {
  const rules = option.compatibility;
  if (!rules) return true;

  const checkPair = (
    selected: string | undefined,
    allowed?: string[],
    excluded?: string[]
  ): boolean => {
    if (!selected) return true;
    const selectedNorm = norm(selected);
    if (allowed && allowed.length > 0) {
      if (!allowed.some((code) => norm(code) === selectedNorm)) return false;
    }
    if (excluded && excluded.length > 0) {
      if (excluded.some((code) => norm(code) === selectedNorm)) return false;
    }
    return true;
  };

  if (!checkPair(context.usageCode, rules.allowedUsageCodes, rules.excludedUsageCodes)) {
    return false;
  }
  if (
    !checkPair(
      context.lensTypeCode,
      rules.allowedLensTypeCodes,
      rules.excludedLensTypeCodes
    )
  ) {
    return false;
  }
  if (
    !checkPair(
      context.lensIndexCode,
      rules.allowedLensIndexCodes,
      rules.excludedLensIndexCodes
    )
  ) {
    return false;
  }
  if (
    !checkPair(context.coatingCode, rules.allowedCoatingCodes, rules.excludedCoatingCodes)
  ) {
    return false;
  }
  if (rules.requiresPolarized === true && context.isPolarized === false) {
    return false;
  }
  if (rules.requiresRx === true && context.requiresRx === false) {
    return false;
  }
  return true;
}

export function filterCompatibleOptions(
  options: ProductCustomizationOption[],
  context: ClientSelectionContext
): ProductCustomizationOption[] {
  return options.filter((opt) => isOptionCompatibleWithContext(opt, context));
}

export function filterCompatibleAddOns(
  addons: ProductCustomizationOption[],
  context: ClientSelectionContext
): ProductCustomizationOption[] {
  return addons.filter((opt) => {
    if (!isOptionCompatibleWithContext(opt, context)) return false;
    const cfg = opt.config as AddOnOptionConfig;
    if (cfg.compatibleWith === 'non-sunglass' && context.lensTypeCode === 'sunglasses') {
      return false;
    }
    return true;
  });
}

/**
 * Single authoritative polarization upgrade option for the storefront.
 * Prefers `polarized-upgrade`; returns `null` when unavailable/deactivated.
 */
export function getPolarizationOption(
  catalog: ProductCustomizationCatalog | null | undefined,
  context?: ClientSelectionContext
): ProductCustomizationOption | null {
  const list = catalog?.groups.polarization ?? [];
  if (list.length === 0) return null;
  const preferred =
    list.find((opt) => norm(opt.code) === 'polarized-upgrade') ?? list[0] ?? null;
  if (!preferred) return null;
  if (context && !isOptionCompatibleWithContext(preferred, context)) {
    return null;
  }
  return preferred;
}

export function getEngravingOption(
  catalog: ProductCustomizationCatalog | null | undefined,
  placement: 'inside' | 'outside',
  context?: ClientSelectionContext
): ProductCustomizationOption | null {
  const list = catalog?.groups.engraving ?? [];
  const matched =
    list.find((opt) => (opt.config as EngravingOptionConfig).placement === placement) ??
    null;
  if (!matched) return null;
  if (context && !isOptionCompatibleWithContext(matched, context)) {
    return null;
  }
  return matched;
}

export function getUsageConfig(opt: ProductCustomizationOption): UsageOptionConfig {
  return opt.config as UsageOptionConfig;
}

export function getLensTypeConfig(opt: ProductCustomizationOption): LensTypeOptionConfig {
  return opt.config as LensTypeOptionConfig;
}

export function getLensIndexConfig(opt: ProductCustomizationOption): LensIndexOptionConfig {
  return opt.config as LensIndexOptionConfig;
}

export function getCoatingConfig(opt: ProductCustomizationOption): CoatingOptionConfig {
  return opt.config as CoatingOptionConfig;
}

export function getPolarizationConfig(
  opt: ProductCustomizationOption
): PolarizationOptionConfig {
  return opt.config as PolarizationOptionConfig;
}

export function getEngravingConfig(
  opt: ProductCustomizationOption
): EngravingOptionConfig {
  return opt.config as EngravingOptionConfig;
}

export function getQuickSelectConfig(
  opt: ProductCustomizationOption
): QuickSelectOptionConfig {
  return opt.config as QuickSelectOptionConfig;
}

export function getStartingPriceLabel(options: ProductCustomizationOption[]): string | null {
  if (options.length === 0) return null;
  const min = Math.min(...options.map((o) => o.priceAdd));
  if (!Number.isFinite(min) || min <= 0) return 'Included ($0)';
  return `+$${min.toFixed(2)}`;
}

export function buildUsageComparisonRows(usageOptions: ProductCustomizationOption[]): Array<{
  metric: string;
  single: string;
  progressive: string;
  readers: string;
  nonRx: string;
}> {
  const singleOpts = usageOptions.filter((o) => getUsageConfig(o).usageGroup === 'single-vision');
  const progOpts = usageOptions.filter((o) => getUsageConfig(o).usageGroup === 'progressive');
  const readerOpts = usageOptions.filter((o) => getUsageConfig(o).usageGroup === 'readers');
  const nonRxOpts = usageOptions.filter((o) => getUsageConfig(o).usageGroup === 'non-prescription');

  return [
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
      single: getStartingPriceLabel(singleOpts) ?? 'Unavailable',
      progressive: getStartingPriceLabel(progOpts) ?? 'Unavailable',
      readers: getStartingPriceLabel(readerOpts) ?? 'Unavailable',
      nonRx: getStartingPriceLabel(nonRxOpts) ?? 'Unavailable',
    },
  ];
}

export function normalizePrescriptionForUsageMeta(
  rx: PrescriptionData,
  usageMeta: { requiresRx: boolean; requiresAdd: boolean }
): PrescriptionData {
  if (!usageMeta.requiresRx) {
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
      add: usageMeta.requiresAdd ? eye.add : 'None',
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

function formatEyeSummary(
  label: 'OD' | 'OS',
  eye: PrescriptionData['od'],
  includeAdd: boolean
): string {
  const cylVal = parseFloat(eye.cyl);
  const cylPart =
    !Number.isNaN(cylVal) && Math.abs(cylVal) > 0 ? ` (${eye.cyl} x ${eye.axis})` : '';
  const addPart = includeAdd && eye.add && eye.add !== 'None' ? ` ADD ${eye.add}` : '';
  return `${label} ${eye.sph}${cylPart}${addPart}`;
}

export function formatPrescriptionSummaryForUsage(
  rx: PrescriptionData,
  usageMeta: { requiresRx: boolean; requiresAdd: boolean }
): string {
  if (!usageMeta.requiresRx) return 'Non-prescription (Plano)';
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
  return `${formatEyeSummary('OD', rx.od, usageMeta.requiresAdd)} / ${formatEyeSummary(
    'OS',
    rx.os,
    usageMeta.requiresAdd
  )} · ${pdText}`;
}

export function serializePrescriptionKeyForUsage(
  rx: PrescriptionData,
  usageMeta: { requiresRx: boolean; requiresAdd: boolean }
): string {
  const normalized = normalizePrescriptionForUsageMeta(rx, usageMeta);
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

export function getRecommendedHighIndexCode(
  rx: PrescriptionData,
  indexOptions: ProductCustomizationOption[]
): string | null {
  if (indexOptions.length === 0) return null;
  if (rx.method !== 'manual') {
    return indexOptions.find((o) => o.code === '1.57-standard')?.code ?? null;
  }
  const maxAbsSph = Math.max(
    Math.abs(parseFloat(rx.od.sph) || 0),
    Math.abs(parseFloat(rx.os.sph) || 0)
  );
  const target =
    maxAbsSph >= 5.0
      ? '1.67-ultra'
      : maxAbsSph >= 2.25
      ? '1.61-high'
      : '1.57-standard';
  return indexOptions.some((o) => o.code === target) ? target : null;
}

export function normalizeEngravingForOptions(
  engraving: EngravingConfig,
  insideOpt: ProductCustomizationOption | null,
  outsideOpt: ProductCustomizationOption | null
): EngravingConfig | undefined {
  const insideEnabled = Boolean(insideOpt && engraving.insideEnabled);
  const outsideEnabled = Boolean(outsideOpt && engraving.outsideEnabled);
  if (!insideEnabled && !outsideEnabled) return undefined;

  const insideMax = insideOpt ? getEngravingConfig(insideOpt).maxChars : 15;
  const outsideCfg = outsideOpt ? getEngravingConfig(outsideOpt) : null;
  const outsideMax = outsideCfg?.maxChars ?? 15;
  const allowedFonts = outsideCfg?.allowedFonts;
  const fallbackFont: EngravingConfig['outsideFont'] =
    allowedFonts && allowedFonts.length > 0 ? allowedFonts[0]! : 'Arial';
  const outsideFont =
    allowedFonts && allowedFonts.includes(engraving.outsideFont)
      ? engraving.outsideFont
      : fallbackFont;
  const defaultColor =
    outsideCfg?.defaultColorHex ??
    outsideCfg?.allowedColors?.[0]?.hex ??
    '#7E22CE';
  const allowedColors = outsideCfg?.allowedColors;
  const outsideColor =
    allowedColors && allowedColors.length > 0
      ? allowedColors.some((c) => c.hex.toLowerCase() === engraving.outsideColor.toLowerCase())
        ? engraving.outsideColor
        : defaultColor
      : engraving.outsideColor?.trim() || defaultColor;

  return {
    insideEnabled,
    insideText: insideEnabled ? engraving.insideText.trim().slice(0, insideMax) : '',
    outsideEnabled,
    outsideText: outsideEnabled ? engraving.outsideText.trim().slice(0, outsideMax) : '',
    outsideColor,
    outsideFont,
  };
}
