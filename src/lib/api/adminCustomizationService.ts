import {
  adminCustomizationCreateSchema,
  adminCustomizationQuerySchema,
  adminCustomizationReorderSchema,
  adminCustomizationStatusSchema,
  adminCustomizationUpdateSchema,
  normalizeCompatibilityArrays,
  normalizeScopeArrays,
  normalizeServerOptionConfig,
  parseAdminCustomizationBody,
  parseCustomizationIdParam,
} from '@/lib/api/adminCustomizationSchema';
import {
  getCustomizationCacheStatus,
  invalidateCustomizationCache,
} from '@/lib/api/customizationResolver';
import {
  defaultAuthDeps,
  parseJsonBody,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import {
  ADMIN_PRODUCT_MUTATION_RULE,
  ADMIN_READ_RULE,
  adminRateLimiter,
  type RateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';
import type { AuditActor, AuditLogStore } from '@/lib/api/auditLog';
import { mongoAuditLogStore, mongoFindAuditActor } from '@/lib/db/auditLogStore';
import type {
  AdminCustomizationListPayload,
  AdminCustomizationOptionRecord,
  AdminCustomizationProductRef,
  AdminCustomizationReorderPayload,
  AdminCustomizationStatusFilter,
} from '@/lib/adminCustomizationShared';
import {
  CUSTOMIZATION_GROUPS,
  findCompatibilityConflicts,
  normalizeOptionCode,
  type CustomizationCompatibilityRules,
  type CustomizationGroup,
  type CustomizationOptionConfig,
  type CustomizationScopeType,
} from '@/types/customization';

export interface AdminCustomizationFilterInput {
  group?: CustomizationGroup;
  status: AdminCustomizationStatusFilter;
  q?: string;
}

export interface AdminCustomizationCreateRecord {
  group: CustomizationGroup;
  code: string;
  name: string;
  description: string;
  badge?: string;
  priceAdd: number;
  isActive: boolean;
  displayOrder: number;
  scopeType: CustomizationScopeType;
  categoryTags: string[];
  productIds: string[];
  config: CustomizationOptionConfig;
  compatibility: CustomizationCompatibilityRules;
}

export interface AdminCustomizationUpdateRecord {
  name?: string;
  description?: string;
  badge?: string | null;
  priceAdd?: number;
  isActive?: boolean;
  displayOrder?: number;
  scopeType?: CustomizationScopeType;
  categoryTags?: string[];
  productIds?: string[];
  config?: CustomizationOptionConfig;
  compatibility?: CustomizationCompatibilityRules;
}

export interface AdminCustomizationStore {
  list(filter: AdminCustomizationFilterInput): Promise<AdminCustomizationOptionRecord[]>;
  listAll(): Promise<AdminCustomizationOptionRecord[]>;
  listProductRefs(): Promise<AdminCustomizationProductRef[]>;
  findById(id: string): Promise<AdminCustomizationOptionRecord | null>;
  existsByGroupAndCode(group: CustomizationGroup, code: string): Promise<boolean>;
  create(input: AdminCustomizationCreateRecord): Promise<AdminCustomizationOptionRecord>;
  update(
    id: string,
    input: AdminCustomizationUpdateRecord
  ): Promise<AdminCustomizationOptionRecord | null>;
  setStatus(id: string, isActive: boolean): Promise<AdminCustomizationOptionRecord | null>;
  reorder(
    group: CustomizationGroup,
    orderedIds: string[]
  ): Promise<AdminCustomizationOptionRecord[]>;
}

export interface AdminCustomizationDeps extends AuthDeps {
  store: AdminCustomizationStore;
  rateLimiter: RateLimiter;
  auditLogStore: AuditLogStore;
  findAuditActor: (userId: string) => Promise<AuditActor | null>;
  invalidateCache: () => number;
  getCacheVersion: () => number;
}

export function createDefaultAdminCustomizationDeps(
  store: AdminCustomizationStore
): AdminCustomizationDeps {
  return {
    ...defaultAuthDeps,
    store,
    rateLimiter: adminRateLimiter,
    auditLogStore: mongoAuditLogStore,
    findAuditActor: mongoFindAuditActor,
    invalidateCache: invalidateCustomizationCache,
    getCacheVersion: () => getCustomizationCacheStatus().version,
  };
}

export function summarizeCustomizationForAudit(
  option: AdminCustomizationOptionRecord
): Record<string, unknown> {
  return {
    id: option.id,
    group: option.group,
    code: option.code,
    name: option.name,
    description: option.description,
    badge: option.badge ?? null,
    priceAdd: option.priceAdd,
    isActive: option.isActive,
    displayOrder: option.displayOrder,
    scopeType: option.scopeType,
    categoryTags: [...option.categoryTags],
    productIds: [...option.productIds],
    config: option.config as unknown as Record<string, unknown>,
    compatibility: option.compatibility as unknown as Record<string, unknown>,
  };
}

async function resolveAuditActor(
  userId: string,
  deps: AdminCustomizationDeps
): Promise<AuditActor> {
  const actor = await deps.findAuditActor(userId);
  if (actor) return actor;
  return {
    id: userId,
    email: 'admin@unknown.local',
    name: 'Admin',
  };
}

async function safeRecordAudit(
  deps: AdminCustomizationDeps,
  entry: Parameters<AuditLogStore['record']>[0]
): Promise<void> {
  try {
    await deps.auditLogStore.record(entry);
  } catch {
    // Audit write failures must not undo an already persisted configuration change.
  }
}

function consumeAdminRateLimit(
  deps: AdminCustomizationDeps,
  userId: string,
  scope: 'read' | 'write'
): void {
  const now = deps.now?.() ?? new Date();
  const rule = scope === 'read' ? ADMIN_READ_RULE : ADMIN_PRODUCT_MUTATION_RULE;
  deps.rateLimiter.consumeAttempt(`admin:customization:${scope}:${userId}`, rule, now);
}

function buildEmptyGroupCounts(): AdminCustomizationListPayload['countsByGroup'] {
  return {
    usage: { total: 0, active: 0, inactive: 0 },
    'lens-type': { total: 0, active: 0, inactive: 0 },
    'lens-index': { total: 0, active: 0, inactive: 0 },
    coating: { total: 0, active: 0, inactive: 0 },
    polarization: { total: 0, active: 0, inactive: 0 },
    addon: { total: 0, active: 0, inactive: 0 },
    engraving: { total: 0, active: 0, inactive: 0 },
    'quick-select': { total: 0, active: 0, inactive: 0 },
  };
}

function filterOptionsInMemory(
  all: AdminCustomizationOptionRecord[],
  filter: AdminCustomizationFilterInput
): AdminCustomizationOptionRecord[] {
  const needle = filter.q?.trim().toLowerCase() || '';
  return all.filter((opt) => {
    if (filter.group && opt.group !== filter.group) return false;
    if (filter.status === 'active' && !opt.isActive) return false;
    if (filter.status === 'inactive' && opt.isActive) return false;
    if (needle) {
      const hay = `${opt.name} ${opt.code} ${opt.description} ${opt.badge ?? ''}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

export function makeAdminListCustomizationHandler(deps: AdminCustomizationDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    consumeAdminRateLimit(deps, ctx.session!.userId, 'read');

    const query = parseQuery(adminCustomizationQuerySchema, request);

    const [allOptions, products] = await Promise.all([
      deps.store.listAll(),
      deps.store.listProductRefs(),
    ]);

    const countsByGroup = buildEmptyGroupCounts();
    let activeTotal = 0;
    for (const opt of allOptions) {
      if (!CUSTOMIZATION_GROUPS.includes(opt.group)) continue;
      countsByGroup[opt.group].total += 1;
      if (opt.isActive) {
        countsByGroup[opt.group].active += 1;
        activeTotal += 1;
      } else {
        countsByGroup[opt.group].inactive += 1;
      }
    }

    const items = filterOptionsInMemory(allOptions, query);
    const payload: AdminCustomizationListPayload = {
      items,
      countsByGroup,
      summary: {
        total: allOptions.length,
        active: activeTotal,
        inactive: allOptions.length - activeTotal,
        cacheVersion: deps.getCacheVersion(),
      },
      products,
    };

    return apiOk(payload);
  }, deps);
}

export function makeAdminGetCustomizationHandler(deps: AdminCustomizationDeps) {
  return withSession<{ params: Promise<{ id: string }> }>(
    async (ctx, _request, routeContext) => {
      await requireAdmin(ctx, deps);
      consumeAdminRateLimit(deps, ctx.session!.userId, 'read');

      const { id } = await routeContext!.params;
      const optionId = parseCustomizationIdParam(id);
      const option = await deps.store.findById(optionId);
      if (!option) {
        throw new ApiError('Customization option not found.', 404);
      }
      return apiOk({ option });
    },
    deps
  );
}

export function makeAdminCreateCustomizationHandler(deps: AdminCustomizationDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    consumeAdminRateLimit(deps, ctx.session!.userId, 'write');

    const rawBody = await parseJsonBody(request);
    const input = parseAdminCustomizationBody(adminCustomizationCreateSchema, rawBody);
    const normalizedCode = normalizeOptionCode(input.code);

    const duplicate = await deps.store.existsByGroupAndCode(input.group, normalizedCode);
    if (duplicate) {
      throw new ApiError(
        `An option with code "${normalizedCode}" already exists in "${input.group}".`,
        409
      );
    }

    const scope = normalizeScopeArrays(
      input.scopeType,
      input.categoryTags,
      input.productIds
    );
    const normalizedConfig = normalizeServerOptionConfig(
      input.group,
      input.priceAdd,
      input.config
    );
    const normalizedCompatibility = normalizeCompatibilityArrays(input.compatibility);

    const created = await deps.store.create({
      group: input.group,
      code: normalizedCode,
      name: input.name,
      description: input.description,
      ...(input.badge ? { badge: input.badge } : {}),
      priceAdd: input.priceAdd,
      isActive: input.isActive,
      displayOrder: input.displayOrder,
      scopeType: input.scopeType,
      categoryTags: scope.categoryTags,
      productIds: scope.productIds,
      config: normalizedConfig,
      compatibility: normalizedCompatibility,
    });

    const cacheVersion = deps.invalidateCache();
    const actor = await resolveAuditActor(ctx.session!.userId, deps);
    await safeRecordAudit(deps, {
      actor,
      action: 'customization.create',
      targetType: 'customization',
      targetId: `${created.group}:${created.code}`,
      before: null,
      after: summarizeCustomizationForAudit(created),
      metadata: { optionId: created.id, cacheVersion },
      at: deps.now?.() ?? new Date(),
    });

    return apiOk({ option: created, cacheVersion }, 201);
  }, deps);
}

export function makeAdminUpdateCustomizationHandler(deps: AdminCustomizationDeps) {
  return withSession<{ params: Promise<{ id: string }> }>(
    async (ctx, request, routeContext) => {
      await requireAdmin(ctx, deps);
      consumeAdminRateLimit(deps, ctx.session!.userId, 'write');

      const { id } = await routeContext!.params;
      const optionId = parseCustomizationIdParam(id);

      const rawBody = await parseJsonBody(request);
      if (
        rawBody &&
        typeof rawBody === 'object' &&
        ('code' in rawBody || 'group' in rawBody)
      ) {
        throw new ApiError(
          'Option group and code are immutable and cannot be changed after creation.',
          400
        );
      }
      const input = parseAdminCustomizationBody(adminCustomizationUpdateSchema, rawBody);

      const existing = await deps.store.findById(optionId);
      if (!existing) {
        throw new ApiError('Customization option not found.', 404);
      }

      const nextPriceAdd = input.priceAdd !== undefined ? input.priceAdd : existing.priceAdd;
      const nextScopeType = input.scopeType ?? existing.scopeType;
      const nextCategoryTags = input.categoryTags ?? existing.categoryTags;
      const nextProductIds = input.productIds ?? existing.productIds;
      const scope = normalizeScopeArrays(nextScopeType, nextCategoryTags, nextProductIds);

      const nextConfig =
        input.config !== undefined
          ? normalizeServerOptionConfig(existing.group, nextPriceAdd, input.config)
          : normalizeServerOptionConfig(existing.group, nextPriceAdd, existing.config);

      const nextCompatibility =
        input.compatibility !== undefined
          ? normalizeCompatibilityArrays(input.compatibility)
          : existing.compatibility;

      const conflict = findCompatibilityConflicts(nextCompatibility);
      if (conflict) {
        throw new ApiError(conflict, 400);
      }

      const updated = await deps.store.update(optionId, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.badge !== undefined ? { badge: input.badge } : {}),
        ...(input.priceAdd !== undefined ? { priceAdd: input.priceAdd } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
        scopeType: nextScopeType,
        categoryTags: scope.categoryTags,
        productIds: scope.productIds,
        config: nextConfig,
        compatibility: nextCompatibility,
      });

      if (!updated) {
        throw new ApiError('Customization option not found.', 404);
      }

      const cacheVersion = deps.invalidateCache();
      const actor = await resolveAuditActor(ctx.session!.userId, deps);
      await safeRecordAudit(deps, {
        actor,
        action: 'customization.update',
        targetType: 'customization',
        targetId: `${updated.group}:${updated.code}`,
        before: summarizeCustomizationForAudit(existing),
        after: summarizeCustomizationForAudit(updated),
        metadata: { optionId: updated.id, cacheVersion },
        at: deps.now?.() ?? new Date(),
      });

      return apiOk({ option: updated, cacheVersion });
    },
    deps
  );
}

export function makeAdminSetCustomizationStatusHandler(deps: AdminCustomizationDeps) {
  return withSession<{ params: Promise<{ id: string }> }>(
    async (ctx, request, routeContext) => {
      await requireAdmin(ctx, deps);
      consumeAdminRateLimit(deps, ctx.session!.userId, 'write');

      const { id } = await routeContext!.params;
      const optionId = parseCustomizationIdParam(id);

      const rawBody = await parseJsonBody(request);
      const input = parseAdminCustomizationBody(adminCustomizationStatusSchema, rawBody);

      const existing = await deps.store.findById(optionId);
      if (!existing) {
        throw new ApiError('Customization option not found.', 404);
      }

      const updated = await deps.store.setStatus(optionId, input.isActive);
      if (!updated) {
        throw new ApiError('Customization option not found.', 404);
      }

      const cacheVersion = deps.invalidateCache();
      const actor = await resolveAuditActor(ctx.session!.userId, deps);
      await safeRecordAudit(deps, {
        actor,
        action: 'customization.status',
        targetType: 'customization',
        targetId: `${updated.group}:${updated.code}`,
        before: { isActive: existing.isActive },
        after: { isActive: updated.isActive },
        metadata: { optionId: updated.id, cacheVersion },
        at: deps.now?.() ?? new Date(),
      });

      return apiOk({ option: updated, cacheVersion });
    },
    deps
  );
}

export function makeAdminReorderCustomizationHandler(deps: AdminCustomizationDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    consumeAdminRateLimit(deps, ctx.session!.userId, 'write');

    const rawBody = await parseJsonBody(request);
    const input = parseAdminCustomizationBody(adminCustomizationReorderSchema, rawBody);

    const groupItems = await deps.store.list({
      group: input.group,
      status: 'all',
    });
    const groupIds = new Set(groupItems.map((i) => i.id));
    for (const id of input.orderedIds) {
      if (!groupIds.has(id)) {
        throw new ApiError(
          'One or more option identifiers do not belong to the selected group.',
          400
        );
      }
    }

    const beforeOrder = groupItems.map((i) => ({
      id: i.id,
      code: i.code,
      displayOrder: i.displayOrder,
    }));

    const reordered = await deps.store.reorder(input.group, input.orderedIds);
    const cacheVersion = deps.invalidateCache();
    const actor = await resolveAuditActor(ctx.session!.userId, deps);
    await safeRecordAudit(deps, {
      actor,
      action: 'customization.reorder',
      targetType: 'customization',
      targetId: `group:${input.group}`,
      before: { order: beforeOrder },
      after: {
        order: reordered.map((i) => ({
          id: i.id,
          code: i.code,
          displayOrder: i.displayOrder,
        })),
      },
      metadata: { group: input.group, cacheVersion },
      at: deps.now?.() ?? new Date(),
    });

    const payload: AdminCustomizationReorderPayload = {
      group: input.group,
      items: reordered,
      cacheVersion,
    };
    return apiOk(payload);
  }, deps);
}
