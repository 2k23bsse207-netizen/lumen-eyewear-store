import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  EYEWEAR_ANGLE_LABELS,
  formatEyewearAngleLabel,
  getStoredProductGalleryAssets,
  normalizeLegacyImageUrls,
  resolveGalleryImagesForSwatch,
  resolveImageFallbackCandidates,
  resolveProductCoverImage,
  resolveProductDisplayImage,
  resolveProductFallbackCoverImage,
  resolveProductFallbackGalleryImages,
  resolveStorefrontGallery,
  resolveSwatchCoverImage,
  resolveSwatchOwnCoverImage,
  sanitizeImageAssets,
} from '@/lib/productMedia';
import { ProductCard } from '@/components/ui/ProductCard';
import { EyewearThumbnail } from '@/components/ui/EyewearThumbnail';
import { ProductGallery } from '@/components/pdp/ProductGallery';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type {
  EyewearImageAngle,
  EyewearProduct,
  FrameSwatch,
  ProductImageAsset,
} from '@/types/eyewear';

/** Mirrors the module's private `RawImageAsset` input shape. */
type RawImageAsset = Partial<ProductImageAsset> & { storageKey?: unknown };

const asset = (
  id: string,
  sortOrder: number,
  extra: Partial<ProductImageAsset> = {}
): ProductImageAsset => ({ id, url: `/images/${id}.jpg`, sortOrder, ...extra });

describe('productMedia: formatEyewearAngleLabel', () => {
  it('maps every declared angle to its display label', () => {
    for (const [angle, label] of Object.entries(EYEWEAR_ANGLE_LABELS)) {
      assert.equal(formatEyewearAngleLabel(angle as EyewearImageAngle), label);
    }
  });

  it('falls back to a 1-based index label for unknown or missing angles', () => {
    assert.equal(formatEyewearAngleLabel(undefined, 0), 'View 1');
    assert.equal(formatEyewearAngleLabel('top' as EyewearImageAngle, 3), 'View 4');
  });
});

describe('productMedia: sanitizeImageAssets', () => {
  it('drops assets without a usable url or id', () => {
    const out = sanitizeImageAssets([
      { id: 'ok', url: '/images/ok.jpg', sortOrder: 0 },
      { id: 'no-url', sortOrder: 1 },
      { id: 'bad-url', url: 'javascript:alert(1)', sortOrder: 2 },
      { url: '/images/no-id.jpg', sortOrder: 3 },
      { id: '   ', url: '/images/blank.jpg', sortOrder: 4 },
    ]);
    assert.deepEqual(out.map((a) => a.id), ['ok']);
  });

  it('strips internal storageKey and never echoes it back', () => {
    const raw: RawImageAsset[] = [
      { id: 'a', url: '/images/a.jpg', sortOrder: 0, storageKey: 'private/key.jpg' },
    ];
    const out = sanitizeImageAssets(raw);
    assert.equal(out.length, 1);
    assert.ok(!('storageKey' in out[0]));
  });

  it('sorts by sortOrder then original index', () => {
    const out = sanitizeImageAssets([
      { id: 'c', url: '/images/c.jpg', sortOrder: 2 },
      { id: 'a', url: '/images/a.jpg', sortOrder: 1 },
      { id: 'b', url: '/images/b.jpg', sortOrder: 1 },
    ]);
    assert.deepEqual(out.map((a) => a.id), ['a', 'b', 'c']);
  });

  it('normalises angle, alt and dimensions, discarding invalid values', () => {
    const out = sanitizeImageAssets([
      {
        id: 'a',
        url: '/images/a.jpg',
        sortOrder: 0,
        angle: 'side',
        alt: '  Side of the frame  ',
        width: 800,
        height: -10,
      },
      {
        id: 'b',
        url: '/images/b.jpg',
        sortOrder: 1,
        angle: 'top' as EyewearImageAngle,
        alt: '   ',
        width: 1.5,
        height: 600,
      },
    ]);
    assert.equal(out[0].angle, 'side');
    assert.equal(out[0].alt, 'Side of the frame');
    assert.equal(out[0].width, 800);
    assert.ok(!('height' in out[0]));
    assert.ok(!('angle' in out[1]));
    assert.ok(!('alt' in out[1]));
    assert.ok(!('width' in out[1]));
    assert.equal(out[1].height, 600);
  });

  it('falls back to the array position when sortOrder is not a usable integer', () => {
    const out = sanitizeImageAssets([
      { id: 'a', url: '/images/a.jpg', sortOrder: -3 },
      { id: 'b', url: '/images/b.jpg', sortOrder: 2.5 },
    ]);
    assert.deepEqual(
      out.map((a) => [a.id, a.sortOrder]),
      [
        ['a', 0],
        ['b', 1],
      ]
    );
  });

  it('returns [] for null, undefined, non-arrays and empty input', () => {
    assert.deepEqual(sanitizeImageAssets(null), []);
    assert.deepEqual(sanitizeImageAssets(undefined), []);
    assert.deepEqual(sanitizeImageAssets([]), []);
    assert.deepEqual(sanitizeImageAssets('nope' as unknown as RawImageAsset[]), []);
  });
});

describe('productMedia: normalizeLegacyImageUrls', () => {
  it('converts legacy string urls into ordered assets with stable ids', () => {
    const out = normalizeLegacyImageUrls([
      '/images/one.jpg',
      'https://cdn.example/two.jpg',
    ]);
    assert.deepEqual(out, [
      { id: 'legacy-image-0', url: '/images/one.jpg', sortOrder: 0 },
      { id: 'legacy-image-1', url: 'https://cdn.example/two.jpg', sortOrder: 1 },
    ]);
  });

  it('drops unsafe urls and non-string entries while keeping indexes stable', () => {
    const out = normalizeLegacyImageUrls([
      'javascript:alert(1)',
      42 as unknown as string,
      '/images/kept.jpg',
    ]);
    assert.deepEqual(out, [
      { id: 'legacy-image-2', url: '/images/kept.jpg', sortOrder: 2 },
    ]);
  });

  it('returns [] for empty or missing input', () => {
    assert.deepEqual(normalizeLegacyImageUrls(undefined), []);
    assert.deepEqual(normalizeLegacyImageUrls([]), []);
  });
});

describe('productMedia: getStoredProductGalleryAssets', () => {
  it('prefers structured galleryImages over legacy urls', () => {
    const out = getStoredProductGalleryAssets({
      galleryImages: [asset('g1', 0)],
      images: ['/images/legacy.jpg'],
    });
    assert.deepEqual(out.map((a) => a.id), ['g1']);
  });

  it('falls back to legacy images when galleryImages is empty', () => {
    const out = getStoredProductGalleryAssets({
      galleryImages: [],
      images: ['/images/legacy.jpg'],
    });
    assert.deepEqual(out.map((a) => a.id), ['legacy-image-0']);
  });

  it('returns [] when neither source has assets', () => {
    assert.deepEqual(getStoredProductGalleryAssets({ images: [] }), []);
    assert.deepEqual(getStoredProductGalleryAssets(null), []);
  });
});

describe('productMedia: swatch cover resolution', () => {
  const swatch: FrameSwatch = {
    id: 'black',
    name: 'Black',
    hex: '#111111',
    images: [asset('b-front', 0), asset('b-side', 1)],
    coverImageId: 'b-side',
  };

  it('resolves the swatch cover from coverImageId', () => {
    assert.equal(resolveSwatchOwnCoverImage(swatch), '/images/b-side.jpg');
  });

  it('ignores a coverImageId that is not in the swatch gallery and uses the first asset', () => {
    assert.equal(
      resolveSwatchOwnCoverImage({ ...swatch, coverImageId: 'missing' }),
      '/images/b-front.jpg'
    );
  });

  it('prefers an explicit safe coverImageUrl when coverImageId does not match', () => {
    assert.equal(
      resolveSwatchOwnCoverImage({
        ...swatch,
        coverImageId: 'missing',
        coverImageUrl: '/images/explicit.jpg',
      }),
      '/images/explicit.jpg'
    );
  });

  it('returns null when the swatch has no media at all', () => {
    assert.equal(resolveSwatchOwnCoverImage({}), null);
    assert.equal(resolveSwatchOwnCoverImage(null), null);
  });
});

describe('productMedia: product cover resolution', () => {
  const product = {
    name: 'Aria Classic',
    imageUrl: '/images/product-main.jpg',
    coverImageId: 'g2',
    galleryImages: [asset('g1', 0), asset('g2', 1)],
    swatches: [
      { id: 'black', name: 'Black', hex: '#111111', images: [asset('s1', 0)] },
    ] as FrameSwatch[],
  };

  it('prefers coverImageId over imageUrl', () => {
    assert.equal(resolveProductFallbackCoverImage(product), '/images/g2.jpg');
  });

  it('falls back to imageUrl when coverImageId does not match the gallery', () => {
    assert.equal(
      resolveProductFallbackCoverImage({ ...product, coverImageId: 'nope' }),
      '/images/product-main.jpg'
    );
  });

  it('never borrows a swatch photo as the product-level fallback', () => {
    // A colour-specific photo must not become the generic product cover.
    const out = resolveProductFallbackCoverImage({
      ...product,
      coverImageId: undefined,
      imageUrl: undefined,
      galleryImages: [],
    });
    assert.equal(out, null);
  });

  it('resolves the canonical cover from gallery, then swatches, then null', () => {
    assert.equal(resolveProductCoverImage(product), '/images/g2.jpg');
    assert.equal(
      resolveProductCoverImage({
        ...product,
        coverImageId: undefined,
        imageUrl: undefined,
        galleryImages: [],
      }),
      '/images/s1.jpg'
    );
    assert.equal(
      resolveProductCoverImage({ swatches: [] }),
      null
    );
    assert.equal(resolveProductCoverImage(null), null);
  });
});

describe('productMedia: resolveSwatchCoverImage', () => {
  const product = {
    name: 'Aria Classic',
    imageUrl: '/images/product-main.jpg',
    swatches: [] as FrameSwatch[],
  };
  const withPhotos: FrameSwatch = {
    id: 'black',
    name: 'Black',
    hex: '#111111',
    images: [asset('b1', 0)],
  };
  const bareSwatch: FrameSwatch = { id: 'red', name: 'Red', hex: '#FF0000' };

  it('uses the selected swatch photo when it has one', () => {
    assert.equal(resolveSwatchCoverImage(product, withPhotos), '/images/b1.jpg');
  });

  it('falls back to the product cover, not another colour, when the swatch has no media', () => {
    assert.equal(resolveSwatchCoverImage(product, bareSwatch), '/images/product-main.jpg');
  });

  it('returns the product cover when no swatch is selected', () => {
    assert.equal(resolveSwatchCoverImage(product, null), '/images/product-main.jpg');
  });

  it('returns null when neither the swatch nor the product has media', () => {
    assert.equal(resolveSwatchCoverImage({ swatches: [] }, bareSwatch), null);
    assert.equal(resolveSwatchCoverImage(null, null), null);
  });
});

describe('productMedia: gallery resolution', () => {
  it('promotes the product cover to the first slide', () => {
    const out = resolveProductFallbackGalleryImages({
      coverImageId: 'g2',
      galleryImages: [asset('g1', 0), asset('g2', 1), asset('g3', 2)],
    });
    assert.deepEqual(out.map((a) => a.id), ['g2', 'g1', 'g3']);
  });

  it('synthesises a single front slide from imageUrl when no gallery exists', () => {
    const out = resolveProductFallbackGalleryImages({
      name: 'Aria Classic',
      imageUrl: '/images/main.jpg',
      images: [],
    });
    assert.equal(out.length, 1);
    assert.equal(out[0].url, '/images/main.jpg');
    assert.equal(out[0].angle, 'front');
    assert.equal(out[0].alt, 'Aria Classic');
  });

  it('returns [] when there is no gallery and no imageUrl', () => {
    assert.deepEqual(resolveProductFallbackGalleryImages({ images: [] }), []);
    assert.deepEqual(resolveProductFallbackGalleryImages(null), []);
  });

  it('uses the selected swatch gallery first followed by main product images', () => {
    const out = resolveGalleryImagesForSwatch(
      { name: 'Aria', imageUrl: '/images/main.jpg' },
      {
        id: 'black',
        name: 'Black',
        images: [asset('b-side', 0), asset('b-front', 1)],
        coverImageId: 'b-front',
      }
    );
    assert.deepEqual(
      out.map((a) => a.id),
      ['b-front', 'b-side', 'product-cover']
    );
  });

  it('uses a lone swatch coverImageUrl as a single front slide', () => {
    const out = resolveGalleryImagesForSwatch(
      { name: 'Aria' },
      { id: 'red', name: 'Red', coverImageUrl: '/images/red.jpg' }
    );
    assert.equal(out.length, 1);
    assert.equal(out[0].url, '/images/red.jpg');
    assert.equal(out[0].alt, 'Aria — Red');
  });

  it('falls back to the product gallery when the swatch has no media', () => {
    const out = resolveGalleryImagesForSwatch(
      { name: 'Aria', imageUrl: '/images/main.jpg', images: [] },
      { id: 'red', name: 'Red' }
    );
    assert.deepEqual(
      out.map((a) => a.url),
      ['/images/main.jpg']
    );
  });

  it('returns [] when neither swatch nor product has media', () => {
    assert.deepEqual(
      resolveGalleryImagesForSwatch({ images: [] }, { id: 'x', name: 'X' }),
      []
    );
  });
});

describe('Storefront image priority regression (2 main images + 1 variant image)', () => {
  const mainCover: ProductImageAsset = {
    id: 'img-main-1',
    url: '/uploads/main-cover.png',
    angle: 'front',
    sortOrder: 0,
  };
  const mainSecond: ProductImageAsset = {
    id: 'img-main-2',
    url: '/uploads/main-side.png',
    angle: 'side',
    sortOrder: 1,
  };
  const variantOneImage: ProductImageAsset = {
    id: 'swimg-green-1',
    url: '/uploads/variant-green.jpg',
    angle: 'front',
    sortOrder: 0,
  };

  const variantWithImage: FrameSwatch = {
    id: 'sw-green',
    name: 'Green',
    hex: '#166534',
    coverImageId: variantOneImage.id,
    coverImageUrl: variantOneImage.url,
    images: [variantOneImage],
  };
  const variantWithoutImage: FrameSwatch = {
    id: 'sw-black',
    name: 'Black',
    hex: '#111827',
  };

  const product: EyewearProduct = {
    ...HOLIDAY_BEST_SELLERS[0]!,
    id: 'prod-ray-ban',
    slug: 'ray-ban',
    name: 'Ray Ban',
    coverImageId: mainCover.id,
    imageUrl: mainCover.url,
    galleryImages: [mainCover, mainSecond],
    swatches: [variantWithImage, variantWithoutImage],
  };

  it('prefers the main product cover by default and variant image only when explicitly preferred', () => {
    assert.equal(
      resolveProductDisplayImage(product, variantWithImage, { preferSwatch: false }),
      '/uploads/main-cover.png'
    );
    assert.equal(
      resolveProductDisplayImage(product, variantWithImage, { preferSwatch: true }),
      '/uploads/variant-green.jpg'
    );
    assert.equal(
      resolveProductDisplayImage(product, variantWithoutImage, { preferSwatch: true }),
      '/uploads/main-cover.png'
    );

    assert.deepEqual(
      resolveImageFallbackCandidates(product, variantWithImage, { preferSwatch: true }),
      ['/uploads/variant-green.jpg', '/uploads/main-cover.png']
    );
    assert.deepEqual(
      resolveImageFallbackCandidates(product, variantWithImage, { preferSwatch: false }),
      ['/uploads/main-cover.png', '/uploads/variant-green.jpg']
    );
  });

  it('resolves main product gallery on initial load and combines variant-first + main images on selection', () => {
    const initial = resolveStorefrontGallery(product, variantWithImage, {
      useVariantGallery: false,
    });
    assert.equal(initial.source, 'product');
    assert.deepEqual(
      initial.images.map((a) => a.url),
      ['/uploads/main-cover.png', '/uploads/main-side.png']
    );
    assert.deepEqual(
      initial.entries.map((e) => e.source),
      ['product', 'product']
    );

    const selectedWithMedia = resolveStorefrontGallery(product, variantWithImage, {
      useVariantGallery: true,
    });
    assert.equal(selectedWithMedia.source, 'variant');
    assert.deepEqual(
      selectedWithMedia.images.map((a) => a.url),
      ['/uploads/variant-green.jpg', '/uploads/main-cover.png', '/uploads/main-side.png']
    );
    assert.deepEqual(
      selectedWithMedia.entries.map((e) => ({ url: e.asset.url, source: e.source })),
      [
        { url: '/uploads/variant-green.jpg', source: 'variant' },
        { url: '/uploads/main-cover.png', source: 'product' },
        { url: '/uploads/main-side.png', source: 'product' },
      ]
    );
    assert.deepEqual(
      selectedWithMedia.fallbackImages.map((a) => a.url),
      ['/uploads/main-cover.png', '/uploads/main-side.png']
    );

    const selectedWithoutMedia = resolveStorefrontGallery(product, variantWithoutImage, {
      useVariantGallery: true,
    });
    assert.equal(selectedWithoutMedia.source, 'product');
    assert.deepEqual(
      selectedWithoutMedia.images.map((a) => a.url),
      ['/uploads/main-cover.png', '/uploads/main-side.png']
    );
    assert.deepEqual(
      selectedWithoutMedia.entries.map((e) => e.source),
      ['product', 'product']
    );
  });

  it('deduplicates shared URLs (keeping variant entry first) and preserves cover order in both galleries', () => {
    const sharedUrl = '/uploads/shared-front.png';
    const richProduct: EyewearProduct = {
      ...product,
      coverImageId: 'main-cover-id',
      imageUrl: '/uploads/main-hero.png',
      galleryImages: [
        { id: 'main-other', url: sharedUrl, angle: 'front', sortOrder: 0 },
        { id: 'main-cover-id', url: '/uploads/main-hero.png', angle: 'angled', sortOrder: 1 },
        { id: 'main-case', url: '/uploads/main-case.png', angle: 'case', sortOrder: 2 },
      ],
    };
    const richVariant: FrameSwatch = {
      id: 'sw-tortoise',
      name: 'Tortoise',
      hex: '#7C4A21',
      coverImageId: 'sw-cover-id',
      images: [
        { id: 'sw-shared', url: sharedUrl, angle: 'side', sortOrder: 0 },
        { id: 'sw-cover-id', url: '/uploads/sw-hero.png', angle: 'front', sortOrder: 1 },
        { id: 'sw-dup-in-swatch', url: '/uploads/sw-hero.png', angle: 'detail', sortOrder: 2 },
      ],
    };

    const resolved = resolveStorefrontGallery(richProduct, richVariant, {
      useVariantGallery: true,
    });

    assert.equal(resolved.source, 'variant');
    assert.deepEqual(
      resolved.entries.map((e) => ({ id: e.asset.id, url: e.asset.url, source: e.source })),
      [
        { id: 'sw-cover-id', url: '/uploads/sw-hero.png', source: 'variant' },
        { id: 'sw-shared', url: sharedUrl, source: 'variant' },
        { id: 'main-cover-id', url: '/uploads/main-hero.png', source: 'product' },
        { id: 'main-case', url: '/uploads/main-case.png', source: 'product' },
      ]
    );
  });

  it('handles variant-only products with no main gallery images', () => {
    const variantOnlyProduct: EyewearProduct = {
      ...product,
      coverImageId: undefined,
      imageUrl: undefined,
      galleryImages: [],
    };
    const resolved = resolveStorefrontGallery(variantOnlyProduct, variantWithImage, {
      useVariantGallery: true,
    });
    assert.equal(resolved.source, 'variant');
    assert.deepEqual(
      resolved.entries.map((e) => ({ url: e.asset.url, source: e.source })),
      [{ url: '/uploads/variant-green.jpg', source: 'variant' }]
    );
    assert.deepEqual(resolved.fallbackImages, []);
  });

  it('renders ProductCard with the main product cover image and a clean /products/[slug] link', () => {
    const html = renderToStaticMarkup(
      React.createElement(ProductCard, {
        product,
        isFavorite: false,
        onToggleFavorite: () => {},
        onOpenQuickView: () => {},
        onAddToCart: () => {},
      })
    );
    assert.ok(html.includes('/uploads/main-cover.png'));
    assert.equal(html.includes('/uploads/variant-green.jpg'), false);
    assert.ok(html.includes('href="/products/ray-ban"'));
    assert.equal(html.includes('?color=sw-green'), false);
  });

  it('renders ProductGallery with main images on initial load and keeps them after variant images on selection', () => {
    const initialHtml = renderToStaticMarkup(
      React.createElement(ProductGallery, {
        product,
        selectedSwatch: variantWithImage,
        hasSelectedVariant: false,
        selectedLensTint: 'clear',
        isFavorite: false,
        onToggleFavorite: () => {},
      })
    );
    assert.ok(initialHtml.includes('/uploads/main-cover.png'));
    assert.ok(initialHtml.includes('/uploads/main-side.png'));
    assert.equal(initialHtml.includes('/uploads/variant-green.jpg'), false);
    assert.equal(initialHtml.includes('>Green</span>'), false);
    assert.equal(initialHtml.includes('3D Try-On'), false);
    assert.equal(initialHtml.includes('3D View'), false);
    assert.equal(initialHtml.includes('data-slide-kind="viewer"'), false);

    const selectedVariantHtml = renderToStaticMarkup(
      React.createElement(ProductGallery, {
        product,
        selectedSwatch: variantWithImage,
        hasSelectedVariant: true,
        selectedLensTint: 'clear',
        isFavorite: false,
        onToggleFavorite: () => {},
      })
    );
    const variantIdx = selectedVariantHtml.indexOf('/uploads/variant-green.jpg');
    const mainCoverIdx = selectedVariantHtml.indexOf('/uploads/main-cover.png');
    const mainSideIdx = selectedVariantHtml.indexOf('/uploads/main-side.png');
    assert.ok(variantIdx !== -1);
    assert.ok(mainCoverIdx !== -1);
    assert.ok(mainSideIdx !== -1);
    assert.ok(variantIdx < mainCoverIdx);
    assert.ok(mainCoverIdx < mainSideIdx);
    assert.ok(selectedVariantHtml.includes('>Green</span>'));
    assert.ok(selectedVariantHtml.includes('alt="Ray Ban — Green (Front View)"'));
    assert.ok(selectedVariantHtml.includes('alt="Ray Ban (Front View)"'));
    assert.ok(selectedVariantHtml.includes('alt="Ray Ban (Side Profile)"'));
    assert.equal(selectedVariantHtml.includes('3D Try-On'), false);
    assert.equal(selectedVariantHtml.includes('data-slide-kind="viewer"'), false);

    const fallbackVariantHtml = renderToStaticMarkup(
      React.createElement(ProductGallery, {
        product,
        selectedSwatch: variantWithoutImage,
        hasSelectedVariant: true,
        selectedLensTint: 'clear',
        isFavorite: false,
        onToggleFavorite: () => {},
      })
    );
    assert.ok(fallbackVariantHtml.includes('/uploads/main-cover.png'));
    assert.ok(fallbackVariantHtml.includes('/uploads/main-side.png'));
    assert.equal(fallbackVariantHtml.includes('/uploads/variant-green.jpg'), false);
    assert.equal(fallbackVariantHtml.includes('>Black</span>'), false);
    assert.equal(fallbackVariantHtml.includes('3D Try-On'), false);
    assert.equal(fallbackVariantHtml.includes('data-slide-kind="viewer"'), false);
  });

  it('uses a scrollable thumbnail strip when combined slides exceed 5 and avoids colliding shared asset IDs', () => {
    const collidingProduct: EyewearProduct = {
      ...product,
      coverImageId: 'shared-id-1',
      imageUrl: '/uploads/m1.png',
      galleryImages: [
        { id: 'shared-id-1', url: '/uploads/m1.png', angle: 'front', sortOrder: 0 },
        { id: 'shared-id-2', url: '/uploads/m2.png', angle: 'angled', sortOrder: 1 },
        { id: 'shared-id-3', url: '/uploads/m3.png', angle: 'side', sortOrder: 2 },
      ],
    };
    const manyVariantSwatch: FrameSwatch = {
      id: 'sw-blue',
      name: 'Ocean Blue',
      hex: '#1D4ED8',
      coverImageId: 'shared-id-1',
      images: [
        { id: 'shared-id-1', url: '/uploads/v1.png', angle: 'front', sortOrder: 0 },
        { id: 'shared-id-2', url: '/uploads/v2.png', angle: 'angled', sortOrder: 1 },
        { id: 'shared-id-3', url: '/uploads/v3.png', angle: 'side', sortOrder: 2 },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(ProductGallery, {
        product: collidingProduct,
        selectedSwatch: manyVariantSwatch,
        hasSelectedVariant: true,
        selectedLensTint: 'clear',
        isFavorite: false,
        onToggleFavorite: () => {},
      })
    );

    const tabCount = (html.match(/role="tab"/g) || []).length;
    assert.equal(tabCount, 6); // 3 variant + 3 main, no 3D model saved
    assert.ok(html.includes('overflow-x-auto'));
    assert.equal(html.includes('sm:grid-cols-5'), false);
    assert.ok(html.includes('alt="Ray Ban — Ocean Blue (Front View)"'));
    assert.ok(html.includes('alt="Ray Ban (Front View)"'));
    assert.equal(html.includes('3D Try-On'), false);
    assert.equal(html.includes('3D View'), false);
  });

  it('renders the 4 SVG studio views when a product and swatch have no images', () => {
    const emptyProduct: EyewearProduct = {
      ...product,
      coverImageId: undefined,
      imageUrl: undefined,
      galleryImages: [],
      swatches: [variantWithoutImage],
    };
    const html = renderToStaticMarkup(
      React.createElement(ProductGallery, {
        product: emptyProduct,
        selectedSwatch: variantWithoutImage,
        hasSelectedVariant: true,
        selectedLensTint: 'clear',
        isFavorite: false,
        onToggleFavorite: () => {},
      })
    );
    const tabCount = (html.match(/role="tab"/g) || []).length;
    assert.equal(tabCount, 4);
    assert.equal(html.includes('3D Try-On'), false);
    assert.ok(html.includes('Front View'));
    assert.ok(html.includes('With Case'));
  });

  it('renders EyewearThumbnail using variant image for cart/checkout when available, else main cover', () => {
    const cardDefaultHtml = renderToStaticMarkup(
      React.createElement(EyewearThumbnail, {
        product,
        swatch: variantWithImage,
        preferSwatch: false,
      })
    );
    assert.ok(cardDefaultHtml.includes('/uploads/main-cover.png'));

    const cartWithVariantImgHtml = renderToStaticMarkup(
      React.createElement(EyewearThumbnail, {
        product,
        swatch: variantWithImage,
        preferSwatch: true,
      })
    );
    assert.ok(cartWithVariantImgHtml.includes('/uploads/variant-green.jpg'));

    const cartWithoutVariantImgHtml = renderToStaticMarkup(
      React.createElement(EyewearThumbnail, {
        product,
        swatch: variantWithoutImage,
        preferSwatch: true,
      })
    );
    assert.ok(cartWithoutVariantImgHtml.includes('/uploads/main-cover.png'));
  });
});
