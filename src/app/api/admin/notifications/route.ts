import {
  defaultAdminNotificationDeps,
  makeAdminListNotificationsHandler,
} from '@/lib/api/adminNotificationRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = makeAdminListNotificationsHandler(defaultAdminNotificationDeps);
