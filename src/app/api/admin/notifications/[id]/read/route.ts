import {
  defaultAdminNotificationDeps,
  makeAdminMarkNotificationReadHandler,
} from '@/lib/api/adminNotificationRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = makeAdminMarkNotificationReadHandler(defaultAdminNotificationDeps);
