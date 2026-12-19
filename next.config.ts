import path from 'node:path';
import type { NextConfig } from 'next';
import {
  getGlobalSecurityHeaders,
  NO_STORE_CACHE_CONTROL,
} from './src/lib/api/securityHeaders';

const NO_STORE_API_SOURCES = [
  '/api/auth/:path*',
  '/api/account/:path*',
  '/api/addresses/:path*',
  '/api/cart/:path*',
  '/api/checkout/:path*',
  '/api/favorites/:path*',
  '/api/orders/:path*',
  '/api/promo/:path*',
  '/api/reviews/:path*',
  '/api/products/:slug/reviews',
] as const;

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(import.meta.dirname),
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: getGlobalSecurityHeaders(),
      },
      ...NO_STORE_API_SOURCES.map((source) => ({
        source,
        headers: [{ key: 'Cache-Control', value: NO_STORE_CACHE_CONTROL }],
      })),
    ];
  },
};

export default nextConfig;
