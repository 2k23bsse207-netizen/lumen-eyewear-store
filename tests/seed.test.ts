import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PRODUCTS,
  PRODUCT_REVIEWS,
  getInitialCatalogProducts,
} from '@/lib/data';
import {
  buildSeedProductPayloads,
  buildSeedPromotionPayloads,
  buildSeedReviewPayloads,
  parseReviewCount,
  parseReviewDate,
  validateSeedPayloads,
} from '@/lib/db/seed';

describe('Database seed payload mapping & validation', () => {
  it('parses abbreviated and numeric reviewCount strings into integers', () => {
    assert.equal(parseReviewCount('2.4k'), 2400);
    assert.equal(parseReviewCount('940'), 940);
    assert.equal(parseReviewCount('1,250'), 1250);
    assert.equal(parseReviewCount(42), 42);
    assert.throws(() => parseReviewCount(''));
    assert.throws(() => parseReviewCount('-5'));
  });

  it('parses review dates cleanly', () => {
    const d = parseReviewDate('Dec 04, 2026');
    assert.equal(d instanceof Date, true);
    assert.equal(Number.isNaN(d.getTime()), false);
    assert.throws(() => parseReviewDate('not-a-date'));
  });

  it('maps all 14 catalog products with accurate prices, stock, SKUs, and slugs', () => {
    const catalog = getInitialCatalogProducts();
    const seeded = buildSeedProductPayloads();

    assert.equal(ALL_PRODUCTS.length, 14);
    assert.equal(seeded.length, 14);

    const skus = new Set(seeded.map((s) => s.payload.sku));
    const slugs = new Set(seeded.map((s) => s.payload.slug));
    assert.equal(skus.size, 14);
    assert.equal(slugs.size, 14);

    for (const source of catalog) {
      const match = seeded.find((s) => s.sourceId === source.id);
      assert.ok(match, `Missing mapped product for ${source.id}`);
      assert.equal(match.payload.sku, source.sku);
      assert.equal(match.payload.slug, source.slug);
      assert.equal(match.payload.name, source.name);
      assert.equal(match.payload.price, source.price);
      assert.equal(match.payload.originalPrice, source.originalPrice);
      assert.equal(match.payload.stock, source.stock);
      assert.equal(match.payload.status, 'active');
      assert.equal(match.payload.reviewCount, parseReviewCount(source.reviewCount));
    }
  });

  it('maps all 21 reviews without fabricating verified purchases or user accounts', () => {
    const reviews = buildSeedReviewPayloads();
    assert.equal(reviews.length, PRODUCT_REVIEWS.length);
    assert.equal(reviews.length, 21);

    const compositeKeys = new Set(
      reviews.map(
        (r) => `${r.sourceProductId}::${r.payload.author}::${r.payload.title}`
      )
    );
    assert.equal(compositeKeys.size, 21);

    const seedKeys = new Set(reviews.map((r) => r.payload.seedKey));
    assert.equal(seedKeys.size, 21);

    for (const entry of reviews) {
      assert.equal(entry.payload.seedKey, entry.sourceReviewId);
      assert.equal(entry.payload.verifiedPurchase, false);
      assert.equal('userId' in entry.payload, false);
      assert.equal('verifiedOrderId' in entry.payload, false);
    }
  });

  it('maps only genuinely configured promotion FF20', () => {
    const promos = buildSeedPromotionPayloads();
    assert.equal(promos.length, 1);
    assert.equal(promos[0].code, 'FF20');
    assert.equal(promos[0].discountType, 'percentage');
    assert.equal(promos[0].discountValue, 20);
    assert.equal(promos[0].isActive, true);
  });

  it('passes full Mongoose schema validation across all seed payloads', async () => {
    const validated = await validateSeedPayloads();
    assert.equal(validated.products.length, 14);
    assert.equal(validated.reviews.length, 21);
    assert.equal(validated.promotions.length, 1);
  });
});
