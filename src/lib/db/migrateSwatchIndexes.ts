import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { connectToDatabase, mongoose } from '@/lib/db/mongoose';
import { loadLocalEnvFiles } from '@/lib/db/seed';
import { ProductModel } from '@/models/Product';

export interface SwatchIndexAuditProduct {
  id: string;
  slug: string;
  sku: string;
  swatches: Array<{
    id: string;
    sku?: string | null;
    isDefault?: boolean;
  }>;
}

export interface SwatchIndexAuditReport {
  totalProducts: number;
  duplicateSwatchSkus: Array<{ sku: string; occurrences: Array<{ productId: string; slug: string; swatchId: string }> }>;
  duplicateSwatchIds: Array<{ productId: string; slug: string; swatchId: string; count: number }>;
  emptySwatchSkus: Array<{ productId: string; slug: string; swatchId: string }>;
  multipleDefaultSwatches: Array<{ productId: string; slug: string; defaultCount: number }>;
  readyForPartialUniqueIndex: boolean;
}

/**
 * Pure audit analyzer over product swatch arrays before applying the catalog-wide
 * partial unique index `{ 'swatches.sku': 1 }`.
 */
export function analyzeSwatchIntegrity(
  products: ReadonlyArray<SwatchIndexAuditProduct>
): SwatchIndexAuditReport {
  const skuOccurrences = new Map<
    string,
    Array<{ productId: string; slug: string; swatchId: string }>
  >();
  const duplicateSwatchIds: SwatchIndexAuditReport['duplicateSwatchIds'] = [];
  const emptySwatchSkus: SwatchIndexAuditReport['emptySwatchSkus'] = [];
  const multipleDefaultSwatches: SwatchIndexAuditReport['multipleDefaultSwatches'] = [];

  for (const product of products) {
    const idCounts = new Map<string, number>();
    let defaultCount = 0;

    for (const swatch of product.swatches ?? []) {
      const id = typeof swatch.id === 'string' ? swatch.id.trim() : '';
      if (id) {
        idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
      }

      if (swatch.isDefault === true) {
        defaultCount += 1;
      }

      if (typeof swatch.sku === 'string') {
        const trimmed = swatch.sku.trim();
        if (trimmed === '') {
          emptySwatchSkus.push({ productId: product.id, slug: product.slug, swatchId: id });
        } else {
          const list = skuOccurrences.get(trimmed) ?? [];
          list.push({ productId: product.id, slug: product.slug, swatchId: id });
          skuOccurrences.set(trimmed, list);
        }
      }
    }

    for (const [swatchId, count] of idCounts.entries()) {
      if (count > 1) {
        duplicateSwatchIds.push({ productId: product.id, slug: product.slug, swatchId, count });
      }
    }

    if (defaultCount > 1) {
      multipleDefaultSwatches.push({
        productId: product.id,
        slug: product.slug,
        defaultCount,
      });
    }
  }

  const duplicateSwatchSkus: SwatchIndexAuditReport['duplicateSwatchSkus'] = [];
  for (const [sku, occurrences] of skuOccurrences.entries()) {
    if (occurrences.length > 1) {
      duplicateSwatchSkus.push({ sku, occurrences });
    }
  }

  const readyForPartialUniqueIndex =
    duplicateSwatchSkus.length === 0 &&
    duplicateSwatchIds.length === 0 &&
    multipleDefaultSwatches.length === 0;

  return {
    totalProducts: products.length,
    duplicateSwatchSkus,
    duplicateSwatchIds,
    emptySwatchSkus,
    multipleDefaultSwatches,
    readyForPartialUniqueIndex,
  };
}

/**
 * Inspects live Product documents for swatch SKU/ID/default conflicts.
 * Dry-run by default: only creates ProductModel indexes when `apply: true`
 * (CLI `--apply`) AND the audit reports zero blocking conflicts.
 */
export async function runSwatchIndexMigration(options: { apply?: boolean } = {}): Promise<{
  mode: 'dry-run' | 'apply';
  report: SwatchIndexAuditReport;
  indexesAfterApply?: string[];
}> {
  await connectToDatabase();

  const docs = await ProductModel.find({})
    .select('_id slug sku swatches.id swatches.sku swatches.isDefault')
    .lean();

  const products: SwatchIndexAuditProduct[] = docs.map((doc) => ({
    id: String(doc._id),
    slug: doc.slug,
    sku: doc.sku,
    swatches: Array.isArray(doc.swatches)
      ? doc.swatches.map((sw) => ({
          id: sw.id,
          sku: sw.sku,
          isDefault: sw.isDefault,
        }))
      : [],
  }));

  const report = analyzeSwatchIntegrity(products);

  if (!options.apply) {
    return { mode: 'dry-run', report };
  }

  if (!report.readyForPartialUniqueIndex) {
    throw new Error(
      'Cannot apply swatches.sku partial unique index while duplicate SKUs, duplicate swatch IDs, or multiple default swatches exist.'
    );
  }

  await ProductModel.createIndexes();
  const rawIndexes = await ProductModel.collection.indexes();
  const indexesAfterApply = rawIndexes
    .map((idx) => idx.name)
    .filter((name): name is string => typeof name === 'string');

  return { mode: 'apply', report, indexesAfterApply };
}

async function runCli(): Promise<void> {
  loadLocalEnvFiles();
  const apply = process.argv.includes('--apply');

  try {
    const result = await runSwatchIndexMigration({ apply });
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
    const message = err instanceof Error ? err.message : 'Unexpected migration check error.';
    console.error(`Swatch index check failed: ${message}`);
    process.exitCode = 1;
  });
}
