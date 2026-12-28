import type {
  CustomizationCompatibilityRules,
  CustomizationGroup,
  CustomizationOptionConfig,
  CustomizationOptionDTO,
  CustomizationScopeType,
} from '@/types/customization';
import type { ProductStatus } from '@/models/Product';

export interface AdminCustomizationOptionRecord extends CustomizationOptionDTO {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCustomizationProductRef {
  id: string;
  sourceId?: string;
  name: string;
  slug: string;
  categoryTags: string[];
  status: ProductStatus;
}

export type AdminCustomizationStatusFilter = 'all' | 'active' | 'inactive';

export interface AdminCustomizationQueryParams {
  group?: CustomizationGroup;
  status?: AdminCustomizationStatusFilter;
  q?: string;
}

export interface AdminCustomizationListPayload {
  items: AdminCustomizationOptionRecord[];
  countsByGroup: Record<CustomizationGroup, { total: number; active: number; inactive: number }>;
  summary: {
    total: number;
    active: number;
    inactive: number;
    cacheVersion: number;
  };
  products: AdminCustomizationProductRef[];
}

export interface AdminCustomizationCreateInput {
  group: CustomizationGroup;
  code: string;
  name: string;
  description?: string;
  badge?: string;
  priceAdd: number;
  isActive?: boolean;
  displayOrder: number;
  scopeType: CustomizationScopeType;
  categoryTags?: string[];
  productIds?: string[];
  config: CustomizationOptionConfig;
  compatibility?: CustomizationCompatibilityRules;
}

export interface AdminCustomizationUpdateInput {
  name?: string;
  description?: string;
  badge?: string | null;
  priceAdd?: number;
  isActive?: boolean;
  displayOrder?: number;
  scopeType?: CustomizationScopeType;
  categoryTags?: string[];
  productIds?: string[];
  config?: CustomizationOptionConfig;
  compatibility?: CustomizationCompatibilityRules;
}

export interface AdminCustomizationStatusInput {
  isActive: boolean;
}

export interface AdminCustomizationReorderInput {
  group: CustomizationGroup;
  orderedIds: string[];
}

export interface AdminCustomizationReorderPayload {
  group: CustomizationGroup;
  items: AdminCustomizationOptionRecord[];
  cacheVersion: number;
}

export interface CustomizationGroupMeta {
  id: CustomizationGroup;
  label: string;
  shortLabel: string;
  description: string;
}

export const CUSTOMIZATION_GROUP_META: CustomizationGroupMeta[] = [
  {
    id: 'usage',
    label: 'Lens Usage',
    shortLabel: 'Usage',
    description: 'Single vision, progressive, reading, bifocal, and non-prescription tiers.',
  },
  {
    id: 'lens-type',
    label: 'Lens Types & Tints',
    shortLabel: 'Lens Types',
    description: 'Clear, blue-light filtering, photochromic, sunglasses, and specialty tints.',
  },
  {
    id: 'lens-index',
    label: 'Lens Materials & Index',
    shortLabel: 'Materials',
    description: 'Standard, polycarbonate, high-index, and ultra-thin lens materials.',
  },
  {
    id: 'coating',
    label: 'Coatings',
    shortLabel: 'Coatings',
    description: 'UV, anti-reflective, anti-fog, and specialty surface treatments.',
  },
  {
    id: 'polarization',
    label: 'Polarization',
    shortLabel: 'Polarization',
    description: 'Single authoritative price and availability for the polarized upgrade.',
  },
  {
    id: 'addon',
    label: 'Accessories & Add-Ons',
    shortLabel: 'Add-Ons',
    description: 'Clip-ons, care kits, and optional frame accessories.',
  },
  {
    id: 'engraving',
    label: 'Engraving',
    shortLabel: 'Engraving',
    description: 'Inside and outside temple engraving pricing, limits, fonts, and colors.',
  },
  {
    id: 'quick-select',
    label: 'Quick-Select Packages',
    shortLabel: 'Quick-Select',
    description: 'Preset lens bundles shown on product pages and Quick View.',
  },
];

export function getCustomizationGroupMeta(group: CustomizationGroup): CustomizationGroupMeta {
  return (
    CUSTOMIZATION_GROUP_META.find((m) => m.id === group) ?? CUSTOMIZATION_GROUP_META[0]!
  );
}

export function buildDefaultConfigForGroup(group: CustomizationGroup): CustomizationOptionConfig {
  switch (group) {
    case 'usage':
      return {
        usageGroup: 'single-vision',
        shortTitle: '',
        bullets: [],
        requiresRx: true,
        requiresAdd: false,
      };
    case 'lens-type':
      return {
        previewTint: 'clear',
        allowsPolarized: false,
        forcesIdGuardCoating: false,
      };
    case 'lens-index':
      return {
        thicknessNote: 'Balanced everyday thickness',
        recommendedSphRange: '0.00 to ±3.00',
      };
    case 'coating':
      return {
        bullets: [],
      };
    case 'polarization':
      return {
        defaultUpcharge: 0,
        summaryLabel: 'Polarized UV400',
      };
    case 'addon':
      return {
        compatibleWith: 'all',
      };
    case 'engraving':
      return {
        placement: 'inside',
        maxChars: 15,
      };
    case 'quick-select':
      return {
        pdpLabel: '',
        subtitle: '',
        tint: 'clear',
        showInQuickView: true,
        aliases: [],
      };
  }
}

export function formatOptionPrice(priceAdd: number): string {
  if (!Number.isFinite(priceAdd) || priceAdd <= 0) return 'Included';
  return `+$${priceAdd.toFixed(2)}`;
}
