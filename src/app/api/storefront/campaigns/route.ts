import { apiOk, errorToResponse } from '@/lib/api/response';
import { applyCorsHeaders } from '@/lib/api/cors';
import {
  listManagedPlacements,
  listPublicActiveCampaigns,
} from '@/lib/db/adminCampaignStore';
import { CAMPAIGN_PLACEMENTS, type CampaignPlacement } from '@/types/campaign';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const rawPlacement = url.searchParams.get('placement');
    const placement =
      rawPlacement && (CAMPAIGN_PLACEMENTS as readonly string[]).includes(rawPlacement)
        ? (rawPlacement as CampaignPlacement)
        : undefined;
    const [campaigns, managedPlacements] = await Promise.all([
      listPublicActiveCampaigns(placement, new Date()),
      listManagedPlacements(),
    ]);
    return applyCorsHeaders(apiOk({ campaigns, managedPlacements }), request);
  } catch (error) {
    return applyCorsHeaders(errorToResponse(error), request);
  }
}
