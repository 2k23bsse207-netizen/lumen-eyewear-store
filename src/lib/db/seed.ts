import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Types } from 'mongoose';
import { getInitialCatalogProducts, PRODUCT_REVIEWS } from '@/lib/data';
import { connectToDatabase, mongoose } from '@/lib/db/mongoose';
import {
  CartModel,
  OrderModel,
  ProductModel,
  PromotionModel,
  ReviewModel,
  UserModel,
  type IProduct,
  type IPromotion,
  type IReview,
} from '@/models';
import type { EyewearProduct, ProductReview } from '@/types/eyewear';

export interface SeedProductEntry {
  sourceId: string;
  payload: IProduct;
}

export interface SeedReviewEntry {
  sourceReviewId: string;
  sourceProductId: string;
  payload: Omit<IReview, 'productId'>;
}

export interface SeedEntityCounts {
  totalSource: number;
  inserted: number;
  updated: number;
  unchanged: number;
  totalInDb: number;
}

export interface SeedDatabaseResult {
  products: SeedEntityCounts;
  reviews: SeedEntityCounts;
  promotions: SeedEntityCounts;
  indexesEnsured: Record<string, string[]>;
  notes: string[];
}

export function parseReviewCount(raw: string | number): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0 || !Number.isInteger(raw)) {
      throw new Error(`Invalid numeric reviewCount: ${String(raw)}`);
    }
    return raw;
  }

  const normalized = raw.trim().toLowerCase().replace(/,/g, '');
  if (!normalized) {
    throw new Error('reviewCount string cannot be empty.');
  }

  if (normalized.endsWith('k')) {
    const base = Number(normalized.slice(0, -1));
    if (!Number.isFinite(base) || base < 0) {
      throw new Error(`Invalid abbreviated reviewCount: "${raw}"`);
    }
    return Math.round(base * 1000);
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
    throw new Error(`Invalid integer reviewCount: "${raw}"`);
  }
  return parsed;
}

export function parseReviewDate(rawDate: string): Date {
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid review date string: "${rawDate}"`);
  }
  return parsed;
}

export function mapProductToDocument(product: EyewearProduct): IProduct {
  const payload: IProduct = {
    slug: product.slug.trim().toLowerCase(),
    sku: product.sku.trim(),
    name: product.name.trim(),
    brandLine: product.brandLine.trim(),
    description: product.description.trim(),
    price: product.price,
    ...(typeof product.originalPrice === 'number'
      ? { originalPrice: product.originalPrice }
      : {}),
    stock: typeof product.stock === 'number' ? product.stock : 25,
    status: product.status ?? 'active',
    categoryTags: product.categoryTags.map((tag) => tag.trim().toLowerCase()),
    shape: product.shape,
    lensType: product.lensType ?? 'clear',
    ...(product.badge ? { badge: product.badge.trim() } : {}),
    deliveryNote: product.deliveryNote.trim(),
    ...(product.imageUrl ? { imageUrl: product.imageUrl.trim() } : {}),
    images: [],
    features: product.features.map((f) => f.trim()),
    specifications: { ...product.specifications },
    swatches: product.swatches.map((s) => ({
      id: s.id,
      name: s.name,
      hex: s.hex,
      ...(s.secondaryHex ? { secondaryHex: s.secondaryHex } : {}),
      ...(s.pattern ? { pattern: s.pattern } : {}),
    })),
    rating: product.rating,
    reviewCount: parseReviewCount(product.reviewCount),
  };

  return payload;
}

export function buildSeedProductPayloads(): SeedProductEntry[] {
  return getInitialCatalogProducts().map((product) => ({
    sourceId: product.id,
    payload: mapProductToDocument(product),
  }));
}

export function mapReviewToSeedPayload(
  review: ProductReview
): Omit<IReview, 'productId'> {
  const parsedDate = parseReviewDate(review.date);

  return {
    seedKey: review.id.trim(),
    author: review.author.trim(),
    rating: review.rating,
    title: review.title.trim(),
    comment: review.comment.trim(),
    // Source reviews have no verified Order or User records; never fabricate verified purchases.
    verifiedPurchase: false,
    fit: review.fit,
    quality: review.quality,
    helpfulCount: review.helpfulCount,
    helpfulVoterIds: [],
    createdAt: parsedDate,
    updatedAt: parsedDate,
  };
}

export function buildSeedReviewPayloads(): SeedReviewEntry[] {
  return PRODUCT_REVIEWS.map((review) => ({
    sourceReviewId: review.id,
    sourceProductId: review.productId,
    payload: mapReviewToSeedPayload(review),
  }));
}

export function buildSeedPromotionPayloads(): IPromotion[] {
  // Only FF20 has an actual discount configuration implemented.
  return [
    {
      code: 'FF20',
      promotionType: 'coupon',
      visibility: 'public',
      title: 'Friends & Family 20% Off',
      description: 'Take 20% off your frames and lens upgrades.',
      badgeText: '20% OFF',
      announcementText: 'Friends & Family Event — 20% off sitewide with code FF20',
      ctaLabel: 'Shop Now',
      discountType: 'percentage',
      discountValue: 20,
      minSubtotal: 0,
      firstOrderOnly: false,
      startsAt: new Date('2026-12-01T00:00:00.000Z'),
      endsAt: new Date('2026-12-31T23:59:59.000Z'),
      isActive: true,
      maxRedemptions: null,
      usageCount: 0,
      scope: 'store',
      targetProductIds: [],
      targetVariants: [],
      priority: 0,
      showInAnnouncementBar: true,
      stackable: false,
    },
  ];
}

export async function validateSeedPayloads(): Promise<{
  products: SeedProductEntry[];
  reviews: SeedReviewEntry[];
  promotions: IPromotion[];
}> {
  const products = buildSeedProductPayloads();
  const reviews = buildSeedReviewPayloads();
  const promotions = buildSeedPromotionPayloads();

  const knownSourceProductIds = new Set(products.map((p) => p.sourceId));
  const placeholderObjectId = new Types.ObjectId();

  for (const entry of products) {
    await new ProductModel(entry.payload).validate();
  }

  for (const entry of reviews) {
    if (!knownSourceProductIds.has(entry.sourceProductId)) {
      throw new Error(
        `Review "${entry.sourceReviewId}" references unknown productId "${entry.sourceProductId}".`
      );
    }
    await new ReviewModel({
      ...entry.payload,
      productId: placeholderObjectId,
    }).validate();
  }

  for (const promo of promotions) {
    await new PromotionModel(promo).validate();
  }

  return { products, reviews, promotions };
}

export async function ensureAllModelIndexes(): Promise<Record<string, string[]>> {
  const models = [
    { name: 'User', model: UserModel },
    { name: 'Product', model: ProductModel },
    { name: 'Cart', model: CartModel },
    { name: 'Order', model: OrderModel },
    { name: 'Review', model: ReviewModel },
    { name: 'Promotion', model: PromotionModel },
  ] as const;

  const indexesEnsured: Record<string, string[]> = {};

  for (const { name, model } of models) {
    await model.createIndexes();
    const rawIndexes = await model.collection.indexes();
    indexesEnsured[name] = rawIndexes
      .map((idx) => idx.name)
      .filter((idxName): idxName is string => typeof idxName === 'string');
  }

  return indexesEnsured;
}

export async function seedDatabase(): Promise<SeedDatabaseResult> {
  await connectToDatabase();

  const { products, reviews, promotions } = await validateSeedPayloads();
  const indexesEnsured = await ensureAllModelIndexes();

  const sourceIdToProductId = new Map<string, Types.ObjectId>();

  let productsInserted = 0;
  let productsUpdated = 0;
  let productsUnchanged = 0;

  for (const entry of products) {
    const existing = await ProductModel.findOne({
      $or: [{ sku: entry.payload.sku }, { slug: entry.payload.slug }],
    })
      .select('_id')
      .lean();

    if (existing?._id) {
      // Preserve any admin-managed changes on existing products.
      sourceIdToProductId.set(entry.sourceId, existing._id);
      productsUnchanged += 1;
      continue;
    }

    const doc = new ProductModel(entry.payload);
    await doc.validate();
    const saved = await doc.save();
    sourceIdToProductId.set(entry.sourceId, saved._id);
    productsInserted += 1;
  }

  let reviewsInserted = 0;
  let reviewsUpdated = 0;
  let reviewsUnchanged = 0;

  for (const entry of reviews) {
    const productObjectId = sourceIdToProductId.get(entry.sourceProductId);
    if (!productObjectId) {
      throw new Error(
        `Missing persisted Product _id for review "${entry.sourceReviewId}".`
      );
    }

    const existingBySeedKey = entry.payload.seedKey
      ? await ReviewModel.findOne({ seedKey: entry.payload.seedKey })
          .select('_id')
          .lean()
      : null;

    if (existingBySeedKey?._id) {
      reviewsUnchanged += 1;
      continue;
    }

    const legacyExisting = await ReviewModel.findOne({
      productId: productObjectId,
      author: entry.payload.author,
      title: entry.payload.title,
      userId: { $exists: false },
      verifiedOrderId: { $exists: false },
      seedKey: { $exists: false },
    })
      .select('_id')
      .lean();

    if (legacyExisting?._id) {
      // Backfill only seedKey on legacy seeded reviews; preserve admin edits and customer reviews.
      await ReviewModel.updateOne(
        { _id: legacyExisting._id, seedKey: { $exists: false } },
        { $set: { seedKey: entry.payload.seedKey } }
      );
      reviewsUpdated += 1;
      continue;
    }

    const doc = new ReviewModel({
      ...entry.payload,
      productId: productObjectId,
    });
    await doc.validate();
    await doc.save();
    reviewsInserted += 1;
  }

  let promotionsInserted = 0;
  let promotionsUpdated = 0;
  let promotionsUnchanged = 0;

  for (const promo of promotions) {
    const existing = await PromotionModel.findOne({ code: promo.code })
      .select('_id')
      .lean();

    if (existing?._id) {
      // Preserve any admin-managed promotion edits or usage counters.
      promotionsUnchanged += 1;
      continue;
    }

    const doc = new PromotionModel(promo);
    await doc.validate();
    await doc.save();
    promotionsInserted += 1;
  }

  const [totalProductsInDb, totalReviewsInDb, totalPromotionsInDb] =
    await Promise.all([
      ProductModel.countDocuments(),
      ReviewModel.countDocuments(),
      PromotionModel.countDocuments(),
    ]);

  return {
    products: {
      totalSource: products.length,
      inserted: productsInserted,
      updated: productsUpdated,
      unchanged: productsUnchanged,
      totalInDb: totalProductsInDb,
    },
    reviews: {
      totalSource: reviews.length,
      inserted: reviewsInserted,
      updated: reviewsUpdated,
      unchanged: reviewsUnchanged,
      totalInDb: totalReviewsInDb,
    },
    promotions: {
      totalSource: promotions.length,
      inserted: promotionsInserted,
      updated: promotionsUpdated,
      unchanged: promotionsUnchanged,
      totalInDb: totalPromotionsInDb,
    },
    indexesEnsured,
    notes: [
      'Product reviewCount display strings (e.g. "2.4k") were converted to integer values for ProductSchema.',
      'All 21 PRODUCT_REVIEWS were seeded with verifiedPurchase: false because no Order or User accounts exist in source data.',
      'Only promo code FF20 was seeded (configured in src/lib/checkout.ts); FIRST20 from NewsletterSection.tsx has no checkout implementation and was omitted.',
    ],
  };
}

/** Loads `.env.local` / `.env` when `MONGODB_URI` is unset (CLI scripts only). */
export function loadLocalEnvFiles(): void {
  if (process.env.MONGODB_URI) return;

  const cwd = process.cwd();
  const candidates = ['.env.local', '.env'];

  for (const filename of candidates) {
    const fullPath = path.join(cwd, filename);
    if (existsSync(fullPath) && typeof process.loadEnvFile === 'function') {
      process.loadEnvFile(fullPath);
      if (process.env.MONGODB_URI) return;
    }
  }
}

async function runCli(): Promise<void> {
  loadLocalEnvFiles();

  try {
    const result = await seedDatabase();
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
      err instanceof Error ? err.message : 'Unexpected database seed error.';
    console.error(`Database seed failed: ${message}`);
    process.exitCode = 1;
  });
}
