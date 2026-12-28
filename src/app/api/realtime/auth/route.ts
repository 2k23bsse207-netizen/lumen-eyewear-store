import {
  defaultRealtimeAuthDeps,
  makeRealtimeAuthHandler,
} from '@/lib/api/realtimeRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = makeRealtimeAuthHandler(defaultRealtimeAuthDeps);
