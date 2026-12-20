import { COLLECTIONS } from '@/lib/data';
import type {
  CollectionDefinition,
  EyewearProduct,
  FrameShape,
  LensTintType,
} from '@/types/eyewear';

const FRAME_SHAPE_TAGS = new Set<string>([
  'square',
  'rectangle',
  'round',
  'cat-eye',
  'oval',
  'aviator',
  'browline',
  'geometric',
]);

export interface AdminCategoryTagOption {
  tag: string;
  label: string;
  group: 'category' | 'collection' | 'merchandising';
  collectionSlugs: string[];
}

const TAG_LABELS: Record<string, { label: string; group: AdminCategoryTagOption['group'] }> = {
  eyeglasses: { label: 'Eyeglasses', group: 'category' },
  sunglasses: { label: 'Sunglasses', group: 'category' },
  bluelight: { label: 'Blue Light', group: 'category' },
  sports: { label: 'Sports', group: 'category' },
  lenses: { label: 'Specialty Lenses', group: 'category' },
  accessories: { label: 'Accessories', group: 'category' },
  'best-sellers': { label: 'Best Sellers', group: 'merchandising' },
  'new-arrivals': { label: 'New Arrivals', group: 'merchandising' },
  'on-sale': { label: 'On Sale', group: 'merchandising' },
  'eco-friendly': { label: 'Eco-Friendly', group: 'collection' },
  premium: { label: 'Premium / Atelier', group: 'collection' },
  oversized: { label: 'Oversized', group: 'collection' },
  'trendy-bold': { label: 'Trendy & Bold', group: 'collection' },
  'classic-reimagined': { label: 'Classic Reimagined', group: 'collection' },
  'all-in-one': { label: 'All-In-One', group: 'collection' },
  'bling-collection': { label: 'Bling Collection', group: 'collection' },
  collabs: { label: 'Brand Collabs', group: 'collection' },
  'mens-fall-winter': { label: "Men's Fall/Winter", group: 'collection' },
  'womens-fall-winter': { label: "Women's Fall/Winter", group: 'collection' },
};

function formatTagLabel(tag: string): string {
  return tag
    .split('-')
    .map((part) => (part ? part[0]!.toUpperCase() + part.slice(1) : part))
    .join(' ');
}

function buildAdminCategoryTagOptions(): AdminCategoryTagOption[] {
  const byTag = new Map<string, Set<string>>();

  for (const collection of COLLECTIONS) {
    for (const rawTag of collection.requiredTags ?? []) {
      const tag = rawTag.trim().toLowerCase();
      if (!tag || FRAME_SHAPE_TAGS.has(tag)) continue;
      let slugs = byTag.get(tag);
      if (!slugs) {
        slugs = new Set<string>();
        byTag.set(tag, slugs);
      }
      slugs.add(collection.slug);
    }
  }

  // Ensure known storefront/legacy merchandising tags remain selectable.
  for (const extra of ['under-30', 'under-20', 'under-10']) {
    if (!byTag.has(extra)) {
      byTag.set(extra, new Set([extra]));
    }
  }

  const groupOrder: Record<AdminCategoryTagOption['group'], number> = {
    category: 0,
    merchandising: 1,
    collection: 2,
  };

  const options: AdminCategoryTagOption[] = [];
  for (const [tag, slugs] of byTag.entries()) {
    const meta = TAG_LABELS[tag];
    options.push({
      tag,
      label: meta?.label ?? formatTagLabel(tag),
      group: meta?.group ?? 'merchandising',
      collectionSlugs: Array.from(slugs).sort(),
    });
  }

  options.sort(
    (a, b) => groupOrder[a.group] - groupOrder[b.group] || a.label.localeCompare(b.label)
  );
  return options;
}

/** Category & collection tags derived directly from storefront `COLLECTIONS`. */
export const ADMIN_CATEGORY_TAG_OPTIONS: readonly AdminCategoryTagOption[] =
  buildAdminCategoryTagOptions();

/** Flat tag slug list synchronized with storefront `COLLECTIONS`. */
export const ADMIN_CATEGORY_TAG_VALUES: readonly string[] =
  ADMIN_CATEGORY_TAG_OPTIONS.map((opt) => opt.tag);

export interface ProductCollectionPreviewInput {
  price: number;
  originalPrice?: number | null;
  shape: FrameShape;
  lensType?: LensTintType;
  categoryTags: ReadonlyArray<string>;
}

/**
 * Mirrors storefront `getProductsForCollection` rules to predict which
 * collections a draft/saved product will appear in once active.
 */
export function getMatchingCollectionsForProduct(
  product: Pick<
    EyewearProduct | ProductCollectionPreviewInput,
    'price' | 'originalPrice' | 'shape' | 'lensType' | 'categoryTags'
  >
): CollectionDefinition[] {
  const tags = product.categoryTags.map((t) => t.trim().toLowerCase());
  const hasDiscount =
    (typeof product.originalPrice === 'number' &&
      product.originalPrice > product.price) ||
    tags.includes('on-sale');

  return COLLECTIONS.filter((collection) => {
    if (collection.onlyDiscounted && !hasDiscount) return false;
    if (collection.shapeFilter && product.shape !== collection.shapeFilter) {
      return false;
    }
    if (
      typeof collection.maxPrice === 'number' &&
      product.price > collection.maxPrice
    ) {
      return false;
    }
    if (collection.lensTypes && collection.lensTypes.length > 0) {
      if (!product.lensType || !collection.lensTypes.includes(product.lensType)) {
        return false;
      }
    }
    if (collection.requiredTags && collection.requiredTags.length > 0) {
      const matchesAny = collection.requiredTags.some(
        (tag) => tags.includes(tag) || product.shape === tag
      );
      if (!matchesAny) return false;
    }
    return true;
  });
}
