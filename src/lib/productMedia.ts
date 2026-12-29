import type {
  EyewearImageAngle,
  EyewearProduct,
  FrameSwatch,
  ProductImageAsset,
} from '@/types/eyewear';
import { sanitizeImageUrl } from '@/lib/urlSafety';

const VALID_ANGLES = new Set<EyewearImageAngle>([
  'front',
  'angled',
  'side',
  'model',
  'case',
  'detail',
]);

type RawImageAsset = Partial<ProductImageAsset> & {
  storageKey?: unknown;
};

type ProductMediaSource = Pick<
  EyewearProduct,
  'imageUrl' | 'coverImageId' | 'galleryImages'
> & {
  swatches?: ReadonlyArray<Pick<FrameSwatch, 'images' | 'coverImageId' | 'coverImageUrl'>>;
  name?: string;
  images?: ReadonlyArray<string>;
};

export const EYEWEAR_ANGLE_LABELS: Record<EyewearImageAngle, string> = {
  front: 'Front View',
  angled: '3/4 Studio',
  side: 'Side Profile',
  model: 'On Model',
  case: 'With Case',
  detail: 'Detail View',
};

export function formatEyewearAngleLabel(
  angle?: EyewearImageAngle,
  index = 0
): string {
  if (angle && angle in EYEWEAR_ANGLE_LABELS) {
    return EYEWEAR_ANGLE_LABELS[angle];
  }
  return `View ${index + 1}`;
}

/**
 * Sanitizes, sorts, and strips internal storage keys (`storageKey`) from
 * raw image assets so public DTOs and storefront components stay safe.
 */
export function sanitizeImageAssets(
  assets?: ReadonlyArray<RawImageAsset> | null
): ProductImageAsset[] {
  if (!Array.isArray(assets) || assets.length === 0) return [];

  const sanitized: Array<{ asset: ProductImageAsset; originalIndex: number }> = [];

  for (let i = 0; i < assets.length; i += 1) {
    const raw = assets[i];
    if (!raw || typeof raw !== 'object') continue;
    const safeUrl = sanitizeImageUrl(typeof raw.url === 'string' ? raw.url : undefined);
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!safeUrl || !id) continue;

    const sortOrder =
      typeof raw.sortOrder === 'number' &&
      Number.isInteger(raw.sortOrder) &&
      raw.sortOrder >= 0
        ? raw.sortOrder
        : i;

    const angle =
      typeof raw.angle === 'string' && VALID_ANGLES.has(raw.angle as EyewearImageAngle)
        ? (raw.angle as EyewearImageAngle)
        : undefined;

    const alt =
      typeof raw.alt === 'string' && raw.alt.trim().length > 0
        ? raw.alt.trim()
        : undefined;

    const width =
      typeof raw.width === 'number' && Number.isInteger(raw.width) && raw.width > 0
        ? raw.width
        : undefined;

    const height =
      typeof raw.height === 'number' && Number.isInteger(raw.height) && raw.height > 0
        ? raw.height
        : undefined;

    const provider =
      raw.provider === 'cloudinary' ||
      raw.provider === 'local-disk' ||
      raw.provider === 'external'
        ? raw.provider
        : undefined;

    const mimeType =
      typeof raw.mimeType === 'string' && raw.mimeType.trim().length > 0
        ? raw.mimeType.trim().toLowerCase()
        : undefined;

    const fileSize =
      typeof raw.fileSize === 'number' &&
      Number.isInteger(raw.fileSize) &&
      raw.fileSize > 0
        ? raw.fileSize
        : undefined;

    sanitized.push({
      originalIndex: i,
      asset: {
        id,
        url: safeUrl,
        ...(alt ? { alt } : {}),
        ...(angle ? { angle } : {}),
        sortOrder,
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {}),
        ...(provider ? { provider } : {}),
        ...(mimeType ? { mimeType } : {}),
        ...(fileSize !== undefined ? { fileSize } : {}),
      },
    });
  }

  sanitized.sort(
    (a, b) => a.asset.sortOrder - b.asset.sortOrder || a.originalIndex - b.originalIndex
  );

  return sanitized.map((entry) => entry.asset);
}

/**
 * Converts legacy `Product.images: string[]` URLs into structured
 * `ProductImageAsset[]` objects during transition.
 */
export function normalizeLegacyImageUrls(
  urls?: ReadonlyArray<string> | null
): ProductImageAsset[] {
  if (!Array.isArray(urls) || urls.length === 0) return [];
  const out: ProductImageAsset[] = [];

  for (let i = 0; i < urls.length; i += 1) {
    const rawUrl = urls[i];
    if (typeof rawUrl !== 'string') continue;
    const safeUrl = sanitizeImageUrl(rawUrl);
    if (!safeUrl) continue;
    out.push({
      id: `legacy-image-${i}`,
      url: safeUrl,
      sortOrder: i,
    });
  }

  return out;
}

function promoteCoverFirst(
  assets: ProductImageAsset[],
  coverImageId?: string,
  coverImageUrl?: string
): ProductImageAsset[] {
  if (assets.length <= 1) return assets;
  let coverIdx = -1;

  if (coverImageId) {
    coverIdx = assets.findIndex((a) => a.id === coverImageId);
  }
  if (coverIdx === -1 && coverImageUrl) {
    const safeCover = sanitizeImageUrl(coverImageUrl);
    if (safeCover) {
      coverIdx = assets.findIndex((a) => a.url === safeCover);
    }
  }

  if (coverIdx <= 0) return assets;
  const chosen = assets[coverIdx];
  return [chosen, ...assets.slice(0, coverIdx), ...assets.slice(coverIdx + 1)];
}

/**
 * Resolves the stored product-level gallery assets (using `galleryImages` when
 * present, or normalizing legacy `images: string[]` during transition).
 */
export function getStoredProductGalleryAssets(
  product?: Partial<ProductMediaSource> | null
): ProductImageAsset[] {
  if (!product) return [];
  const structured = sanitizeImageAssets(product.galleryImages);
  if (structured.length > 0) return structured;
  return normalizeLegacyImageUrls(product.images);
}

/** Resolves only the selected swatch's own cover image URL (no product fallback). */
export function resolveSwatchOwnCoverImage(
  swatch?: Pick<FrameSwatch, 'images' | 'coverImageId' | 'coverImageUrl'> | null
): string | null {
  if (!swatch) return null;
  const swatchAssets = sanitizeImageAssets(swatch.images);

  if (swatch.coverImageId) {
    const matched = swatchAssets.find((a) => a.id === swatch.coverImageId);
    if (matched) return matched.url;
  }

  const safeExplicit = sanitizeImageUrl(swatch.coverImageUrl);
  if (safeExplicit) return safeExplicit;

  return swatchAssets[0]?.url ?? null;
}

/**
 * Resolves product-level fallback cover URL without borrowing from a different
 * color swatch (prevents showing Color A's photo when Color B is selected).
 */
export function resolveProductFallbackCoverImage(
  product?: Partial<ProductMediaSource> | null
): string | null {
  if (!product) return null;
  const gallery = getStoredProductGalleryAssets(product);

  if (product.coverImageId) {
    const matched = gallery.find((a) => a.id === product.coverImageId);
    if (matched) return matched.url;
  }

  const safeMain = sanitizeImageUrl(product.imageUrl);
  if (safeMain) return safeMain;

  return gallery[0]?.url ?? null;
}

/**
 * Resolves the canonical main product cover image:
 * coverImageId -> imageUrl -> first galleryImages/legacy images -> first swatch cover -> null.
 */
export function resolveProductCoverImage(
  product?: Partial<ProductMediaSource> | null
): string | null {
  if (!product) return null;
  const productLevel = resolveProductFallbackCoverImage(product);
  if (productLevel) return productLevel;

  if (Array.isArray(product.swatches)) {
    for (const swatch of product.swatches) {
      const swatchCover = resolveSwatchOwnCoverImage(swatch);
      if (swatchCover) return swatchCover;
    }
  }

  return null;
}

/**
 * Resolves the display cover image for a specific frame color swatch:
 * swatch cover -> product-level fallback -> null (caller renders SVG fallback).
 */
export function resolveSwatchCoverImage(
  product?: Partial<ProductMediaSource> | null,
  swatch?: Pick<FrameSwatch, 'id' | 'name' | 'images' | 'coverImageId' | 'coverImageUrl'> | null
): string | null {
  if (swatch) {
    const swatchCover = resolveSwatchOwnCoverImage(swatch);
    if (swatchCover) return swatchCover;
    return resolveProductFallbackCoverImage(product);
  }
  return resolveProductCoverImage(product);
}

/**
 * Resolves product-level fallback gallery images (used when a selected color
 * has no swatch-specific images).
 */
export function resolveProductFallbackGalleryImages(
  product?: Partial<ProductMediaSource> | null
): ProductImageAsset[] {
  if (!product) return [];
  const stored = getStoredProductGalleryAssets(product);
  const safeMain = sanitizeImageUrl(product.imageUrl);

  if (stored.length > 0) {
    return promoteCoverFirst(stored, product.coverImageId, safeMain);
  }

  if (safeMain) {
    return [
      {
        id: product.coverImageId || 'product-cover',
        url: safeMain,
        ...(product.name ? { alt: product.name } : {}),
        angle: 'front',
        sortOrder: 0,
      },
    ];
  }

  return [];
}

export interface ImageDisplayOptions {
  /**
   * When `true` (default), prefer the selected swatch's own image before
   * falling back to the main product cover. When `false`, always prefer the
   * main product cover image (used by default on product cards and listings).
   */
  preferSwatch?: boolean;
}

export type StorefrontGalleryImageSource = 'variant' | 'product';

export interface StorefrontGalleryImage {
  asset: ProductImageAsset;
  source: StorefrontGalleryImageSource;
}

export interface StorefrontGalleryResolution {
  source: 'variant' | 'product' | 'none';
  images: ProductImageAsset[];
  /** Per-image origin matching `images` in the same order. */
  entries: StorefrontGalleryImage[];
  /** Main product gallery assets to fall back to if every variant image fails to load. */
  fallbackImages: ProductImageAsset[];
}

function getSwatchGalleryAssets(
  product?: Partial<ProductMediaSource> | null,
  swatch?: Pick<FrameSwatch, 'id' | 'name' | 'images' | 'coverImageId' | 'coverImageUrl'> | null
): ProductImageAsset[] {
  if (!swatch) return [];
  const swatchImages = sanitizeImageAssets(swatch.images);
  const swatchCoverUrl = sanitizeImageUrl(swatch.coverImageUrl);

  if (swatchImages.length > 0) {
    return promoteCoverFirst(swatchImages, swatch.coverImageId, swatchCoverUrl);
  }

  if (swatchCoverUrl) {
    return [
      {
        id: swatch.coverImageId || `swatch-cover-${swatch.id}`,
        url: swatchCoverUrl,
        alt: product?.name ? `${product.name} — ${swatch.name}` : swatch.name,
        angle: 'front',
        sortOrder: 0,
      },
    ];
  }

  return [];
}

function appendUniqueGalleryEntries(
  target: StorefrontGalleryImage[],
  seenUrls: Set<string>,
  assets: ProductImageAsset[],
  source: StorefrontGalleryImageSource
): void {
  for (const asset of assets) {
    if (seenUrls.has(asset.url)) continue;
    seenUrls.add(asset.url);
    target.push({ asset, source });
  }
}

/**
 * Resolves the deduplicated ordered list of candidate cover image URLs for a
 * product/swatch pair so UI components can gracefully fall back from a broken
 * variant URL to a valid main product cover before rendering an SVG placeholder.
 */
export function resolveImageFallbackCandidates(
  product?: Partial<ProductMediaSource> | null,
  swatch?: Pick<FrameSwatch, 'id' | 'name' | 'images' | 'coverImageId' | 'coverImageUrl'> | null,
  options: ImageDisplayOptions = {}
): string[] {
  const preferSwatch = options.preferSwatch ?? true;
  const candidates: string[] = [];
  const push = (url: string | null | undefined) => {
    const safe = sanitizeImageUrl(url ?? undefined);
    if (safe && !candidates.includes(safe)) {
      candidates.push(safe);
    }
  };

  if (preferSwatch && swatch) {
    push(resolveSwatchOwnCoverImage(swatch));
    push(resolveProductFallbackCoverImage(product));
    if (candidates.length === 0 && Array.isArray(product?.swatches)) {
      for (const candidateSwatch of product.swatches) {
        push(resolveSwatchOwnCoverImage(candidateSwatch));
      }
    }
    return candidates;
  }

  // Main product cover priority (default cards / listings / unchosen variant).
  push(resolveProductFallbackCoverImage(product));
  const productGallery = getStoredProductGalleryAssets(product);
  if (productGallery[0]) {
    push(productGallery[0].url);
  }
  if (Array.isArray(product?.swatches)) {
    for (const candidateSwatch of product.swatches) {
      push(resolveSwatchOwnCoverImage(candidateSwatch));
    }
  }
  return candidates;
}

/**
 * Shared cover-image resolver for storefront cards, thumbnails, cart, and checkout.
 */
export function resolveProductDisplayImage(
  product?: Partial<ProductMediaSource> | null,
  swatch?: Pick<FrameSwatch, 'id' | 'name' | 'images' | 'coverImageId' | 'coverImageUrl'> | null,
  options: ImageDisplayOptions = {}
): string | null {
  return resolveImageFallbackCandidates(product, swatch, options)[0] ?? null;
}

/**
 * Shared gallery resolver for Product Detail Page.
 * - When `useVariantGallery` is true and the selected swatch has its own images,
 *   returns that variant's gallery first (cover promoted first), followed by
 *   deduplicated main product images (main cover order preserved).
 * - Otherwise returns the main product gallery (cover promoted first).
 * - Only falls back to swatch images when no main product gallery exists at all.
 */
export function resolveStorefrontGallery(
  product?: Partial<ProductMediaSource> | null,
  swatch?: Pick<FrameSwatch, 'id' | 'name' | 'images' | 'coverImageId' | 'coverImageUrl'> | null,
  options: { useVariantGallery?: boolean } = {}
): StorefrontGalleryResolution {
  const productImages = resolveProductFallbackGalleryImages(product);
  const swatchImages = getSwatchGalleryAssets(product, swatch);

  if (options.useVariantGallery && swatchImages.length > 0) {
    const entries: StorefrontGalleryImage[] = [];
    const seenUrls = new Set<string>();
    appendUniqueGalleryEntries(entries, seenUrls, swatchImages, 'variant');
    appendUniqueGalleryEntries(entries, seenUrls, productImages, 'product');

    return {
      source: 'variant',
      images: entries.map((entry) => entry.asset),
      entries,
      fallbackImages: productImages,
    };
  }

  if (productImages.length > 0) {
    const entries: StorefrontGalleryImage[] = [];
    const seenUrls = new Set<string>();
    appendUniqueGalleryEntries(entries, seenUrls, productImages, 'product');

    return {
      source: 'product',
      images: entries.map((entry) => entry.asset),
      entries,
      fallbackImages: swatchImages,
    };
  }

  if (swatchImages.length > 0) {
    const entries: StorefrontGalleryImage[] = [];
    const seenUrls = new Set<string>();
    appendUniqueGalleryEntries(entries, seenUrls, swatchImages, 'variant');

    return {
      source: 'variant',
      images: entries.map((entry) => entry.asset),
      entries,
      fallbackImages: [],
    };
  }

  return {
    source: 'none',
    images: [],
    entries: [],
    fallbackImages: [],
  };
}

/**
 * Resolves the ordered gallery images for a selected frame color swatch:
 * swatch.images (cover promoted first) + deduplicated main product images ->
 * product-level fallback gallery -> [] (caller renders interactive SVG studio views).
 */
export function resolveGalleryImagesForSwatch(
  product?: Partial<ProductMediaSource> | null,
  swatch?: Pick<FrameSwatch, 'id' | 'name' | 'images' | 'coverImageId' | 'coverImageUrl'> | null
): ProductImageAsset[] {
  return resolveStorefrontGallery(product, swatch, {
    useVariantGallery: Boolean(swatch),
  }).images;
}
