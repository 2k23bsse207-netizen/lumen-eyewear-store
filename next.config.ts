import path from 'node:path';
import type { NextConfig } from 'next';
import {
  getGlobalSecurityHeadersForEnv,
  NO_STORE_CACHE_CONTROL,
} from './src/lib/api/securityHeaders';

const NO_STORE_API_SOURCES = [
  '/api/admin/:path*',
  '/api/auth/:path*',
  '/api/account/:path*',
  '/api/addresses/:path*',
  '/api/cart/:path*',
  '/api/checkout/:path*',
  '/api/favorites/:path*',
  '/api/orders/:path*',
  '/api/promo/:path*',
  '/api/realtime/:path*',
  '/api/reviews/:path*',
  '/api/products/:slug/reviews',
] as const;

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(import.meta.dirname),
  serverExternalPackages: ['mongoose'],
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  // Keep dev chunks resident so preview/API hits don't evict active storefront chunks.
  onDemandEntries: {
    maxInactiveAge: 60 * 60 * 1000,
    pagesBufferLength: 20,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: getGlobalSecurityHeadersForEnv(process.env),
      },
      ...NO_STORE_API_SOURCES.map((source) => ({
        source,
        headers: [{ key: 'Cache-Control', value: NO_STORE_CACHE_CONTROL }],
      })),
    ];
  },
};

export default nextConfig;
