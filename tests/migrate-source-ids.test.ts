import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSourceIdPlan } from '@/lib/db/migrateProductSourceIds';
import { buildSeedProductPayloads } from '@/lib/db/seed';

/**
 * Tests the pure planning step only — the script itself is never executed
 * (dry-run by default; `--apply` needs explicit approval per D1).
 */
describe('Product sourceId migration planner (D1, prepared not executed)', () => {
  it('plans a backfill for all 14 seeded products', () => {
    const seeds = buildSeedProductPayloads().map((entry) => ({
      sourceId: entry.sourceId,
      slug: entry.payload.slug,
      sku: entry.payload.sku,
    }));
    assert.equal(seeds.length, 14);

    const existing = seeds.map((seed, index) => ({
      _id: `id-${index}`,
      slug: seed.slug,
      sku: seed.sku,
      sourceId: null,
    }));

    const plan = computeSourceIdPlan(seeds, existing);
    assert.equal(plan.length, 14);
    assert.ok(
      plan.every((entry) => entry.action === 'set' && entry.productId !== null),
      'every seeded product should be planned for sourceId backfill'
    );
    assert.equal(new Set(plan.map((e) => e.sourceId)).size, 14, 'sourceIds unique');
  });

  it('never overwrites an existing or conflicting sourceId', () => {
    const seeds = [
      { sourceId: 'prod-1', slug: 'alpha', sku: 'SKU-A' },
      { sourceId: 'prod-2', slug: 'beta', sku: 'SKU-B' },
      { sourceId: 'prod-3', slug: 'ghost', sku: 'SKU-G' },
    ];
    const existing = [
      { _id: 'id-a', slug: 'alpha', sku: 'SKU-A', sourceId: 'prod-1' },
      { _id: 'id-b', slug: 'beta', sku: 'SKU-B', sourceId: 'prod-other' },
    ];

    const plan = computeSourceIdPlan(seeds, existing);
    assert.equal(plan[0].action, 'already-set');
    assert.equal(plan[1].action, 'conflict');
    assert.equal(plan[2].action, 'unmatched');
    assert.equal(plan[2].productId, null);
    assert.ok(plan.every((entry) => entry.action !== 'set' || entry.productId));
  });

  it('falls back to sku matching when the slug differs', () => {
    const plan = computeSourceIdPlan(
      [{ sourceId: 'prod-1', slug: 'renamed-slug', sku: 'SKU-1' }],
      [{ _id: 'id-1', slug: 'old-slug', sku: 'SKU-1', sourceId: null }]
    );
    assert.equal(plan[0].action, 'set');
    assert.equal(plan[0].productId, 'id-1');
  });
});
