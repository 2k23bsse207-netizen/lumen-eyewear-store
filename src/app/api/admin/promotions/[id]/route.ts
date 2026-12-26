import {
  createDefaultAdminPromotionDeps,
  makeAdminGetPromotionHandler,
  makeAdminUpdatePromotionHandler,
} from '@/lib/api/adminPromotionService';
import { mongoAdminPromotionStore } from '@/lib/db/adminPromotionStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminPromotionDeps(mongoAdminPromotionStore);

export const GET = makeAdminGetPromotionHandler(deps);
export const PATCH = makeAdminUpdatePromotionHandler(deps);
