import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Types } from 'mongoose';
import { buildSeedProductPayloads, loadLocalEnvFiles } from '@/lib/db/seed';
import { connectToDatabase, mongoose } from '@/lib/db/mongoose';
import { ProductModel } from '@/models';

/**
 * One-time backfill of `Product.sourceId` from the legacy frontend catalog ids
 * (D1). DRY-RUN BY DEFAULT — pass `--apply` to write. Never overwrites an
 * existing conflicting sourceId. Requires explicit approval before running
 * against any environment (see tracker).
 */
export type SourceIdPlanAction =
  | 'set'
  | 'already-set'
  | 'conflict'
  | 'unmatched';

export interface SourceIdPlanEntry {
  productId: string | null;
  slug: string;
  sku: string;
  sourceId: string;
  action: SourceIdPlanAction;
}

export interface ExistingProductForPlan {
  _id: string;
  slug: string;
  sku: string;
  sourceId?: string | null;
}

/**
 * Pure planning step (unit-tested): matches seed entries to persisted products
 * by slug, then sku, and decides per product without writing anything.
 */
export function computeSourceIdPlan(
  seeds: Array<{ sourceId: string; slug: string; sku: string }>,
  existing: ExistingProductForPlan[]
): SourceIdPlanEntry[] {
  const bySlug = new Map(existing.map((p) => [p.slug, p]));
  const bySku = new Map(existing.map((p) => [p.sku, p]));

  return seeds.map((seed) => {
    const product = bySlug.get(seed.slug) ?? bySku.get(seed.sku);
    if (!product) {
      return {
        productId: null,
        slug: seed.slug,
        sku: seed.sku,
        sourceId: seed.sourceId,
        action: 'unmatched',
      };
    }

    const action: SourceIdPlanAction = !product.sourceId
      ? 'set'
      : product.sourceId === seed.sourceId
        ? 'already-set'
        : 'conflict';

    return {
      productId: product._id,
      slug: product.slug,
      sku: product.sku,
      sourceId: seed.sourceId,
      action,
    };
  });
}

async function runCli(): Promise<void> {
  loadLocalEnvFiles();
  const apply = process.argv.includes('--apply');

  try {
    await connectToDatabase();

    const seeds = buildSeedProductPayloads().map((entry) => ({
      sourceId: entry.sourceId,
      slug: entry.payload.slug,
      sku: entry.payload.sku,
    }));

    const existing = await ProductModel.find({})
      .select('_id slug sku sourceId')
      .lean();

    const plan = computeSourceIdPlan(
      seeds,
      existing.map((doc) => ({
        _id: String(doc._id),
        slug: doc.slug,
        sku: doc.sku,
        sourceId: doc.sourceId ?? null,
      }))
    );

    let written = 0;
    if (apply) {
      for (const entry of plan) {
        if (entry.action !== 'set' || !entry.productId) continue;
        await ProductModel.updateOne(
          { _id: new Types.ObjectId(entry.productId) },
          { $set: { sourceId: entry.sourceId } }
        );
        written += 1;
      }
    }

    console.log(
      JSON.stringify(
        { mode: apply ? 'apply' : 'dry-run', written, plan },
        null,
        2
      )
    );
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
      err instanceof Error ? err.message : 'Unexpected sourceId migration error.';
    console.error(`Product sourceId migration failed: ${message}`);
    process.exitCode = 1;
  });
}
