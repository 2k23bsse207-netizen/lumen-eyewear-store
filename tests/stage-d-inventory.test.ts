import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  deriveInventoryStockState,
  type AdminInventoryItem,
  type StockMovementDto,
} from '@/lib/adminInventoryShared';
import {
  adminInventoryAdjustSchema,
  adminInventoryThresholdSchema,
  makeAdminAdjustInventoryHandler,
  makeAdminListInventoryHandler,
  makeAdminListStockMovementsHandler,
  makeAdminUpdateThresholdHandler,
  type AdminInventoryDeps,
  type AdminInventoryStore,
} from '@/lib/api/adminInventoryService';
import { RateLimiter } from '@/lib/api/rateLimit';
import { hashPassword } from '@/lib/api/password';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import type { AuditLogStore, AuditLogWriteInput } from '@/lib/api/auditLog';
import { createMemoryAuthDeps } from './auth-routes.test';

const TEST_ORIGIN = 'http://localhost:3000';

async function makeInventoryTestContext() {
  const env = createMemoryAuthDeps();
  const auditEntries: AuditLogWriteInput[] = [];
  const inventoryItems: AdminInventoryItem[] = [
    {
      id: 'prod-1',
      name: 'Aero Titanium',
      slug: 'aero-titanium',
      sku: 'LMN-AERO-01',
      brandLine: 'Optical',
      shape: 'round',
      status: 'active',
      stock: 12,
      lowStockThreshold: 10,
      stockState: 'in-stock',
      swatchCount: 2,
      stockTracking: 'pooled',
    },
  ];
  const movements: StockMovementDto[] = [];

  const adminUser = await env.deps.userStore.createUser({
    firstName: 'Admin',
    lastName: 'User',
    email: 'admin@lumeneyewear.com',
    phone: '',
    passwordHash: await hashPassword('AdminPass!234'),
  });
  env.usersById.get(adminUser.user.id)!.role = 'admin';

  const customerUser = await env.deps.userStore.createUser({
    firstName: 'Regular',
    lastName: 'Shopper',
    email: 'shopper@example.com',
    phone: '',
    passwordHash: await hashPassword('CustomerPass!234'),
  });

  const adminSession = await createSession(env.deps.sessionStore, {
    userId: adminUser.user.id,
  });
  const customerSession = await createSession(env.deps.sessionStore, {
    userId: customerUser.user.id,
  });

  const auditLogStore: AuditLogStore = {
    async record(entry) {
      auditEntries.push(entry);
    },
    async list() {
      return { items: [], total: 0 };
    },
  };

  const inventoryStore: AdminInventoryStore = {
    async listInventory() {
      return {
        items: inventoryItems,
        total: inventoryItems.length,
        summary: {
          totalProducts: 1,
          totalUnits: inventoryItems[0]!.stock,
          inStock: inventoryItems[0]!.stockState === 'in-stock' ? 1 : 0,
          lowStock: inventoryItems[0]!.stockState === 'low-stock' ? 1 : 0,
          outOfStock: inventoryItems[0]!.stockState === 'out-of-stock' ? 1 : 0,
        },
      };
    },
    async adjustStock(id, input, actor) {
      const target = inventoryItems.find((i) => i.id === id);
      if (!target) return null;
      const previousStock = target.stock;
      const nextStock =
        input.mode === 'add'
          ? previousStock + input.quantity
          : input.mode === 'remove'
          ? previousStock - input.quantity
          : input.quantity;
      if (nextStock < 0) {
        throw new Error('Stock adjustment would make inventory negative.');
      }
      target.stock = nextStock;
      target.stockState = deriveInventoryStockState(nextStock, target.lowStockThreshold);
      const movement: StockMovementDto = {
        id: `mv-${movements.length + 1}`,
        productId: target.id,
        productName: target.name,
        sku: target.sku,
        type: input.mode,
        delta: nextStock - previousStock,
        previousStock,
        newStock: nextStock,
        reason: input.reason,
        ...(input.note ? { note: input.note } : {}),
        actorName: actor.name,
        actorEmail: actor.email,
        createdAt: new Date().toISOString(),
      };
      movements.push(movement);
      return { item: { ...target }, movement };
    },
    async updateThreshold(id, threshold) {
      const target = inventoryItems.find((i) => i.id === id);
      if (!target) return null;
      const previousThreshold = target.lowStockThreshold;
      target.lowStockThreshold = threshold;
      target.stockState = deriveInventoryStockState(target.stock, threshold);
      return { item: { ...target }, previousThreshold };
    },
    async listMovements({ productId }) {
      const filtered = productId
        ? movements.filter((m) => m.productId === productId)
        : movements;
      return { items: filtered, total: filtered.length };
    },
  };

  const deps: AdminInventoryDeps = {
    sessionStore: env.deps.sessionStore,
    findUser: async (userId) => {
      const u = env.usersById.get(userId);
      return u ? { role: u.role, status: u.status } : null;
    },
    inventoryStore,
    rateLimiter: new RateLimiter(),
    auditLogStore,
    findActor: async () => ({
      id: adminUser.user.id,
      email: adminUser.user.email,
      name: 'Admin User',
    }),
  };

  const adminCookie = `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`;
  const customerCookie = `${SESSION_COOKIE_NAME}=${customerSession.sessionId}`;

  return { deps, auditEntries, inventoryItems, movements, adminCookie, customerCookie };
}

describe('Stage D — Inventory Management', () => {
  describe('deriveInventoryStockState', () => {
    it('classifies out-of-stock, low-stock, and in-stock accurately', () => {
      assert.equal(deriveInventoryStockState(0, 10), 'out-of-stock');
      assert.equal(deriveInventoryStockState(-2, 10), 'out-of-stock');
      assert.equal(deriveInventoryStockState(1, 10), 'low-stock');
      assert.equal(deriveInventoryStockState(10, 10), 'low-stock');
      assert.equal(deriveInventoryStockState(11, 10), 'in-stock');
      assert.equal(deriveInventoryStockState(DEFAULT_LOW_STOCK_THRESHOLD), 'low-stock');
      assert.equal(deriveInventoryStockState(DEFAULT_LOW_STOCK_THRESHOLD + 1), 'in-stock');
    });
  });

  describe('Zod schemas', () => {
    it('requires a reason and enforces mode-specific quantity bounds', () => {
      assert.equal(
        adminInventoryAdjustSchema.safeParse({ mode: 'add', quantity: 5, reason: '' }).success,
        false
      );
      assert.equal(
        adminInventoryAdjustSchema.safeParse({ mode: 'add', quantity: 0, reason: 'Restock' }).success,
        false
      );
      assert.equal(
        adminInventoryAdjustSchema.safeParse({ mode: 'remove', quantity: 0, reason: 'Damaged' }).success,
        false
      );
      assert.equal(
        adminInventoryAdjustSchema.safeParse({ mode: 'set', quantity: 0, reason: 'Cycle count' }).success,
        true
      );
      assert.equal(
        adminInventoryAdjustSchema.safeParse({
          mode: 'add',
          quantity: 1.5,
          reason: 'Invalid float',
        }).success,
        false
      );
      assert.equal(
        adminInventoryAdjustSchema.safeParse({
          mode: 'add',
          quantity: 5,
          reason: 'Restock',
          extra: true,
        }).success,
        false
      );
    });

    it('validates low-stock thresholds', () => {
      assert.equal(adminInventoryThresholdSchema.safeParse({ lowStockThreshold: 0 }).success, true);
      assert.equal(adminInventoryThresholdSchema.safeParse({ lowStockThreshold: 25 }).success, true);
      assert.equal(adminInventoryThresholdSchema.safeParse({ lowStockThreshold: -1 }).success, false);
      assert.equal(adminInventoryThresholdSchema.safeParse({ lowStockThreshold: 10001 }).success, false);
      assert.equal(adminInventoryThresholdSchema.safeParse({ lowStockThreshold: 2.5 }).success, false);
    });
  });

  describe('Protected handlers', () => {
    it('rejects unauthenticated and non-admin requests with 401/403', async () => {
      const { deps, customerCookie } = await makeInventoryTestContext();
      const listHandler = makeAdminListInventoryHandler(deps);

      const res401 = await listHandler(
        new Request(`${TEST_ORIGIN}/api/admin/inventory`)
      );
      assert.equal(res401.status, 401);

      const res403 = await listHandler(
        new Request(`${TEST_ORIGIN}/api/admin/inventory`, {
          headers: { cookie: customerCookie },
        })
      );
      assert.equal(res403.status, 403);
    });

    it('adjusts stock (add/remove/set), logs movements, and records audit entries', async () => {
      const { deps, auditEntries, movements, adminCookie } = await makeInventoryTestContext();
      const adjustHandler = makeAdminAdjustInventoryHandler(deps);
      const movementsHandler = makeAdminListStockMovementsHandler(deps);

      const addRes = await adjustHandler(
        new Request(`${TEST_ORIGIN}/api/admin/inventory/prod-1/adjust`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: TEST_ORIGIN,
            cookie: adminCookie,
          },
          body: JSON.stringify({
            mode: 'add',
            quantity: 8,
            reason: 'Supplier restock',
            note: 'PO-104',
          }),
        }),
        { params: Promise.resolve({ id: 'prod-1' }) }
      );
      assert.equal(addRes.status, 200);
      const addJson = (await addRes.json()) as {
        data: { item: AdminInventoryItem; movement: StockMovementDto };
      };
      assert.equal(addJson.data.item.stock, 20);
      assert.equal(addJson.data.movement.delta, 8);
      assert.equal(auditEntries.length, 1);
      assert.equal(auditEntries[0]?.action, 'inventory.adjust');

      const setRes = await adjustHandler(
        new Request(`${TEST_ORIGIN}/api/admin/inventory/prod-1/adjust`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: TEST_ORIGIN,
            cookie: adminCookie,
          },
          body: JSON.stringify({
            mode: 'set',
            quantity: 5,
            reason: 'Cycle count adjustment',
          }),
        }),
        { params: Promise.resolve({ id: 'prod-1' }) }
      );
      assert.equal(setRes.status, 200);
      const setJson = (await setRes.json()) as {
        data: { item: AdminInventoryItem; movement: StockMovementDto };
      };
      assert.equal(setJson.data.item.stock, 5);
      assert.equal(setJson.data.item.stockState, 'low-stock');
      assert.equal(movements.length, 2);

      const mvRes = await movementsHandler(
        new Request(`${TEST_ORIGIN}/api/admin/inventory/movements?productId=prod-1`, {
          headers: { cookie: adminCookie },
        })
      );
      assert.equal(mvRes.status, 200);
      const mvJson = (await mvRes.json()) as {
        data: { items: StockMovementDto[]; total: number };
      };
      assert.equal(mvJson.data.total, 2);
    });

    it('updates low-stock threshold, rejects missing products, and logs audit entry', async () => {
      const { deps, auditEntries, adminCookie } = await makeInventoryTestContext();
      const thresholdHandler = makeAdminUpdateThresholdHandler(deps);

      const res = await thresholdHandler(
        new Request(`${TEST_ORIGIN}/api/admin/inventory/prod-1/threshold`, {
          method: 'PATCH',
          headers: {
            'content-type': 'application/json',
            origin: TEST_ORIGIN,
            cookie: adminCookie,
          },
          body: JSON.stringify({ lowStockThreshold: 20 }),
        }),
        { params: Promise.resolve({ id: 'prod-1' }) }
      );
      assert.equal(res.status, 200);
      const json = (await res.json()) as { data: { item: AdminInventoryItem } };
      assert.equal(json.data.item.lowStockThreshold, 20);
      assert.equal(json.data.item.stockState, 'low-stock');
      assert.equal(auditEntries[0]?.action, 'inventory.threshold');

      const missingRes = await thresholdHandler(
        new Request(`${TEST_ORIGIN}/api/admin/inventory/missing/threshold`, {
          method: 'PATCH',
          headers: {
            'content-type': 'application/json',
            origin: TEST_ORIGIN,
            cookie: adminCookie,
          },
          body: JSON.stringify({ lowStockThreshold: 5 }),
        }),
        { params: Promise.resolve({ id: 'missing' }) }
      );
      assert.equal(missingRes.status, 404);
    });

    it('rejects cross-origin mutation requests with 403', async () => {
      const { deps, adminCookie } = await makeInventoryTestContext();
      const adjustHandler = makeAdminAdjustInventoryHandler(deps);

      const res = await adjustHandler(
        new Request(`${TEST_ORIGIN}/api/admin/inventory/prod-1/adjust`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: 'https://evil.example',
            cookie: adminCookie,
          },
          body: JSON.stringify({ mode: 'add', quantity: 1, reason: 'Bad origin' }),
        }),
        { params: Promise.resolve({ id: 'prod-1' }) }
      );
      assert.equal(res.status, 403);
    });
  });
});
