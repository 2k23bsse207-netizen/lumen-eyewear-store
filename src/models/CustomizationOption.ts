import { Schema } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';
import {
  CUSTOMIZATION_GROUPS,
  CUSTOMIZATION_SCOPE_TYPES,
  OPTION_CODE_REGEX,
  findCompatibilityConflicts,
  normalizeOptionCode,
  validateCustomizationConfigForGroup,
  type CustomizationCompatibilityRules,
  type CustomizationGroup,
  type CustomizationOptionConfig,
  type CustomizationScopeType,
} from '@/types/customization';

export interface ICustomizationOption {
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
  createdAt?: Date;
  updatedAt?: Date;
}

const codeArrayField = {
  type: [
    {
      type: String,
      trim: true,
      lowercase: true,
      match: [OPTION_CODE_REGEX, 'Compatibility option code format is invalid.'],
    },
  ],
  default: undefined,
};

const CompatibilityRulesSchema = new Schema<CustomizationCompatibilityRules>(
  {
    allowedUsageCodes: codeArrayField,
    excludedUsageCodes: codeArrayField,
    allowedLensTypeCodes: codeArrayField,
    excludedLensTypeCodes: codeArrayField,
    allowedLensIndexCodes: codeArrayField,
    excludedLensIndexCodes: codeArrayField,
    allowedCoatingCodes: codeArrayField,
    excludedCoatingCodes: codeArrayField,
    requiresPolarized: { type: Boolean },
    requiresRx: { type: Boolean },
  },
  { _id: false }
);

const customizationOptionSchema = new Schema<ICustomizationOption>(
  {
    group: {
      type: String,
      required: true,
      enum: CUSTOMIZATION_GROUPS,
      immutable: true,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      match: [
        OPTION_CODE_REGEX,
        'Option code must be 1–60 lowercase alphanumeric, dot, underscore, or hyphen characters.',
      ],
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: [160, 'Option name must be 160 characters or fewer.'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [600, 'Option description must be 600 characters or fewer.'],
    },
    badge: {
      type: String,
      trim: true,
      maxlength: [40, 'Option badge must be 40 characters or fewer.'],
    },
    priceAdd: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Option priceAdd cannot be negative.'],
      max: [10_000, 'Option priceAdd cannot exceed 10000.'],
      validate: {
        validator: (value: number) => Number.isFinite(value),
        message: 'Option priceAdd must be a finite number.',
      },
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    displayOrder: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Option displayOrder cannot be negative.'],
      max: [10_000, 'Option displayOrder cannot exceed 10000.'],
      validate: {
        validator: Number.isInteger,
        message: 'Option displayOrder must be a whole integer.',
      },
    },
    scopeType: {
      type: String,
      required: true,
      enum: CUSTOMIZATION_SCOPE_TYPES,
      default: 'global',
    },
    categoryTags: {
      type: [{ type: String, trim: true, lowercase: true }],
      default: [],
    },
    productIds: {
      type: [{ type: String, trim: true }],
      default: [],
    },
    config: {
      type: Schema.Types.Mixed,
      required: true,
    },
    compatibility: {
      type: CompatibilityRulesSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
  }
);

customizationOptionSchema.pre('validate', function () {
  // Normalize scope lists (deduplicate while preserving order).
  const categoryTags = Array.isArray(this.categoryTags)
    ? Array.from(new Set(this.categoryTags.map((t) => t.trim().toLowerCase()).filter(Boolean)))
    : [];
  const productIds = Array.isArray(this.productIds)
    ? Array.from(new Set(this.productIds.map((id) => id.trim()).filter(Boolean)))
    : [];
  this.categoryTags = categoryTags;
  this.productIds = productIds;

  if (this.scopeType === 'global') {
    if (categoryTags.length > 0 || productIds.length > 0) {
      throw new Error('Global customization options cannot define categoryTags or productIds.');
    }
  } else if (this.scopeType === 'category') {
    if (categoryTags.length === 0) {
      throw new Error('Category-scoped customization options require at least one categoryTag.');
    }
    if (productIds.length > 0) {
      throw new Error('Category-scoped customization options cannot define productIds.');
    }
  } else if (this.scopeType === 'product') {
    if (productIds.length === 0) {
      throw new Error('Product-scoped customization options require at least one productId.');
    }
    if (categoryTags.length > 0) {
      throw new Error('Product-scoped customization options cannot define categoryTags.');
    }
  }

  // Validate typed config matching the option's group.
  const configCheck = validateCustomizationConfigForGroup(this.group, this.config);
  if (!configCheck.valid) {
    throw new Error(configCheck.error || 'Invalid customization option config.');
  }
  this.config = configCheck.data as CustomizationOptionConfig;

  // Deduplicate and check compatibility rule conflicts.
  if (this.compatibility) {
    const normalizeList = (list?: string[]) =>
      Array.isArray(list) && list.length > 0
        ? Array.from(new Set(list.map(normalizeOptionCode).filter(Boolean)))
        : undefined;

    this.compatibility.allowedUsageCodes = normalizeList(this.compatibility.allowedUsageCodes);
    this.compatibility.excludedUsageCodes = normalizeList(this.compatibility.excludedUsageCodes);
    this.compatibility.allowedLensTypeCodes = normalizeList(this.compatibility.allowedLensTypeCodes);
    this.compatibility.excludedLensTypeCodes = normalizeList(this.compatibility.excludedLensTypeCodes);
    this.compatibility.allowedLensIndexCodes = normalizeList(this.compatibility.allowedLensIndexCodes);
    this.compatibility.excludedLensIndexCodes = normalizeList(this.compatibility.excludedLensIndexCodes);
    this.compatibility.allowedCoatingCodes = normalizeList(this.compatibility.allowedCoatingCodes);
    this.compatibility.excludedCoatingCodes = normalizeList(this.compatibility.excludedCoatingCodes);

    const conflict = findCompatibilityConflicts(this.compatibility);
    if (conflict) {
      throw new Error(conflict);
    }
  }
});

// Compound unique index: option codes are unique & immutable within each group
// (existing codes like `single-vision` and `transitions` exist in both quick-select and usage/lens-type).
customizationOptionSchema.index({ group: 1, code: 1 }, { unique: true });
customizationOptionSchema.index({ group: 1, isActive: 1, displayOrder: 1 });
customizationOptionSchema.index({ scopeType: 1, categoryTags: 1 });
customizationOptionSchema.index({ scopeType: 1, productIds: 1 });

export const CustomizationOptionModel = getOrCreateModel<ICustomizationOption>(
  'CustomizationOption',
  customizationOptionSchema
);
export {
  CUSTOMIZATION_GROUPS,
  CUSTOMIZATION_SCOPE_TYPES,
  OPTION_CODE_REGEX,
  customizationOptionSchema,
};
