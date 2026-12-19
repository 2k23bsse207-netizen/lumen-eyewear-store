import {
  createDefaultAdminAnalyticsDeps,
  makeAdminAnalyticsSummaryHandler,
} from '@/lib/api/adminAnalyticsService';
import { mongoAdminAnalyticsStore } from '@/lib/db/adminAnalyticsStore';

export const dynamic = 'force-dynamic';

export const GET = makeAdminAnalyticsSummaryHandler(
  createDefaultAdminAnalyticsDeps(mongoAdminAnalyticsStore)
);
