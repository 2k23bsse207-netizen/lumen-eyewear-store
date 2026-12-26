import { apiOk, errorToResponse } from '@/lib/api/response';
import { applyCorsHeaders } from '@/lib/api/cors';
import { listPublicActivePromotions } from '@/lib/db/adminPromotionStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const promotions = await listPublicActivePromotions(new Date());
    return applyCorsHeaders(apiOk({ promotions }), request);
  } catch (error) {
    return applyCorsHeaders(errorToResponse(error), request);
  }
}
