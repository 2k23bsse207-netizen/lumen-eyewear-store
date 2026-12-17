import { z } from 'zod';
import { ApiError } from '@/lib/api/response';

/** Fixed, client-safe message taken from the first failing issue. */
export function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message || 'Invalid request payload.';
}

export function parseBody<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(firstIssueMessage(result.error), 400);
  }
  return result.data;
}

export function getQueryParams(request: Request): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of new URL(request.url).searchParams) {
    if (!(key in params)) params[key] = value;
  }
  return params;
}

export function parseQuery<S extends z.ZodType>(schema: S, request: Request): z.infer<S> {
  const result = schema.safeParse(getQueryParams(request));
  if (!result.success) {
    throw new ApiError(firstIssueMessage(result.error), 400);
  }
  return result.data;
}
