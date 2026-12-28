import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_POLARIZED_UPCHARGE,
  ENGRAVING_COLORS,
  ENGRAVING_FONTS,
  ENGRAVING_INSIDE_PRICE,
  ENGRAVING_MAX_CHARS,
  ENGRAVING_OUTSIDE_PRICE,
  EXTRA_ADD_ONS,
  LENS_COATING_OPTIONS,
  LENS_INDEX_OPTIONS,
  LENS_TYPE_OPTIONS,
  USAGE_OPTIONS,
} from '@/lib/lensConfig';
import { LENS_PACKAGE_OPTIONS } from '@/lib/quickViewPricing';
import { connectToDatabase, mongoose } from '@/lib/db/mongoose';
import { loadLocalEnvFiles } from '@/lib/db/seed';
import {
  CustomizationOptionModel,
  type ICustomizationOption,
} from '@/models/CustomizationOption';
import type { CustomizationGroup } from '@/types/customization';

export interface SeedCustomizationCounts {
  totalSource: number;
  inserted: number;
  unchanged: number;
  totalInDb: number;
  byGroup: Record<CustomizationGroup, number>;
}

export interface SeedCustomizationResult {
  dryRun: boolean;
  options: SeedCustomizationCounts;
  indexesEnsured: string[];
  notes: string[];
}

export interface CustomizationSeedStore {
  ensureIndexes?(): Promise<string[]>;
  existsByGroupAndCode(group: CustomizationGroup, code: string): Promise<boolean>;
  insertValidated(option: ICustomizationOption): Promise<void>;
  countAll(): Promise<number>;
}

const PROGRESSIVE_USAGE_CODES = USAGE_OPTIONS.filter(
  (u) => u.group === 'progressive'
).map((u) => u.id);

/**
 * System configuration seed (NOT demo catalog data).
 * Independent of `ALLOW_DEMO_SEED` / `--demo`: safe to run idempotently to
 * initialize missing Lens Customization rules without modifying admin edits.
 *
 * Pure builder producing all 32 existing Lumen customization options with exact
 * codes, names, descriptions, prices, typed configs, display order, and
 * compatibility rules matching `src/lib/lensConfig.ts` and `src/lib/quickViewPricing.ts`.
 */
export function buildSeedCustomizationOptions(): ICustomizationOption[] {
  const options: ICustomizationOption[] = [];

  // 1. Lens usage options (8)
  USAGE_OPTIONS.forEach((usage, idx) => {
    options.push({
      group: 'usage',
      code: usage.id,
      name: usage.title,
      description: usage.subtitle,
      ...(usage.badge ? { badge: usage.badge } : {}),
      priceAdd: usage.priceAdd,
      isActive: true,
      displayOrder: (idx + 1) * 10,
      scopeType: 'global',
      categoryTags: [],
      productIds: [],
      config: {
        usageGroup: usage.group,
        shortTitle: usage.shortTitle,
        bullets: [...usage.bullets],
        requiresRx: usage.requiresRx,
        requiresAdd: usage.requiresAdd,
      },
      compatibility: {},
    });
  });

  // 2. Lens types & tint options (7)
  LENS_TYPE_OPTIONS.forEach((lensType, idx) => {
    options.push({
      group: 'lens-type',
      code: lensType.id,
      name: lensType.title,
      description: lensType.subtitle,
      ...(lensType.badge ? { badge: lensType.badge } : {}),
      priceAdd: lensType.priceAdd,
      isActive: true,
      displayOrder: (idx + 1) * 10,
      scopeType: 'global',
      categoryTags: [],
      productIds: [],
      config: {
        previewTint: lensType.previewTint,
        ...(lensType.highlightNote ? { highlightNote: lensType.highlightNote } : {}),
        ...(lensType.tintChoices
          ? { tintChoices: lensType.tintChoices.map((t) => ({ ...t })) }
          : {}),
        ...(lensType.allowsPolarized !== undefined
          ? { allowsPolarized: lensType.allowsPolarized }
          : {}),
        ...(lensType.polarizedUpcharge !== undefined
          ? { polarizedUpcharge: lensType.polarizedUpcharge }
          : {}),
        ...(lensType.forcesIdGuardCoating !== undefined
          ? { forcesIdGuardCoating: lensType.forcesIdGuardCoating }
          : {}),
      },
      compatibility: {},
    });
  });

  // 3. Lens materials & index (4)
  LENS_INDEX_OPTIONS.forEach((indexOpt, idx) => {
    const compatibility: ICustomizationOption['compatibility'] = {};
    if (indexOpt.id === '1.57-standard') {
      compatibility.excludedLensTypeCodes = ['sunglasses'];
    } else if (indexOpt.id === '1.59-poly') {
      compatibility.excludedUsageCodes = [...PROGRESSIVE_USAGE_CODES];
    }

    options.push({
      group: 'lens-index',
      code: indexOpt.id,
      name: indexOpt.title,
      description: indexOpt.subtitle,
      priceAdd: indexOpt.priceAdd,
      isActive: true,
      displayOrder: (idx + 1) * 10,
      scopeType: 'global',
      categoryTags: [],
      productIds: [],
      config: {
        thicknessNote: indexOpt.thicknessNote,
        recommendedSphRange: indexOpt.recommendedSphRange,
      },
      compatibility,
    });
  });

  // 4. Lens coatings (4)
  LENS_COATING_OPTIONS.forEach((coating, idx) => {
    const compatibility: ICustomizationOption['compatibility'] =
      coating.id === 'id-guard-ar'
        ? { allowedLensTypeCodes: ['id-guard'] }
        : { excludedLensTypeCodes: ['id-guard'] };

    options.push({
      group: 'coating',
      code: coating.id,
      name: coating.title,
      description: coating.subtitle,
      ...(coating.badge ? { badge: coating.badge } : {}),
      priceAdd: coating.priceAdd,
      isActive: true,
      displayOrder: (idx + 1) * 10,
      scopeType: 'global',
      categoryTags: [],
      productIds: [],
      config: {
        bullets: [...coating.bullets],
      },
      compatibility,
    });
  });

  // 5. Polarization upgrade (1)
  const polarizedAllowedLensTypes = LENS_TYPE_OPTIONS.filter(
    (t) => t.allowsPolarized
  ).map((t) => t.id);

  options.push({
    group: 'polarization',
    code: 'polarized-upgrade',
    name: 'Polarized Lenses Upgrade',
    description:
      'Eliminates blinding road, water & snow glare with crisp outdoor contrast.',
    priceAdd: DEFAULT_POLARIZED_UPCHARGE,
    isActive: true,
    displayOrder: 10,
    scopeType: 'global',
    categoryTags: [],
    productIds: [],
    config: {
      defaultUpcharge: DEFAULT_POLARIZED_UPCHARGE,
      summaryLabel: 'Polarized UV400',
    },
    compatibility: {
      allowedLensTypeCodes: polarizedAllowedLensTypes,
    },
  });

  // 6. Extra accessories & add-ons (2)
  EXTRA_ADD_ONS.forEach((addon, idx) => {
    options.push({
      group: 'addon',
      code: addon.id,
      name: addon.title,
      description: addon.subtitle,
      priceAdd: addon.priceAdd,
      isActive: true,
      displayOrder: (idx + 1) * 10,
      scopeType: 'global',
      categoryTags: [],
      productIds: [],
      config: {
        compatibleWith: addon.compatibleWith,
      },
      compatibility:
        addon.compatibleWith === 'non-sunglass'
          ? { excludedLensTypeCodes: ['sunglasses'] }
          : {},
    });
  });

  // 7. Engraving options (2)
  options.push(
    {
      group: 'engraving',
      code: 'engraving-inside',
      name: 'Inside arm text',
      description: `Applied to right temple arm only. ${ENGRAVING_MAX_CHARS} character limit.`,
      priceAdd: ENGRAVING_INSIDE_PRICE,
      isActive: true,
      displayOrder: 10,
      scopeType: 'global',
      categoryTags: [],
      productIds: [],
      config: {
        placement: 'inside',
        maxChars: ENGRAVING_MAX_CHARS,
      },
      compatibility: {},
    },
    {
      group: 'engraving',
      code: 'engraving-outside',
      name: 'Outside arm text',
      description: `Applied to both arms. ${ENGRAVING_MAX_CHARS} character limit.`,
      priceAdd: ENGRAVING_OUTSIDE_PRICE,
      isActive: true,
      displayOrder: 20,
      scopeType: 'global',
      categoryTags: [],
      productIds: [],
      config: {
        placement: 'outside',
        maxChars: ENGRAVING_MAX_CHARS,
        allowedFonts: [...ENGRAVING_FONTS],
        allowedColors: ENGRAVING_COLORS.map((c) => ({ ...c })),
        defaultColorHex: ENGRAVING_COLORS[4].hex,
      },
      compatibility: {},
    }
  );

  // 8. Quick-select lens packages (4)
  LENS_PACKAGE_OPTIONS.forEach((pkg, idx) => {
    options.push({
      group: 'quick-select',
      code: pkg.id,
      name: pkg.label,
      description: pkg.subtitle,
      priceAdd: pkg.priceAdd,
      isActive: true,
      displayOrder: (idx + 1) * 10,
      scopeType: 'global',
      categoryTags: [],
      productIds: [],
      config: {
        pdpLabel: pkg.pdpLabel,
        subtitle: pkg.subtitle,
        tint: pkg.tint,
        showInQuickView: pkg.showInQuickView,
        ...(pkg.aliases ? { aliases: [...pkg.aliases] } : {}),
      },
      compatibility: {},
    });
  });

  return options;
}

function summarizeByGroup(
  options: ICustomizationOption[]
): Record<CustomizationGroup, number> {
  const counts: Record<CustomizationGroup, number> = {
    usage: 0,
    'lens-type': 0,
    'lens-index': 0,
    coating: 0,
    polarization: 0,
    addon: 0,
    engraving: 0,
    'quick-select': 0,
  };
  for (const opt of options) {
    counts[opt.group] += 1;
  }
  return counts;
}

function createMongooseCustomizationSeedStore(): CustomizationSeedStore {
  return {
    async ensureIndexes() {
      await CustomizationOptionModel.createIndexes();
      const indexes = await CustomizationOptionModel.listIndexes();
      return indexes.map((idx) => idx.name || '');
    },
    async existsByGroupAndCode(group, code) {
      const found = await CustomizationOptionModel.findOne({ group, code })
        .select('_id')
        .lean();
      return Boolean(found?._id);
    },
    async insertValidated(option) {
      const doc = new CustomizationOptionModel(option);
      await doc.validate();
      await doc.save();
    },
    async countAll() {
      return CustomizationOptionModel.countDocuments();
    },
  };
}

/**
 * Idempotent development seed for `CustomizationOption`.
 * - Never overwrites existing records (preserves future admin edits).
 * - Never deletes any records.
 * - Validates every new document through `CustomizationOptionModel`.
 */
export async function seedCustomizationOptions(options?: {
  dryRun?: boolean;
  store?: CustomizationSeedStore;
}): Promise<SeedCustomizationResult> {
  const dryRun = Boolean(options?.dryRun);
  const source = buildSeedCustomizationOptions();
  const byGroup = summarizeByGroup(source);

  if (dryRun) {
    // Validate every generated option through Mongoose schema without connecting to DB.
    for (const entry of source) {
      const doc = new CustomizationOptionModel(entry);
      await doc.validate();
    }
    return {
      dryRun: true,
      options: {
        totalSource: source.length,
        inserted: source.length,
        unchanged: 0,
        totalInDb: 0,
        byGroup,
      },
      indexesEnsured: [],
      notes: [
        'Dry run completed: all 32 customization options passed schema validation. No database writes were made.',
      ],
    };
  }

  let store = options?.store;
  if (!store) {
    await connectToDatabase();
    store = createMongooseCustomizationSeedStore();
  }

  const indexesEnsured = store.ensureIndexes ? await store.ensureIndexes() : [];
  let inserted = 0;
  let unchanged = 0;

  for (const entry of source) {
    const exists = await store.existsByGroupAndCode(entry.group, entry.code);
    if (exists) {
      // Preserve any existing/admin-modified configuration without overwriting.
      unchanged += 1;
      continue;
    }
    await store.insertValidated(entry);
    inserted += 1;
  }

  const totalInDb = await store.countAll();

  return {
    dryRun: false,
    options: {
      totalSource: source.length,
      inserted,
      unchanged,
      totalInDb,
      byGroup,
    },
    indexesEnsured,
    notes: [
      'Existing customization options were preserved untouched (insert-only idempotent seed).',
      'Option codes are unique and immutable within each group (e.g. `single-vision` exists in both `usage` and `quick-select`).',
    ],
  };
}

async function runCli(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  if (!dryRun) {
    loadLocalEnvFiles();
  }

  try {
    const result = await seedCustomizationOptions({ dryRun });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runCli().catch((err) => {
    const message =
      err instanceof Error ? err.message : 'Unexpected customization seed error.';
    console.error(`Customization seed failed: ${message}`);
    process.exitCode = 1;
  });
}
