import {
  createDefaultAdminCampaignDeps,
  makeAdminGetCampaignHandler,
  makeAdminUpdateCampaignHandler,
} from '@/lib/api/adminCampaignService';
import { mongoAdminCampaignStore } from '@/lib/db/adminCampaignStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminCampaignDeps(mongoAdminCampaignStore);

export const GET = makeAdminGetCampaignHandler(deps);
export const PATCH = makeAdminUpdateCampaignHandler(deps);
