import {
  defaultAdminNotificationDeps,
  makeAdminMarkAllNotificationsReadHandler,
} from '@/lib/api/adminNotificationRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = makeAdminMarkAllNotificationsReadHandler(defaultAdminNotificationDeps);
