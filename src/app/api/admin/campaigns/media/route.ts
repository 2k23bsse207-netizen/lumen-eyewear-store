import {
  createDefaultAdminCampaignDeps,
  makeAdminUploadCampaignMediaHandler,
} from '@/lib/api/adminCampaignService';
import { mongoAdminCampaignStore } from '@/lib/db/adminCampaignStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminCampaignDeps(mongoAdminCampaignStore);

export const POST = makeAdminUploadCampaignMediaHandler(deps);
