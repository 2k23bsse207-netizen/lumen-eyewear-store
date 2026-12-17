import type { ApiEnvelope } from '@/lib/api/response';
import type { DemoUser } from '@/types/eyewear';

/**
 * Typed frontend API client: unwraps the shared `{ ok, status, message, data }`
 * envelope, throws `ApiClientError` on failures, and always sends cookies for
 * same-origin requests. Loading / `hasHydrated` state stays with each calling
 * context — this module only owns transport and error semantics.
 */
export class ApiClientError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
  }
}

export interface ApiRequestInit extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

export async function apiFetch<T>(
  path: string,
  init: ApiRequestInit = {}
): Promise<T> {
  const { body, headers, ...rest } = init;

  const response = await fetch(path, {
    credentials: 'same-origin',
    ...rest,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  let envelope: ApiEnvelope<T> | null = null;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    envelope = null;
  }

  if (!envelope || typeof envelope.ok !== 'boolean') {
    throw new ApiClientError(
      'The server returned an unexpected response.',
      response.status
    );
  }
  if (!envelope.ok) {
    throw new ApiClientError(envelope.message || 'Request failed.', response.status);
  }
  return envelope.data as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return apiFetch<T>(path);
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return apiFetch<T>(path, { method: 'POST', body });
}

/** Session hydration payload of `GET /api/auth/session` (D3). */
export interface AuthSessionPayload {
  user: DemoUser | null;
}

export function fetchSession(): Promise<AuthSessionPayload> {
  return apiGet<AuthSessionPayload>('/api/auth/session');
}
