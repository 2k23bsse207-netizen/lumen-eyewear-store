import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  EYEWEAR_ANGLE_LABELS,
  formatEyewearAngleLabel,
  getStoredProductGalleryAssets,
  normalizeLegacyImageUrls,
  resolveGalleryImagesForSwatch,
  resolveProductCoverImage,
  resolveProductFallbackCoverImage,
  resolveProductFallbackGalleryImages,
  resolveSwatchCoverImage,
  resolveSwatchOwnCoverImage,
  sanitizeImageAssets,
} from '@/lib/productMedia';
import type {
  EyewearImageAngle,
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

  it('uses the selected swatch gallery when it has photos', () => {
    const out = resolveGalleryImagesForSwatch(
      { name: 'Aria', imageUrl: '/images/main.jpg' },
      {
        id: 'black',
        name: 'Black',
        images: [asset('b-side', 0), asset('b-front', 1)],
        coverImageId: 'b-front',
      }
    );
    assert.deepEqual(out.map((a) => a.id), ['b-front', 'b-side']);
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
