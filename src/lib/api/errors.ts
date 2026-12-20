/**
 * Leaf error type with zero imports so non-route server modules (media
 * storage providers) can throw controlled API errors without dragging
 * `next/server` or mongoose into their bundles.
 *
 * `response.ts` re-exports this class — import from either path; they are
 * the same identity, so `instanceof` checks keep working everywhere.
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
