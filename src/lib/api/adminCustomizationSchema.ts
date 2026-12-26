import { z } from 'zod';
import { ApiError } from '@/lib/api/response';
import { firstIssueMessage } from '@/lib/api/validation';
import {
  CUSTOMIZATION_GROUPS,
  CUSTOMIZATION_SCOPE_TYPES,
  OPTION_CODE_REGEX,
  compatibilityRulesSchema,
  findCompatibilityConflicts,
  normalizeOptionCode,
  validateCustomizationConfigForGroup,
  type CustomizationCompatibilityRules,
  type CustomizationGroup,
  type CustomizationOptionConfig,
  type CustomizationScopeType,
} from '@/types/customization';
import { roundCurrency } from '@/lib/quickViewPricing';

const OBJECT_ID_HEX = /^[0-9a-fA-F]{24}$/;
const TAG_REGEX = /^[a-z0-9][a-z0-9_-]{0,59}$/;
const PRODUCT_ID_REGEX = /^[a-zA-Z0-9_-]{1,120}$/;

export const ADMIN_CUSTOMIZATION_MAX_PRICE = 10_000;
export const ADMIN_CUSTOMIZATION_MAX_ORDER = 10_000;

export function parseCustomizationIdParam(raw: string): string {
  const trimmed = raw.trim();
  if (!OBJECT_ID_HEX.test(trimmed)) {
    throw new ApiError('Invalid customization option identifier.', 400);
  }
  return trimmed;
}

export function parseAdminCustomizationBody<T>(
  schema: z.ZodType<T>,
  raw: unknown
): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(firstIssueMessage(parsed.error), 400);
  }
  return parsed.data;
}

export const adminCustomizationQuerySchema = z
  .object({
    group: z.enum(CUSTOMIZATION_GROUPS).optional(),
    status: z.enum(['all', 'active', 'inactive']).default('all'),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

const categoryTagListSchema = z
  .array(
    z
      .string()
      .trim()
      .toLowerCase()
      .regex(TAG_REGEX, 'Category tags must be lowercase alphanumeric, hyphen, or underscore.')
  )
  .max(40, 'At most 40 category tags are allowed.')
  .transform((tags) => Array.from(new Set(tags)));

const productIdListSchema = z
  .array(
    z
      .string()
      .trim()
      .regex(PRODUCT_ID_REGEX, 'Invalid product identifier in scope.')
  )
  .max(100, 'At most 100 product IDs are allowed.')
  .transform((ids) => Array.from(new Set(ids)));

const priceAddSchema = z
  .number({ message: 'Price must be a valid number.' })
  .finite('Price must be a finite number.')
  .min(0, 'Price cannot be negative.')
  .max(
    ADMIN_CUSTOMIZATION_MAX_PRICE,
    `Price cannot exceed $${ADMIN_CUSTOMIZATION_MAX_PRICE.toLocaleString()}.`
  )
  .transform((val) => roundCurrency(val));

const displayOrderSchema = z
  .number({ message: 'Display order must be a whole number.' })
  .int('Display order must be a whole number.')
  .min(0, 'Display order cannot be negative.')
  .max(ADMIN_CUSTOMIZATION_MAX_ORDER, 'Display order exceeds maximum allowed.');

export const adminCustomizationCreateSchema = z
  .object({
    group: z.enum(CUSTOMIZATION_GROUPS, {
      message: 'Select a valid customization group.',
    }),
    code: z
      .string({ message: 'Option code is required.' })
      .trim()
      .toLowerCase()
      .regex(
        OPTION_CODE_REGEX,
        'Code must be 1–60 lowercase letters, numbers, dots, underscores, or hyphens.'
      ),
    name: z
      .string({ message: 'Option name is required.' })
      .trim()
      .min(1, 'Option name is required.')
      .max(160, 'Option name must be 160 characters or fewer.'),
    description: z
      .string()
      .trim()
      .max(600, 'Description must be 600 characters or fewer.')
      .default(''),
    badge: z
      .string()
      .trim()
      .max(40, 'Badge must be 40 characters or fewer.')
      .optional(),
    priceAdd: priceAddSchema,
    isActive: z.boolean().default(true),
    displayOrder: displayOrderSchema.default(100),
    scopeType: z.enum(CUSTOMIZATION_SCOPE_TYPES).default('global'),
    categoryTags: categoryTagListSchema.default([]),
    productIds: productIdListSchema.default([]),
    config: z.record(z.string(), z.unknown()),
    compatibility: compatibilityRulesSchema.default({}),
  })
  .strict()
  .superRefine((val, ctx) => {
    const cfgCheck = validateCustomizationConfigForGroup(val.group, val.config);
    if (!cfgCheck.valid) {
      ctx.addIssue({
        code: 'custom',
        path: ['config'],
        message: cfgCheck.error || 'Invalid option configuration.',
      });
    }
    const conflict = findCompatibilityConflicts(val.compatibility);
    if (conflict) {
      ctx.addIssue({
        code: 'custom',
        path: ['compatibility'],
        message: conflict,
      });
    }
    if (val.scopeType === 'category' && val.categoryTags.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['categoryTags'],
        message: 'Add at least one category tag for category-scoped options.',
      });
    }
    if (val.scopeType === 'product' && val.productIds.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['productIds'],
        message: 'Select at least one product for product-scoped options.',
      });
    }
  });

export const adminCustomizationUpdateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Option name cannot be empty.')
      .max(160, 'Option name must be 160 characters or fewer.')
      .optional(),
    description: z
      .string()
      .trim()
      .max(600, 'Description must be 600 characters or fewer.')
      .optional(),
    badge: z
      .string()
      .trim()
      .max(40, 'Badge must be 40 characters or fewer.')
      .nullable()
      .optional(),
    priceAdd: priceAddSchema.optional(),
    isActive: z.boolean().optional(),
    displayOrder: displayOrderSchema.optional(),
    scopeType: z.enum(CUSTOMIZATION_SCOPE_TYPES).optional(),
    categoryTags: categoryTagListSchema.optional(),
    productIds: productIdListSchema.optional(),
    config: z.record(z.string(), z.unknown()).optional(),
    compatibility: compatibilityRulesSchema.optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.compatibility) {
      const conflict = findCompatibilityConflicts(val.compatibility);
      if (conflict) {
        ctx.addIssue({
          code: 'custom',
          path: ['compatibility'],
          message: conflict,
        });
      }
    }
  });

export const adminCustomizationStatusSchema = z
  .object({
    isActive: z.boolean({ message: 'isActive boolean is required.' }),
  })
  .strict();

export const adminCustomizationReorderSchema = z
  .object({
    group: z.enum(CUSTOMIZATION_GROUPS, {
      message: 'Select a valid customization group.',
    }),
    orderedIds: z
      .array(
        z
          .string()
          .trim()
          .regex(OBJECT_ID_HEX, 'Invalid option identifier in reorder list.')
      )
      .min(1, 'Provide at least one option to reorder.')
      .max(200, 'Too many options in reorder list.'),
  })
  .strict()
  .superRefine((val, ctx) => {
    const unique = new Set(val.orderedIds);
    if (unique.size !== val.orderedIds.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['orderedIds'],
        message: 'Reorder list contains duplicate option identifiers.',
      });
    }
  });

export function normalizeScopeArrays(
  scopeType: CustomizationScopeType,
  categoryTags: string[],
  productIds: string[]
): { categoryTags: string[]; productIds: string[] } {
  if (scopeType === 'global') {
    return { categoryTags: [], productIds: [] };
  }
  if (scopeType === 'category') {
    const cleaned = Array.from(
      new Set(categoryTags.map((t) => t.trim().toLowerCase()).filter(Boolean))
    );
    if (cleaned.length === 0) {
      throw new ApiError('Add at least one category tag for category-scoped options.', 400);
    }
    return { categoryTags: cleaned, productIds: [] };
  }
  const cleaned = Array.from(new Set(productIds.map((id) => id.trim()).filter(Boolean)));
  if (cleaned.length === 0) {
    throw new ApiError('Select at least one product for product-scoped options.', 400);
  }
  return { categoryTags: [], productIds: cleaned };
}

export function normalizeCompatibilityArrays(
  rules?: CustomizationCompatibilityRules
): CustomizationCompatibilityRules {
  if (!rules) return {};
  const cleanList = (arr?: string[]) => {
    if (!arr || arr.length === 0) return undefined;
    const unique = Array.from(new Set(arr.map(normalizeOptionCode).filter(Boolean)));
    return unique.length > 0 ? unique : undefined;
  };
  const out: CustomizationCompatibilityRules = {};
  const allowedUsageCodes = cleanList(rules.allowedUsageCodes);
  const excludedUsageCodes = cleanList(rules.excludedUsageCodes);
  const allowedLensTypeCodes = cleanList(rules.allowedLensTypeCodes);
  const excludedLensTypeCodes = cleanList(rules.excludedLensTypeCodes);
  const allowedLensIndexCodes = cleanList(rules.allowedLensIndexCodes);
  const excludedLensIndexCodes = cleanList(rules.excludedLensIndexCodes);
  const allowedCoatingCodes = cleanList(rules.allowedCoatingCodes);
  const excludedCoatingCodes = cleanList(rules.excludedCoatingCodes);

  if (allowedUsageCodes) out.allowedUsageCodes = allowedUsageCodes;
  if (excludedUsageCodes) out.excludedUsageCodes = excludedUsageCodes;
  if (allowedLensTypeCodes) out.allowedLensTypeCodes = allowedLensTypeCodes;
  if (excludedLensTypeCodes) out.excludedLensTypeCodes = excludedLensTypeCodes;
  if (allowedLensIndexCodes) out.allowedLensIndexCodes = allowedLensIndexCodes;
  if (excludedLensIndexCodes) out.excludedLensIndexCodes = excludedLensIndexCodes;
  if (allowedCoatingCodes) out.allowedCoatingCodes = allowedCoatingCodes;
  if (excludedCoatingCodes) out.excludedCoatingCodes = excludedCoatingCodes;
  if (typeof rules.requiresPolarized === 'boolean') out.requiresPolarized = rules.requiresPolarized;
  if (typeof rules.requiresRx === 'boolean') out.requiresRx = rules.requiresRx;
  return out;
}

/**
 * Enforces single authoritative pricing source server-side:
 * - For `polarization`: syncs `config.defaultUpcharge` to `priceAdd`.
 * - For `lens-type`: strips `config.polarizedUpcharge` so `polarized-upgrade.priceAdd`
 *   remains the sole authoritative polarization price.
 */
export function normalizeServerOptionConfig(
  group: CustomizationGroup,
  priceAdd: number,
  rawConfig: unknown
): CustomizationOptionConfig {
  const checked = validateCustomizationConfigForGroup(group, rawConfig);
  if (!checked.valid || !checked.data) {
    throw new ApiError(checked.error || 'Invalid option configuration.', 400);
  }
  if (group === 'polarization') {
    const cfg = { ...(checked.data as unknown as Record<string, unknown>) };
    cfg.defaultUpcharge = roundCurrency(priceAdd);
    return cfg as unknown as CustomizationOptionConfig;
  }
  if (group === 'lens-type') {
    const cfg = { ...(checked.data as unknown as Record<string, unknown>) };
    delete cfg.polarizedUpcharge;
    return cfg as unknown as CustomizationOptionConfig;
  }
  return checked.data;
}
