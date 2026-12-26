import {
  createDefaultAdminCampaignDeps,
  makeAdminCreateCampaignHandler,
  makeAdminListCampaignsHandler,
} from '@/lib/api/adminCampaignService';
import { mongoAdminCampaignStore } from '@/lib/db/adminCampaignStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminCampaignDeps(mongoAdminCampaignStore);

export const GET = makeAdminListCampaignsHandler(deps);
export const POST = makeAdminCreateCampaignHandler(deps);
