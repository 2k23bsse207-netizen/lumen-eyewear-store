import {
  createDefaultAdminPromotionDeps,
  makeAdminPreviewPromotionHandler,
} from '@/lib/api/adminPromotionService';
import { mongoAdminPromotionStore } from '@/lib/db/adminPromotionStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminPromotionDeps(mongoAdminPromotionStore);

export const POST = makeAdminPreviewPromotionHandler(deps);
