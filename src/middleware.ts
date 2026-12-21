import { NextResponse, type NextRequest } from 'next/server';
import { applyCorsHeaders, createPreflightResponse } from '@/lib/api/cors';

/**
 * API-only CORS middleware:
 * - Handles OPTIONS preflight requests for `/api/*` using the explicit origin,
 *   method, and header allowlist.
 * - Attaches credentialed CORS headers for explicitly allowed origins without
 *   ever using wildcard `*`.
 * - Leaves page/static routes untouched.
 */
export function middleware(request: NextRequest): Response {
  if (request.method.toUpperCase() === 'OPTIONS') {
    return createPreflightResponse(request);
  }
  const response = NextResponse.next();
  return applyCorsHeaders(response, request);
}

export const config = {
  matcher: ['/api/:path*'],
};
