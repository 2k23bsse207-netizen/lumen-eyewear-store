import { ApiError, apiOk, errorToResponse } from '@/lib/api/response';
import { applyCorsHeaders } from '@/lib/api/cors';
import { getPublicCampaignBySlug } from '@/lib/db/adminCampaignStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const decodedSlug = decodeURIComponent(slug);
    const campaign = await getPublicCampaignBySlug(decodedSlug, new Date());
    if (!campaign) {
      throw new ApiError('Campaign not found.', 404);
    }
    const response = apiOk({ campaign });
    response.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    return applyCorsHeaders(response, request);
  } catch (error) {
    return applyCorsHeaders(errorToResponse(error), request);
  }
}
