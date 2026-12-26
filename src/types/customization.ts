import { z } from 'zod';
import type { EngravingConfig, LensTintType } from '@/types/eyewear';

export const CUSTOMIZATION_GROUPS = [
  'usage',
  'lens-type',
  'lens-index',
  'coating',
  'polarization',
  'addon',
  'engraving',
  'quick-select',
] as const;

export type CustomizationGroup = (typeof CUSTOMIZATION_GROUPS)[number];

export const CUSTOMIZATION_SCOPE_TYPES = ['global', 'category', 'product'] as const;
export type CustomizationScopeType = (typeof CUSTOMIZATION_SCOPE_TYPES)[number];

/**
 * Validates immutable customization option codes.
 * Allows lowercase alphanumeric plus `.`, `_`, and `-` (e.g. `1.57-standard`,
 * `fl-41`, `ar-hydrophobic`, `polarized-upgrade`).
 */
export const OPTION_CODE_REGEX = /^[a-z0-9][a-z0-9._-]{0,59}$/;

export function isValidOptionCode(value: unknown): value is string {
  return typeof value === 'string' && OPTION_CODE_REGEX.test(value.trim());
}

export function normalizeOptionCode(value: string): string {
  return value.trim().toLowerCase();
}

export interface CustomizationTintChoice {
  id: string;
  label: string;
  hex: string;
}

export interface CustomizationColorChoice {
  id: string;
  label: string;
  hex: string;
}

export interface UsageOptionConfig {
  usageGroup: 'single-vision' | 'progressive' | 'readers' | 'bifocal' | 'non-prescription';
  shortTitle: string;
  bullets: string[];
  requiresRx: boolean;
  requiresAdd: boolean;
}

export interface LensTypeOptionConfig {
  previewTint: LensTintType;
  highlightNote?: string;
  tintChoices?: CustomizationTintChoice[];
  allowsPolarized?: boolean;
  polarizedUpcharge?: number;
  forcesIdGuardCoating?: boolean;
}

export interface LensIndexOptionConfig {
  thicknessNote: string;
  recommendedSphRange: string;
}

export interface CoatingOptionConfig {
  bullets: string[];
}

export interface PolarizationOptionConfig {
  defaultUpcharge: number;
  summaryLabel: string;
}

export interface AddOnOptionConfig {
  compatibleWith: 'non-sunglass' | 'all';
}

export interface EngravingOptionConfig {
  placement: 'inside' | 'outside';
  maxChars: number;
  allowedFonts?: EngravingConfig['outsideFont'][];
  allowedColors?: CustomizationColorChoice[];
  defaultColorHex?: string;
}

export interface QuickSelectOptionConfig {
  pdpLabel: string;
  subtitle: string;
  tint: LensTintType;
  showInQuickView: boolean;
  aliases?: string[];
}

export type CustomizationConfigByGroup = {
  usage: UsageOptionConfig;
  'lens-type': LensTypeOptionConfig;
  'lens-index': LensIndexOptionConfig;
  coating: CoatingOptionConfig;
  polarization: PolarizationOptionConfig;
  addon: AddOnOptionConfig;
  engraving: EngravingOptionConfig;
  'quick-select': QuickSelectOptionConfig;
};

export type CustomizationOptionConfig =
  CustomizationConfigByGroup[keyof CustomizationConfigByGroup];

export interface CustomizationCompatibilityRules {
  allowedUsageCodes?: string[];
  excludedUsageCodes?: string[];
  allowedLensTypeCodes?: string[];
  excludedLensTypeCodes?: string[];
  allowedLensIndexCodes?: string[];
  excludedLensIndexCodes?: string[];
  allowedCoatingCodes?: string[];
  excludedCoatingCodes?: string[];
  requiresPolarized?: boolean;
  requiresRx?: boolean;
}

export interface CustomizationOptionDTO {
  id?: string;
  group: CustomizationGroup;
  code: string;
  name: string;
  description: string;
  badge?: string;
  priceAdd: number;
  isActive: boolean;
  displayOrder: number;
  scopeType: CustomizationScopeType;
  categoryTags: string[];
  productIds: string[];
  config: CustomizationOptionConfig;
  compatibility: CustomizationCompatibilityRules;
}

const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

const LENS_TINT_VALUES: [LensTintType, ...LensTintType[]] = [
  'clear',
  'sun-green',
  'bluelight',
  'sport-iridium',
  'transition-amber',
  'rose-tint',
];

const ENGRAVING_FONT_VALUES: [
  EngravingConfig['outsideFont'],
  ...EngravingConfig['outsideFont'][],
] = ['Arial', 'Times', 'Script', 'Calligraphy'];

const optionCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(OPTION_CODE_REGEX, 'Invalid option code format.');

const colorChoiceSchema = z
  .object({
    id: z.string().trim().min(1).max(60),
    label: z.string().trim().min(1).max(120),
    hex: z.string().trim().regex(HEX_COLOR_REGEX, 'Color hex must be a valid 6-digit hex color.'),
  })
  .strict();

export const usageConfigSchema = z
  .object({
    usageGroup: z.enum(['single-vision', 'progressive', 'readers', 'bifocal', 'non-prescription']),
    shortTitle: z.string().trim().min(1).max(120),
    bullets: z.array(z.string().trim().min(1).max(240)).max(12),
    requiresRx: z.boolean(),
    requiresAdd: z.boolean(),
  })
  .strict();

export const lensTypeConfigSchema = z
  .object({
    previewTint: z.enum(LENS_TINT_VALUES),
    highlightNote: z.string().trim().max(200).optional(),
    tintChoices: z.array(colorChoiceSchema).max(20).optional(),
    allowsPolarized: z.boolean().optional(),
    polarizedUpcharge: z.number().finite().min(0).max(1000).optional(),
    forcesIdGuardCoating: z.boolean().optional(),
  })
  .strict();

export const lensIndexConfigSchema = z
  .object({
    thicknessNote: z.string().trim().min(1).max(240),
    recommendedSphRange: z.string().trim().min(1).max(120),
  })
  .strict();

export const coatingConfigSchema = z
  .object({
    bullets: z.array(z.string().trim().min(1).max(240)).max(12),
  })
  .strict();

export const polarizationConfigSchema = z
  .object({
    defaultUpcharge: z.number().finite().min(0).max(1000),
    summaryLabel: z.string().trim().min(1).max(120),
  })
  .strict();

export const addOnConfigSchema = z
  .object({
    compatibleWith: z.enum(['non-sunglass', 'all']),
  })
  .strict();

export const engravingConfigSchema = z
  .object({
    placement: z.enum(['inside', 'outside']),
    maxChars: z.number().int().min(1).max(60),
    allowedFonts: z.array(z.enum(ENGRAVING_FONT_VALUES)).min(1).max(10).optional(),
    allowedColors: z.array(colorChoiceSchema).min(1).max(30).optional(),
    defaultColorHex: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, 'Default color hex must be a valid 6-digit hex color.')
      .optional(),
  })
  .strict();

export const quickSelectConfigSchema = z
  .object({
    pdpLabel: z.string().trim().min(1).max(160),
    subtitle: z.string().trim().min(1).max(240),
    tint: z.enum(LENS_TINT_VALUES),
    showInQuickView: z.boolean(),
    aliases: z.array(z.string().trim().min(1).max(160)).max(10).optional(),
  })
  .strict();

export const compatibilityRulesSchema = z
  .object({
    allowedUsageCodes: z.array(optionCodeSchema).max(50).optional(),
    excludedUsageCodes: z.array(optionCodeSchema).max(50).optional(),
    allowedLensTypeCodes: z.array(optionCodeSchema).max(50).optional(),
    excludedLensTypeCodes: z.array(optionCodeSchema).max(50).optional(),
    allowedLensIndexCodes: z.array(optionCodeSchema).max(50).optional(),
    excludedLensIndexCodes: z.array(optionCodeSchema).max(50).optional(),
    allowedCoatingCodes: z.array(optionCodeSchema).max(50).optional(),
    excludedCoatingCodes: z.array(optionCodeSchema).max(50).optional(),
    requiresPolarized: z.boolean().optional(),
    requiresRx: z.boolean().optional(),
  })
  .strict();

export const CONFIG_SCHEMAS_BY_GROUP: Record<CustomizationGroup, z.ZodTypeAny> = {
  usage: usageConfigSchema,
  'lens-type': lensTypeConfigSchema,
  'lens-index': lensIndexConfigSchema,
  coating: coatingConfigSchema,
  polarization: polarizationConfigSchema,
  addon: addOnConfigSchema,
  engraving: engravingConfigSchema,
  'quick-select': quickSelectConfigSchema,
};

export function validateCustomizationConfigForGroup(
  group: CustomizationGroup,
  config: unknown
): { valid: boolean; data?: CustomizationOptionConfig; error?: string } {
  const schema = CONFIG_SCHEMAS_BY_GROUP[group];
  if (!schema) {
    return { valid: false, error: `Unknown customization group "${String(group)}".` };
  }
  const parsed = schema.safeParse(config);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const path = firstIssue?.path.join('.') || 'config';
    return {
      valid: false,
      error: `Invalid ${group} config (${path}): ${firstIssue?.message || 'validation failed'}`,
    };
  }
  return { valid: true, data: parsed.data as CustomizationOptionConfig };
}

export function findCompatibilityConflicts(
  rules?: CustomizationCompatibilityRules | null
): string | null {
  if (!rules) return null;
  const pairs: Array<[string, string[] | undefined, string[] | undefined]> = [
    ['usage', rules.allowedUsageCodes, rules.excludedUsageCodes],
    ['lens-type', rules.allowedLensTypeCodes, rules.excludedLensTypeCodes],
    ['lens-index', rules.allowedLensIndexCodes, rules.excludedLensIndexCodes],
    ['coating', rules.allowedCoatingCodes, rules.excludedCoatingCodes],
  ];

  for (const [label, allowed, excluded] of pairs) {
    if (!allowed?.length || !excluded?.length) continue;
    const excludedSet = new Set(excluded.map(normalizeOptionCode));
    for (const code of allowed) {
      if (excludedSet.has(normalizeOptionCode(code))) {
        return `Compatibility conflict for ${label}: code "${code}" cannot be both allowed and excluded.`;
      }
    }
  }
  return null;
}
