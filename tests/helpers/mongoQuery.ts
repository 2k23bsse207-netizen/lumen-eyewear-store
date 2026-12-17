import { getInitialCatalogProducts } from '@/lib/data';
import { parseReviewCount } from '@/lib/db/seed';
import type { EyewearProduct } from '@/types/eyewear';

/**
 * Minimal in-memory evaluator for the exact Mongo operator subset used by
 * `src/lib/api/catalogQuery.ts`. Lets parity tests run server-built filters
 * and sorts against fixtures without connecting to MongoDB.
 */

export type Doc = Record<string, unknown>;

function valueAt(doc: Doc, path: string): unknown {
  if (!path.includes('.')) return doc[path];
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc === null || acc === undefined) return undefined;
    return (acc as Doc)[key];
  }, doc);
}

export function matchesCondition(doc: Doc, condition: Doc): boolean {
  return Object.entries(condition).every(([key, value]) => {
    if (key === '$or') return (value as Doc[]).some((c) => matchesCondition(doc, c));
    if (key === '$and') return (value as Doc[]).every((c) => matchesCondition(doc, c));

    const field = valueAt(doc, key);

    if (value instanceof RegExp) {
      // Mongo: regex on an array field matches any string element.
      if (Array.isArray(field)) return field.some((v) => typeof v === 'string' && value.test(v));
      return typeof field === 'string' && value.test(field);
    }
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return Object.entries(value as Doc).every(([op, operand]) => {
        switch (op) {
          case '$in':
            return (operand as unknown[]).some(
              (v) => field === v || (Array.isArray(field) && field.includes(v))
            );
          case '$lte':
            return typeof field === 'number' && typeof operand === 'number' && field <= operand;
          case '$gte':
            return typeof field === 'number' && typeof operand === 'number' && field >= operand;
          case '$gt':
            return typeof field === 'number' && typeof operand === 'number' && field > operand;
          case '$exists':
            return (field !== undefined) === Boolean(operand);
          default:
            throw new Error(`Unsupported Mongo operator in test evaluator: ${op}`);
        }
      });
    }
    // Mongo semantics: `field: value` on an array field matches any element.
    if (Array.isArray(field)) return field.includes(value);
    return field === value;
  });
}

/** Multi-key sort with Mongo's null/missing-first ordering and `_id` tiebreaks. */
export function sortDocs(docs: Doc[], spec: Record<string, 1 | -1>): Doc[] {
  const entries = Object.entries(spec);
  return [...docs].sort((a, b) => {
    for (const [field, dir] of entries) {
      const av = valueAt(a, field);
      const bv = valueAt(b, field);
      if (av === bv) continue;
      const aMissing = av === undefined || av === null;
      const bMissing = bv === undefined || bv === null;
      if (aMissing && bMissing) continue;
      if (aMissing) return -dir;
      if (bMissing) return dir;
      const cmp = (av as number | string) < (bv as number | string) ? -1 : 1;
      return cmp * dir;
    }
    return 0;
  });
}

export interface EvaluatedQuery {
  filter?: Doc;
  sort?: Record<string, 1 | -1>;
  skip?: number;
  limit?: number;
}

export function evaluateQuery(docs: Doc[], query: EvaluatedQuery = {}): Doc[] {
  let out = docs.filter((doc) => matchesCondition(doc, query.filter ?? {}));
  if (query.sort) out = sortDocs(out, query.sort);
  const skip = query.skip ?? 0;
  const limit = query.limit ?? out.length;
  return out.slice(skip, skip + limit);
}

/**
 * Fixture docs shaped exactly like seeded Mongo documents: numeric `_id`
 * (insertion order), legacy `sourceId`, explicit `status`, numeric
 * `reviewCount`, plus the `images` array the DTO must never leak.
 */
export function toCatalogDocs(products?: EyewearProduct[]): Doc[] {
  const source = products ?? getInitialCatalogProducts();
  return source.map((product, index) => ({
    ...product,
    _id: index,
    sourceId: product.id,
    status: product.status ?? 'active',
    reviewCount: parseReviewCount(product.reviewCount),
    images: ['https://internal.example/leak.png'],
    createdAt: new Date('2026-01-01T00:00:00Z'),
  }));
}

export function ids(docs: Doc[]): unknown[] {
  return docs.map((doc) => doc.sourceId ?? doc.id);
}
