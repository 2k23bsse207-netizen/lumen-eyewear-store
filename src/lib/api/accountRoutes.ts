import {
  attachGuestScopeCookie,
  parseJsonBody,
  requireActiveUser,
  withSession,
  type AccountDeps,
} from '@/lib/api/guards';
import {
  addressInputSchema,
  passwordChangeSchema,
  profileUpdateSchema,
  settingsUpdateSchema,
} from '@/lib/api/authSchema';
import { hashPassword, verifyPassword } from '@/lib/api/password';
import { PASSWORD_CHANGE_RULE } from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import {
  createSession,
  SESSION_COOKIE_NAME,
  sessionCookieAttributes,
  SESSION_TTL_MS,
} from '@/lib/api/session';
import { parseBody } from '@/lib/api/validation';

export interface IdRouteContext {
  params: Promise<{ id: string }>;
}

async function readAddressId(routeContext?: IdRouteContext): Promise<string> {
  const id = routeContext ? (await routeContext.params)?.id : '';
  if (!id || typeof id !== 'string') {
    throw new ApiError('Address not found.', 404);
  }
  return id;
}

export function makeGetSummaryHandler(deps: AccountDeps) {
  return withSession(async (ctx) => {
    const account = await requireActiveUser(ctx, deps);
    const response = apiOk({
      user: account.user,
      addresses: account.addresses,
      settings: account.settings,
      ...(account.passwordUpdatedAt
        ? { passwordUpdatedAt: account.passwordUpdatedAt }
        : {}),
    });
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeGetProfileHandler(deps: AccountDeps) {
  return withSession(async (ctx) => {
    const account = await requireActiveUser(ctx, deps);
    return apiOk({ user: account.user });
  }, deps);
}

export function makePatchProfileHandler(deps: AccountDeps) {
  return withSession(async (ctx, request) => {
    const account = await requireActiveUser(ctx, deps);
    const rawBody = await parseJsonBody(request);
    const input = parseBody(profileUpdateSchema, rawBody);

    const updated = await deps.userStore.updateProfile(account.user.id, input);
    if (!updated) {
      throw new ApiError('Authentication required.', 401);
    }
    return apiOk({ user: updated });
  }, deps);
}

export function makeGetAddressesHandler(deps: AccountDeps) {
  return withSession(async (ctx) => {
    const account = await requireActiveUser(ctx, deps);
    return apiOk({ addresses: account.addresses });
  }, deps);
}

export function makePostAddressHandler(deps: AccountDeps) {
  return withSession(async (ctx, request) => {
    const account = await requireActiveUser(ctx, deps);
    const rawBody = await parseJsonBody(request);
    const input = parseBody(addressInputSchema, rawBody);

    const addresses = await deps.userStore.addAddress(account.user.id, input);
    if (!addresses) {
      throw new ApiError('Authentication required.', 401);
    }
    return apiOk({ addresses });
  }, deps);
}

export function makePutAddressHandler(
  deps: AccountDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, request, routeContext) => {
    const account = await requireActiveUser(ctx, deps);
    const addressId = await readAddressId(routeContext);
    const rawBody = await parseJsonBody(request);
    const input = parseBody(addressInputSchema, rawBody);

    const addresses = await deps.userStore.updateAddress(
      account.user.id,
      addressId,
      input
    );
    if (!addresses) {
      throw new ApiError('Address not found.', 404);
    }
    return apiOk({ addresses });
  }, deps);
}

export function makeDeleteAddressHandler(
  deps: AccountDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, _request, routeContext) => {
    const account = await requireActiveUser(ctx, deps);
    const addressId = await readAddressId(routeContext);

    const addresses = await deps.userStore.deleteAddress(account.user.id, addressId);
    if (!addresses) {
      throw new ApiError('Address not found.', 404);
    }
    return apiOk({ addresses });
  }, deps);
}

export function makeSetDefaultAddressHandler(
  deps: AccountDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, _request, routeContext) => {
    const account = await requireActiveUser(ctx, deps);
    const addressId = await readAddressId(routeContext);

    const addresses = await deps.userStore.setDefaultAddress(account.user.id, addressId);
    if (!addresses) {
      throw new ApiError('Address not found.', 404);
    }
    return apiOk({ addresses });
  }, deps);
}

export function makeGetSettingsHandler(deps: AccountDeps) {
  return withSession(async (ctx) => {
    const account = await requireActiveUser(ctx, deps);
    return apiOk({
      settings: account.settings,
      ...(account.passwordUpdatedAt
        ? { passwordUpdatedAt: account.passwordUpdatedAt }
        : {}),
    });
  }, deps);
}

export function makePatchSettingsHandler(deps: AccountDeps) {
  return withSession(async (ctx, request) => {
    const account = await requireActiveUser(ctx, deps);
    const rawBody = await parseJsonBody(request);
    const input = parseBody(settingsUpdateSchema, rawBody);

    const result = await deps.userStore.updateSettings(account.user.id, input);
    if (!result) {
      throw new ApiError('Authentication required.', 401);
    }
    return apiOk(result);
  }, deps);
}

export function makeChangePasswordHandler(deps: AccountDeps) {
  return withSession(async (ctx, request) => {
    const now = deps.now?.() ?? new Date();
    const account = await requireActiveUser(ctx, deps);
    const pwKey = `pw:user:${account.user.id}`;
    deps.rateLimiter.assertAllowed(pwKey, PASSWORD_CHANGE_RULE, now);

    const rawBody = await parseJsonBody(request);
    const input = parseBody(passwordChangeSchema, rawBody);

    const authRecord = await deps.userStore.findByIdForAuth(account.user.id);
    if (!authRecord || authRecord.status !== 'active') {
      throw new ApiError('Authentication required.', 401);
    }

    const validCurrent = await verifyPassword(
      input.currentPassword,
      authRecord.passwordHash
    );
    if (!validCurrent) {
      deps.rateLimiter.recordFailure(pwKey, PASSWORD_CHANGE_RULE, now);
      throw new ApiError('Current password is incorrect.', 400);
    }

    deps.rateLimiter.reset(pwKey);
    const nextHash = await hashPassword(input.newPassword);
    const updated = await deps.userStore.updatePassword(
      account.user.id,
      nextHash,
      now
    );
    if (!updated) {
      throw new ApiError('Authentication required.', 401);
    }

    // Password change invalidates every existing session (other devices too);
    // this device immediately gets a fresh one below.
    await deps.sessionStore.revokeAllForUser(account.user.id, now);
    const nextSession = await createSession(deps.sessionStore, {
      userId: account.user.id,
      now,
    });

    const response = apiOk({
      updated: true,
      passwordUpdatedAt: updated.passwordUpdatedAt,
    });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      nextSession.sessionId,
      sessionCookieAttributes(SESSION_TTL_MS)
    );
    return response;
  }, deps);
}
