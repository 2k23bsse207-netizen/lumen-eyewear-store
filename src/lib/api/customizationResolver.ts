import { ApiError } from '@/lib/api/response';
import { connectToDatabase } from '@/lib/db/mongoose';
import {
  CustomizationOptionModel,
  type ICustomizationOption,
} from '@/models/CustomizationOption';
import {
  ENGRAVING_FONTS,
  normalizeEngravingConfig,
} from '@/lib/lensConfig';
import { resolveSwatchFramePrice } from '@/lib/productVariants';
import { roundCurrency } from '@/lib/quickViewPricing';
import {
  normalizeOptionCode,
  type AddOnOptionConfig,
  type CustomizationGroup,
  type EngravingOptionConfig,
  type LensTypeOptionConfig,
  type PolarizationOptionConfig,
  type QuickSelectOptionConfig,
  type UsageOptionConfig,
} from '@/types/customization';
import type {
  EngravingConfig,
  EyewearProduct,
  ProductCustomizationDefaults,
  ProductCustomizationRecommendedUpgrades,
  ProductCustomizationSettings,
} from '@/types/eyewear';

export type CustomizationErrorCode =
  | 'CONFIG_UNAVAILABLE'
  | 'OPTION_NOT_FOUND'
  | 'OPTION_INACTIVE'
  | 'OPTION_OUT_OF_SCOPE'
  | 'OPTION_INCOMPATIBLE'
  | 'INVALID_SELECTION';

export class CustomizationConfigError extends ApiError {
  readonly code: CustomizationErrorCode;
  readonly group?: CustomizationGroup;
  readonly optionCode?: string;

  constructor(
    code: CustomizationErrorCode,
    message: string,
    status: number,
    meta?: { group?: CustomizationGroup; optionCode?: string }
  ) {
    super(message, status);
    this.name = 'CustomizationConfigError';
    this.code = code;
    this.group = meta?.group;
    this.optionCode = meta?.optionCode;
  }
}

export interface CustomizationProductScope {
  id?: string;
  sourceId?: string;
  slug?: string;
  categoryTags?: string[];
  customizationSettings?: ProductCustomizationSettings;
}

export interface CustomizationSelectionContext {
  usageCode?: string;
  lensTypeCode?: string;
  lensIndexCode?: string;
  coatingCode?: string;
  isPolarized?: boolean;
  requiresRx?: boolean;
}

export interface CustomizationCatalog {
  version: number;
  loadedAt: number;
  options: ICustomizationOption[];
  byGroup: Map<CustomizationGroup, ICustomizationOption[]>;
  byGroupAndCode: Map<string, ICustomizationOption>;
}

export interface CustomizationCacheStatus {
  cached: boolean;
  version: number;
  loadedAt: number | null;
  optionCount: number;
  ttlMs: number;
  inFlight: boolean;
}

export interface ResolvedCustomizationConfiguration {
  unitPrice: number;
  usageCode: string;
  usageLabel: string;
  lensTypeCode: string;
  lensTypeLabel: string;
  tintColor?: string;
  isPolarized: boolean;
  lensIndexCode: string;
  lensIndexLabel: string;
  coatingCode: string;
  coatingLabel: string;
  insideEngraving: boolean;
  outsideEngraving: boolean;
  engraving?: EngravingConfig;
  extraAddOnCodes: string[];
  enhancementsSummary: string[];
  breakdown: Array<{ label: string; price: number }>;
  catalogVersion: number;
}

export type LegacyOptionStatus = 'active' | 'inactive' | 'missing';

export interface LegacyOptionInspection {
  group: CustomizationGroup;
  code: string;
  status: LegacyOptionStatus;
  optionName?: string;
}

export interface ProductCustomizationOptionItem {
  group: CustomizationGroup;
  code: string;
  name: string;
  description: string;
  badge?: string;
  priceAdd: number;
  displayOrder: number;
  config: ICustomizationOption['config'];
  compatibility: ICustomizationOption['compatibility'];
}

export interface ProductCustomizationPayload {
  productId: string;
  productSlug: string;
  catalogVersion: number;
  groups: {
    usage: ProductCustomizationOptionItem[];
    lensType: ProductCustomizationOptionItem[];
    lensIndex: ProductCustomizationOptionItem[];
    coating: ProductCustomizationOptionItem[];
    polarization: ProductCustomizationOptionItem[];
    addon: ProductCustomizationOptionItem[];
    engraving: ProductCustomizationOptionItem[];
    quickSelect: ProductCustomizationOptionItem[];
  };
  defaults?: ProductCustomizationDefaults;
  recommendedUpgrades?: ProductCustomizationRecommendedUpgrades;
}

export const DEFAULT_CUSTOMIZATION_CACHE_TTL_MS = 60_000;

interface CustomizationCacheState {
  catalog: CustomizationCatalog | null;
  version: number;
  expiresAt: number;
  inFlight: Promise<CustomizationCatalog> | null;
}

declare global {
  var __lumenCustomizationCache: CustomizationCacheState | undefined;
}

const cacheState: CustomizationCacheState = globalThis.__lumenCustomizationCache ?? {
  catalog: null,
  version: 0,
  expiresAt: 0,
  inFlight: null,
};

globalThis.__lumenCustomizationCache = cacheState;

function makeGroupCodeKey(group: CustomizationGroup, code: string): string {
  return `${group}:${normalizeOptionCode(code)}`;
}

function compareOptions(a: ICustomizationOption, b: ICustomizationOption): number {
  const orderDiff = (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
  if (orderDiff !== 0) return orderDiff;
  return a.code.localeCompare(b.code);
}

/**
 * Pure catalog builder for indexing and sorting options by group and `(group, code)`.
 */
export function buildCustomizationCatalog(
  rawOptions: ICustomizationOption[],
  meta?: { version?: number; loadedAt?: number }
): CustomizationCatalog {
  const sorted = [...rawOptions].sort(compareOptions);
  const byGroup = new Map<CustomizationGroup, ICustomizationOption[]>();
  const byGroupAndCode = new Map<string, ICustomizationOption>();

  for (const opt of sorted) {
    const normalizedCode = normalizeOptionCode(opt.code);
    const groupList = byGroup.get(opt.group) ?? [];
    groupList.push(opt);
    byGroup.set(opt.group, groupList);
    byGroupAndCode.set(makeGroupCodeKey(opt.group, normalizedCode), opt);
  }

  return {
    version: meta?.version ?? cacheState.version,
    loadedAt: meta?.loadedAt ?? Date.now(),
    options: sorted,
    byGroup,
    byGroupAndCode,
  };
}

/**
 * Clears the in-memory customization catalog cache and increments its version
 * so the next read loads fresh options from MongoDB.
 */
export function invalidateCustomizationCache(): number {
  cacheState.catalog = null;
  cacheState.expiresAt = 0;
  cacheState.inFlight = null;
  cacheState.version += 1;
  return cacheState.version;
}

export function getCustomizationCacheStatus(
  ttlMs: number = DEFAULT_CUSTOMIZATION_CACHE_TTL_MS
): CustomizationCacheStatus {
  const now = Date.now();
  const isFresh = cacheState.catalog !== null && now < cacheState.expiresAt;
  return {
    cached: isFresh,
    version: cacheState.version,
    loadedAt: cacheState.catalog?.loadedAt ?? null,
    optionCount: cacheState.catalog?.options.length ?? 0,
    ttlMs,
    inFlight: cacheState.inFlight !== null,
  };
}

async function defaultFetchCustomizationOptions(): Promise<ICustomizationOption[]> {
  await connectToDatabase();
  const docs = await CustomizationOptionModel.find({})
    .sort({ group: 1, displayOrder: 1, code: 1 })
    .lean<ICustomizationOption[]>();
  return docs;
}

/**
 * Loads the DB-backed customization catalog with TTL caching and single-flight
 * request deduplication. Fails closed with `CustomizationConfigError` (503) if
 * the database is unavailable or unseeded — never silently falls back to stale
 * or hardcoded prices.
 */
export async function loadCustomizationCatalog(params?: {
  ttlMs?: number;
  forceRefresh?: boolean;
  fetcher?: () => Promise<ICustomizationOption[]>;
}): Promise<CustomizationCatalog> {
  const ttlMs = params?.ttlMs ?? DEFAULT_CUSTOMIZATION_CACHE_TTL_MS;
  const forceRefresh = Boolean(params?.forceRefresh);
  const fetcher = params?.fetcher ?? defaultFetchCustomizationOptions;
  const now = Date.now();

  if (!forceRefresh && cacheState.catalog && now < cacheState.expiresAt) {
    return cacheState.catalog;
  }

  if (!forceRefresh && cacheState.inFlight) {
    return cacheState.inFlight;
  }

  const versionAtStart = cacheState.version;
  const loadPromise = (async () => {
    let docs: ICustomizationOption[];
    try {
      docs = await fetcher();
    } catch (err) {
      if (err instanceof CustomizationConfigError) throw err;
      throw new CustomizationConfigError(
        'CONFIG_UNAVAILABLE',
        'Customization configuration is temporarily unavailable.',
        503
      );
    }

    if (!Array.isArray(docs) || docs.length === 0) {
      throw new CustomizationConfigError(
        'CONFIG_UNAVAILABLE',
        'Customization configuration has not been initialized.',
        503
      );
    }

    const nextVersion = Math.max(cacheState.version, versionAtStart) + 1;
    const catalog = buildCustomizationCatalog(docs, {
      version: nextVersion,
      loadedAt: Date.now(),
    });

    // Only populate cache if no concurrent invalidation happened mid-flight.
    if (cacheState.version === versionAtStart) {
      cacheState.version = nextVersion;
      cacheState.catalog = catalog;
      cacheState.expiresAt = Date.now() + Math.max(0, ttlMs);
    }

    return catalog;
  })();

  cacheState.inFlight = loadPromise;
  try {
    return await loadPromise;
  } finally {
    if (cacheState.inFlight === loadPromise) {
      cacheState.inFlight = null;
    }
  }
}

function getProductOverrideRejectionReason(
  option: ICustomizationOption,
  product?: CustomizationProductScope | null
): string | null {
  const settings = product?.customizationSettings;
  if (!settings) return null;

  const codeNorm = normalizeOptionCode(option.code);

  const allowedList = settings.allowedOptions?.[option.group];
  if (Array.isArray(allowedList) && allowedList.length > 0) {
    const allowedSet = new Set(allowedList.map(normalizeOptionCode));
    if (!allowedSet.has(codeNorm)) {
      return `Customization option "${option.name}" (${option.code}) is not enabled for this product.`;
    }
  }

  const disabledList = settings.disabledOptions?.[option.group];
  if (Array.isArray(disabledList) && disabledList.length > 0) {
    const disabledSet = new Set(disabledList.map(normalizeOptionCode));
    if (disabledSet.has(codeNorm)) {
      return `Customization option "${option.name}" (${option.code}) is disabled for this product.`;
    }
  }

  return null;
}

export function isOptionEnabledForProduct(
  option: ICustomizationOption,
  product?: CustomizationProductScope | null
): boolean {
  return getProductOverrideRejectionReason(option, product) === null;
}

export function isOptionInGlobalScopeForProduct(
  option: ICustomizationOption,
  product?: CustomizationProductScope | null
): boolean {
  if (option.scopeType === 'global') return true;
  if (!product) return false;

  if (option.scopeType === 'category') {
    const productTags = new Set(
      (product.categoryTags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)
    );
    if (productTags.size === 0) return false;
    return option.categoryTags.some((tag) => productTags.has(tag.trim().toLowerCase()));
  }

  if (option.scopeType === 'product') {
    const identifiers = new Set(
      [product.id, product.sourceId, product.slug]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim())
    );
    if (identifiers.size === 0) return false;
    return option.productIds.some((id) => identifiers.has(id.trim()));
  }

  return false;
}

export function isOptionInProductScope(
  option: ICustomizationOption,
  product?: CustomizationProductScope | null
): boolean {
  if (!isOptionInGlobalScopeForProduct(option, product)) return false;
  if (!isOptionEnabledForProduct(option, product)) return false;
  return true;
}

export function checkOptionCompatibility(
  option: ICustomizationOption,
  context: CustomizationSelectionContext
): { compatible: boolean; reason?: string } {
  const rules = option.compatibility;
  if (!rules) return { compatible: true };

  const checkPair = (
    label: string,
    selectedCode: string | undefined,
    allowed?: string[],
    excluded?: string[]
  ): string | null => {
    if (!selectedCode) return null;
    const norm = normalizeOptionCode(selectedCode);
    if (allowed && allowed.length > 0) {
      const allowedSet = new Set(allowed.map(normalizeOptionCode));
      if (!allowedSet.has(norm)) {
        return `"${option.name}" is not compatible with ${label} "${selectedCode}".`;
      }
    }
    if (excluded && excluded.length > 0) {
      const excludedSet = new Set(excluded.map(normalizeOptionCode));
      if (excludedSet.has(norm)) {
        return `"${option.name}" is not compatible with ${label} "${selectedCode}".`;
      }
    }
    return null;
  };

  const errors = [
    checkPair('usage', context.usageCode, rules.allowedUsageCodes, rules.excludedUsageCodes),
    checkPair('lens type', context.lensTypeCode, rules.allowedLensTypeCodes, rules.excludedLensTypeCodes),
    checkPair('lens index', context.lensIndexCode, rules.allowedLensIndexCodes, rules.excludedLensIndexCodes),
    checkPair('coating', context.coatingCode, rules.allowedCoatingCodes, rules.excludedCoatingCodes),
  ].filter((msg): msg is string => Boolean(msg));

  if (errors.length > 0) {
    return { compatible: false, reason: errors[0] };
  }

  if (rules.requiresPolarized === true && context.isPolarized === false) {
    return {
      compatible: false,
      reason: `"${option.name}" requires polarized lenses.`,
    };
  }

  if (rules.requiresRx === true && context.requiresRx === false) {
    return {
      compatible: false,
      reason: `"${option.name}" requires a prescription lens usage.`,
    };
  }

  return { compatible: true };
}

export function getOptionsForGroup(
  catalog: CustomizationCatalog,
  group: CustomizationGroup,
  product?: CustomizationProductScope | null,
  options?: { includeInactive?: boolean; ignoreScope?: boolean }
): ICustomizationOption[] {
  const list = catalog.byGroup.get(group) ?? [];
  return list.filter((opt) => {
    if (!options?.includeInactive && !opt.isActive) return false;
    if (!options?.ignoreScope && !isOptionInProductScope(opt, product)) return false;
    return true;
  });
}

export function getCompatibleOptionsForSelection(
  catalog: CustomizationCatalog,
  group: CustomizationGroup,
  context: CustomizationSelectionContext,
  product?: CustomizationProductScope | null
): ICustomizationOption[] {
  return getOptionsForGroup(catalog, group, product).filter(
    (opt) => checkOptionCompatibility(opt, context).compatible
  );
}

/**
 * Resolves a single option by `(group, code)` and returns a typed error
 * distinguishing missing, inactive/discontinued, out-of-scope, and incompatible.
 */
export function resolveOption(
  catalog: CustomizationCatalog,
  group: CustomizationGroup,
  rawCode: string,
  params?: {
    product?: CustomizationProductScope | null;
    context?: CustomizationSelectionContext;
    allowInactive?: boolean;
  }
): ICustomizationOption {
  const code = normalizeOptionCode(rawCode);
  const found = catalog.byGroupAndCode.get(makeGroupCodeKey(group, code));

  if (!found) {
    throw new CustomizationConfigError(
      'OPTION_NOT_FOUND',
      `Customization option "${code}" in group "${group}" was not found or has been discontinued.`,
      400,
      { group, optionCode: code }
    );
  }

  if (!params?.allowInactive && !found.isActive) {
    throw new CustomizationConfigError(
      'OPTION_INACTIVE',
      `Customization option "${found.name}" (${code}) is currently inactive or discontinued.`,
      400,
      { group, optionCode: code }
    );
  }

  if (params?.product !== undefined && !isOptionInProductScope(found, params.product)) {
    const overrideReason = getProductOverrideRejectionReason(found, params.product);
    throw new CustomizationConfigError(
      'OPTION_OUT_OF_SCOPE',
      overrideReason ??
        `Customization option "${found.name}" (${code}) is not available for this product.`,
      400,
      { group, optionCode: code }
    );
  }

  if (params?.context) {
    const compat = checkOptionCompatibility(found, params.context);
    if (!compat.compatible) {
      throw new CustomizationConfigError(
        'OPTION_INCOMPATIBLE',
        compat.reason || `Customization option "${found.name}" is incompatible with the selected options.`,
        400,
        { group, optionCode: code }
      );
    }
  }

  return found;
}

/**
 * Non-throwing status check for legacy cart/order records referencing options
 * that may have been deactivated or removed over time.
 */
export function inspectLegacyOptionStatus(
  catalog: CustomizationCatalog,
  group: CustomizationGroup,
  rawCode: string
): LegacyOptionInspection {
  const code = normalizeOptionCode(rawCode);
  const found = catalog.byGroupAndCode.get(makeGroupCodeKey(group, code));
  if (!found) {
    return { group, code, status: 'missing' };
  }
  return {
    group,
    code,
    status: found.isActive ? 'active' : 'inactive',
    optionName: found.name,
  };
}

export function resolveQuickSelectPackage(
  catalog: CustomizationCatalog,
  rawIdOrLabel: string,
  product?: CustomizationProductScope | null
): ICustomizationOption | null {
  const trimmed = rawIdOrLabel.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  const allQuick = catalog.byGroup.get('quick-select') ?? [];
  const matched = allQuick.find((opt) => {
    const cfg = opt.config as QuickSelectOptionConfig;
    return (
      normalizeOptionCode(opt.code) === lower ||
      opt.name === trimmed ||
      cfg.pdpLabel === trimmed ||
      cfg.aliases?.includes(trimmed)
    );
  });

  if (!matched) return null;

  if (!matched.isActive) {
    throw new CustomizationConfigError(
      'OPTION_INACTIVE',
      `Lens package "${matched.name}" is currently unavailable.`,
      400,
      { group: 'quick-select', optionCode: matched.code }
    );
  }

  if (product !== undefined && !isOptionInProductScope(matched, product)) {
    const overrideReason = getProductOverrideRejectionReason(matched, product);
    throw new CustomizationConfigError(
      'OPTION_OUT_OF_SCOPE',
      overrideReason ?? `Lens package "${matched.name}" is not available for this product.`,
      400,
      { group: 'quick-select', optionCode: matched.code }
    );
  }

  return matched;
}

function resolveTintColorFromConfig(
  lensTypeConfig: LensTypeOptionConfig,
  rawTint?: string
): string | undefined {
  const choices = lensTypeConfig.tintChoices;
  if (!choices || choices.length === 0) return undefined;
  const candidate = rawTint?.trim();
  if (candidate) {
    const matched = choices.find((t) => t.label === candidate || t.id === candidate);
    if (matched) return matched.label;
  }
  return choices[0].label;
}

export function resolveCustomizationConfiguration(
  catalog: CustomizationCatalog,
  product: Pick<
    EyewearProduct,
    'id' | 'slug' | 'name' | 'price' | 'categoryTags' | 'swatches' | 'customizationSettings'
  > & {
    sourceId?: string;
  },
  input: {
    swatchId: string;
    usageCode: string;
    lensTypeCode: string;
    lensIndexCode: string;
    coatingCode: string;
    tintColor?: string;
    isPolarized?: boolean;
    engraving?: EngravingConfig | null;
    insideEngraving?: boolean;
    outsideEngraving?: boolean;
    extraAddOnCodes?: string[];
  }
): ResolvedCustomizationConfiguration {
  const swatch = product.swatches.find((s) => s.id === input.swatchId);
  if (!swatch) {
    throw new CustomizationConfigError(
      'INVALID_SELECTION',
      `Selected frame finish is unavailable for ${product.name}.`,
      400
    );
  }

  const productScope: CustomizationProductScope = {
    id: product.id,
    sourceId: product.sourceId,
    slug: product.slug,
    categoryTags: product.categoryTags,
    ...(product.customizationSettings
      ? { customizationSettings: product.customizationSettings }
      : {}),
  };

  const usage = resolveOption(catalog, 'usage', input.usageCode, { product: productScope });
  const usageCfg = usage.config as UsageOptionConfig;

  const lensType = resolveOption(catalog, 'lens-type', input.lensTypeCode, {
    product: productScope,
    context: { usageCode: usage.code, requiresRx: usageCfg.requiresRx },
  });
  const lensTypeCfg = lensType.config as LensTypeOptionConfig;

  const baseContext: CustomizationSelectionContext = {
    usageCode: usage.code,
    lensTypeCode: lensType.code,
    requiresRx: usageCfg.requiresRx,
  };

  const lensIndex = resolveOption(catalog, 'lens-index', input.lensIndexCode, {
    product: productScope,
    context: baseContext,
  });

  const coating = resolveOption(catalog, 'coating', input.coatingCode, {
    product: productScope,
    context: { ...baseContext, lensIndexCode: lensIndex.code },
  });

  const wantsPolarized = Boolean(input.isPolarized);
  const isPolarized = Boolean(lensTypeCfg.allowsPolarized && wantsPolarized);
  let polarizedCost = 0;
  let polarizedSummaryLabel = 'Polarized UV400';

  if (isPolarized) {
    const polarizedOpt = catalog.byGroupAndCode.get(
      makeGroupCodeKey('polarization', 'polarized-upgrade')
    );
    if (polarizedOpt) {
      if (!polarizedOpt.isActive) {
        throw new CustomizationConfigError(
          'OPTION_INACTIVE',
          `Polarization upgrade is currently unavailable.`,
          400,
          { group: 'polarization', optionCode: polarizedOpt.code }
        );
      }
      if (!isOptionInProductScope(polarizedOpt, productScope)) {
        const overrideReason = getProductOverrideRejectionReason(polarizedOpt, productScope);
        throw new CustomizationConfigError(
          'OPTION_OUT_OF_SCOPE',
          overrideReason ?? `Polarization upgrade is not available for this product.`,
          400,
          { group: 'polarization', optionCode: polarizedOpt.code }
        );
      }
      const compat = checkOptionCompatibility(polarizedOpt, baseContext);
      if (!compat.compatible) {
        throw new CustomizationConfigError(
          'OPTION_INCOMPATIBLE',
          compat.reason || 'Polarization upgrade is incompatible with the selected lens type.',
          400,
          { group: 'polarization', optionCode: polarizedOpt.code }
        );
      }
      const polCfg = polarizedOpt.config as PolarizationOptionConfig;
      // Single authoritative polarization pricing source: polarized-upgrade.priceAdd
      polarizedCost = roundCurrency(polarizedOpt.priceAdd);
      polarizedSummaryLabel = polCfg.summaryLabel || 'Polarized UV400';
    } else {
      throw new CustomizationConfigError(
        'OPTION_NOT_FOUND',
        'Polarization upgrade option is not configured.',
        400,
        { group: 'polarization', optionCode: 'polarized-upgrade' }
      );
    }
  }

  const fullContext: CustomizationSelectionContext = {
    ...baseContext,
    lensIndexCode: lensIndex.code,
    coatingCode: coating.code,
    isPolarized,
  };

  // Validate engraving against DB engraving options when requested.
  const normalizedEngraving = normalizeEngravingConfig(input.engraving);
  const hasInside = normalizedEngraving
    ? normalizedEngraving.insideEnabled
    : Boolean(input.insideEngraving);
  const hasOutside = normalizedEngraving
    ? normalizedEngraving.outsideEnabled
    : Boolean(input.outsideEngraving);

  let insidePrice = 0;
  let outsidePrice = 0;
  let effectiveEngraving = normalizedEngraving;

  if (hasInside) {
    const insideOpt = resolveOption(catalog, 'engraving', 'engraving-inside', {
      product: productScope,
      context: fullContext,
    });
    const insideCfg = insideOpt.config as EngravingOptionConfig;
    const insideText = normalizedEngraving?.insideText || '';
    if (insideText.length > insideCfg.maxChars) {
      throw new CustomizationConfigError(
        'INVALID_SELECTION',
        `Inside engraving cannot exceed ${insideCfg.maxChars} characters.`,
        400,
        { group: 'engraving', optionCode: insideOpt.code }
      );
    }
    insidePrice = insideOpt.priceAdd;
  }

  if (hasOutside) {
    const outsideOpt = resolveOption(catalog, 'engraving', 'engraving-outside', {
      product: productScope,
      context: fullContext,
    });
    const outsideCfg = outsideOpt.config as EngravingOptionConfig;
    const outsideText = normalizedEngraving?.outsideText || '';
    if (outsideText.length > outsideCfg.maxChars) {
      throw new CustomizationConfigError(
        'INVALID_SELECTION',
        `Outside engraving cannot exceed ${outsideCfg.maxChars} characters.`,
        400,
        { group: 'engraving', optionCode: outsideOpt.code }
      );
    }
    const allowedFonts = outsideCfg.allowedFonts ?? ENGRAVING_FONTS;
    if (
      normalizedEngraving?.outsideFont &&
      !allowedFonts.includes(normalizedEngraving.outsideFont)
    ) {
      throw new CustomizationConfigError(
        'INVALID_SELECTION',
        `Engraving font "${normalizedEngraving.outsideFont}" is not supported.`,
        400,
        { group: 'engraving', optionCode: outsideOpt.code }
      );
    }
    outsidePrice = outsideOpt.priceAdd;
  }

  if (!effectiveEngraving && (hasInside || hasOutside)) {
    effectiveEngraving = normalizeEngravingConfig({
      insideEnabled: hasInside,
      insideText: '',
      outsideEnabled: hasOutside,
      outsideText: '',
      outsideColor: '#7E22CE',
      outsideFont: 'Arial',
    });
  }

  // Validate and price extra add-ons using DB options.
  const uniqueAddOnCodes = Array.from(
    new Set((input.extraAddOnCodes ?? []).map(normalizeOptionCode).filter(Boolean))
  );
  const resolvedAddOns: ICustomizationOption[] = [];
  let addOnsCost = 0;

  for (const addonCode of uniqueAddOnCodes) {
    const addon = resolveOption(catalog, 'addon', addonCode, {
      product: productScope,
      context: fullContext,
    });
    const addonCfg = addon.config as AddOnOptionConfig;
    if (addonCfg.compatibleWith === 'non-sunglass' && lensType.code === 'sunglasses') {
      throw new CustomizationConfigError(
        'OPTION_INCOMPATIBLE',
        `"${addon.name}" is incompatible with sunglasses lenses.`,
        400,
        { group: 'addon', optionCode: addon.code }
      );
    }
    resolvedAddOns.push(addon);
    addOnsCost += addon.priceAdd;
  }

  const baseFramePrice = resolveSwatchFramePrice(product.price, swatch);
  const tintColor = resolveTintColorFromConfig(lensTypeCfg, input.tintColor);
  const lensTypeLabel = `${lensType.name}${tintColor ? ` (${tintColor})` : ''}${
    isPolarized ? ' · Polarized' : ''
  }`;

  const breakdown: Array<{ label: string; price: number }> = [
    {
      label: `${product.name} Frame (${swatch.name})`,
      price: roundCurrency(baseFramePrice),
    },
    { label: `Usage: ${usageCfg.shortTitle}`, price: roundCurrency(usage.priceAdd) },
    {
      label: `Lens: ${lensTypeLabel}`,
      price: roundCurrency(lensType.priceAdd + polarizedCost),
    },
    { label: `Index: ${lensIndex.name}`, price: roundCurrency(lensIndex.priceAdd) },
    { label: `Coating: ${coating.name}`, price: roundCurrency(coating.priceAdd) },
  ];

  const enhancementsSummary: string[] = [];
  if (isPolarized) enhancementsSummary.push(polarizedSummaryLabel);

  if (hasInside) {
    const txt = effectiveEngraving?.insideText || '';
    breakdown.push({
      label: `Inside Engraving${txt ? `: "${txt}"` : ''}`,
      price: roundCurrency(insidePrice),
    });
    enhancementsSummary.push(`Inside engraving${txt ? ` ("${txt}")` : ''}`);
  }

  if (hasOutside) {
    const txt = effectiveEngraving?.outsideText || '';
    const font = effectiveEngraving?.outsideFont || 'Arial';
    breakdown.push({
      label: `Outside Engraving${txt ? `: "${txt}"` : ''}`,
      price: roundCurrency(outsidePrice),
    });
    enhancementsSummary.push(`Outside engraving (${font}${txt ? `, "${txt}"` : ''})`);
  }

  for (const addon of resolvedAddOns) {
    breakdown.push({ label: addon.name, price: roundCurrency(addon.priceAdd) });
    enhancementsSummary.push(addon.name);
  }

  const unitPrice = roundCurrency(
    baseFramePrice +
      usage.priceAdd +
      lensType.priceAdd +
      polarizedCost +
      lensIndex.priceAdd +
      coating.priceAdd +
      insidePrice +
      outsidePrice +
      addOnsCost
  );

  return {
    unitPrice,
    usageCode: usage.code,
    usageLabel: usageCfg.shortTitle,
    lensTypeCode: lensType.code,
    lensTypeLabel,
    ...(tintColor ? { tintColor } : {}),
    isPolarized,
    lensIndexCode: lensIndex.code,
    lensIndexLabel: lensIndex.name,
    coatingCode: coating.code,
    coatingLabel: coating.name,
    insideEngraving: hasInside,
    outsideEngraving: hasOutside,
    ...(effectiveEngraving ? { engraving: effectiveEngraving } : {}),
    extraAddOnCodes: resolvedAddOns.map((a) => a.code),
    enhancementsSummary,
    breakdown,
    catalogVersion: catalog.version,
  };
}

function toProductCustomizationOptionItem(
  opt: ICustomizationOption
): ProductCustomizationOptionItem {
  return {
    group: opt.group,
    code: opt.code,
    name: opt.name,
    description: opt.description,
    ...(opt.badge ? { badge: opt.badge } : {}),
    priceAdd: roundCurrency(opt.priceAdd),
    displayOrder: opt.displayOrder,
    config: opt.config,
    compatibility: opt.compatibility ?? {},
  };
}

/**
 * Serializes all active, scope-filtered, displayOrder-sorted customization options
 * for a given product so PDP, Quick View, and Customizer consume one consistent payload.
 */
export function buildProductCustomizationPayload(
  catalog: CustomizationCatalog,
  product: Pick<EyewearProduct, 'id' | 'slug' | 'categoryTags' | 'customizationSettings'> & {
    sourceId?: string;
  }
): ProductCustomizationPayload {
  const scope: CustomizationProductScope = {
    id: product.id,
    sourceId: product.sourceId,
    slug: product.slug,
    categoryTags: product.categoryTags,
    ...(product.customizationSettings
      ? { customizationSettings: product.customizationSettings }
      : {}),
  };

  const groups = {
    usage: getOptionsForGroup(catalog, 'usage', scope).map(toProductCustomizationOptionItem),
    lensType: getOptionsForGroup(catalog, 'lens-type', scope).map(toProductCustomizationOptionItem),
    lensIndex: getOptionsForGroup(catalog, 'lens-index', scope).map(toProductCustomizationOptionItem),
    coating: getOptionsForGroup(catalog, 'coating', scope).map(toProductCustomizationOptionItem),
    polarization: getOptionsForGroup(catalog, 'polarization', scope).map(toProductCustomizationOptionItem),
    addon: getOptionsForGroup(catalog, 'addon', scope).map(toProductCustomizationOptionItem),
    engraving: getOptionsForGroup(catalog, 'engraving', scope).map(toProductCustomizationOptionItem),
    quickSelect: getOptionsForGroup(catalog, 'quick-select', scope).map(toProductCustomizationOptionItem),
  };

  const rawDefaults = product.customizationSettings?.defaults;
  let defaults: ProductCustomizationDefaults | undefined;
  if (rawDefaults) {
    const hasCode = (list: ProductCustomizationOptionItem[], code?: string) =>
      typeof code === 'string' && list.some((opt) => normalizeOptionCode(opt.code) === normalizeOptionCode(code));
    const filtered: ProductCustomizationDefaults = {
      ...(hasCode(groups.quickSelect, rawDefaults.quickSelectCode)
        ? { quickSelectCode: normalizeOptionCode(rawDefaults.quickSelectCode!) }
        : {}),
      ...(hasCode(groups.usage, rawDefaults.usageCode)
        ? { usageCode: normalizeOptionCode(rawDefaults.usageCode!) }
        : {}),
      ...(hasCode(groups.lensType, rawDefaults.lensTypeCode)
        ? { lensTypeCode: normalizeOptionCode(rawDefaults.lensTypeCode!) }
        : {}),
      ...(hasCode(groups.lensIndex, rawDefaults.lensIndexCode)
        ? { lensIndexCode: normalizeOptionCode(rawDefaults.lensIndexCode!) }
        : {}),
      ...(hasCode(groups.coating, rawDefaults.coatingCode)
        ? { coatingCode: normalizeOptionCode(rawDefaults.coatingCode!) }
        : {}),
      ...(typeof rawDefaults.isPolarized === 'boolean' && groups.polarization.length > 0
        ? { isPolarized: rawDefaults.isPolarized }
        : {}),
    };
    if (Object.keys(filtered).length > 0) {
      defaults = filtered;
    }
  }

  const rawRec = product.customizationSettings?.recommendedUpgrades;
  let recommendedUpgrades: ProductCustomizationRecommendedUpgrades | undefined;
  if (rawRec) {
    const filterCodes = (list: ProductCustomizationOptionItem[], codes?: string[]) => {
      if (!Array.isArray(codes) || codes.length === 0) return undefined;
      const available = new Set(list.map((opt) => normalizeOptionCode(opt.code)));
      const kept = Array.from(
        new Set(codes.map(normalizeOptionCode).filter((c) => available.has(c)))
      );
      return kept.length > 0 ? kept : undefined;
    };
    const filteredRec: ProductCustomizationRecommendedUpgrades = {
      ...(filterCodes(groups.lensType, rawRec.lensTypeCodes)
        ? { lensTypeCodes: filterCodes(groups.lensType, rawRec.lensTypeCodes) }
        : {}),
      ...(filterCodes(groups.lensIndex, rawRec.lensIndexCodes)
        ? { lensIndexCodes: filterCodes(groups.lensIndex, rawRec.lensIndexCodes) }
        : {}),
      ...(filterCodes(groups.coating, rawRec.coatingCodes)
        ? { coatingCodes: filterCodes(groups.coating, rawRec.coatingCodes) }
        : {}),
      ...(filterCodes(groups.addon, rawRec.addonCodes)
        ? { addonCodes: filterCodes(groups.addon, rawRec.addonCodes) }
        : {}),
      ...(filterCodes(groups.quickSelect, rawRec.quickSelectCodes)
        ? { quickSelectCodes: filterCodes(groups.quickSelect, rawRec.quickSelectCodes) }
        : {}),
    };
    if (Object.keys(filteredRec).length > 0) {
      recommendedUpgrades = filteredRec;
    }
  }

  return {
    productId: product.id,
    productSlug: product.slug,
    catalogVersion: catalog.version,
    groups,
    ...(defaults ? { defaults } : {}),
    ...(recommendedUpgrades ? { recommendedUpgrades } : {}),
  };
}
