import {
  createDefaultAdminPromotionDeps,
  makeAdminCreatePromotionHandler,
  makeAdminListPromotionsHandler,
} from '@/lib/api/adminPromotionService';
import { mongoAdminPromotionStore } from '@/lib/db/adminPromotionStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminPromotionDeps(mongoAdminPromotionStore);

export const GET = makeAdminListPromotionsHandler(deps);
export const POST = makeAdminCreatePromotionHandler(deps);
