import { NextResponse } from 'next/server';
import { ServerEnvConfigError } from '@/config/serverEnv';
import { DatabaseConnectionError } from '@/lib/db/mongoose';

/** The single response envelope every API route returns (success or failure). */
export interface ApiEnvelope<T = unknown> {
  ok: boolean;
  status: number;
  message: string;
  data?: T;
}

/**
 * Throw to produce a controlled error response. `message` must stay safe to
 * show clients: never include URIs, credentials, or driver internals.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly headers?: Record<string, string>;

  constructor(message: string, status = 500, headers?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.headers = headers;
  }
}

export function apiOk<T>(data: T, status = 200): NextResponse<ApiEnvelope<T>> {
  return NextResponse.json(
    { ok: true, status, message: 'OK', data },
    status === 200 ? undefined : { status }
  );
}

export function apiFail(
  message: string,
  status: number,
  headers?: Record<string, string>
): NextResponse<ApiEnvelope> {
  return NextResponse.json(
    { ok: false, status, message },
    headers ? { status, headers } : { status }
  );
}

export function errorToResponse(error: unknown): NextResponse<ApiEnvelope> {
  if (error instanceof ApiError) {
    return apiFail(error.message, error.status, error.headers);
  }

  if (error instanceof ServerEnvConfigError || error instanceof DatabaseConnectionError) {
    return apiFail('Service temporarily unavailable.', 503);
  }

  // Never echo internals — error messages can embed connection strings.
  console.error(
    `[api] Unhandled ${error instanceof Error ? error.name : 'unknown'} error.`
  );
  return apiFail('An unexpected error occurred.', 500);
}

/** Wraps a route handler so any thrown error becomes the shared envelope. */
export function apiHandler<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>
): (...args: Args) => Promise<Response> {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      return errorToResponse(error);
    }
  };
}
