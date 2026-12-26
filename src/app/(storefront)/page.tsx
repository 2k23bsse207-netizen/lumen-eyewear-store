import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { HomePageClient } from '@/components/home/HomePageClient';
import { CATALOG_PAGE_LIMIT, catalogKeys } from '@/lib/catalogKeys';
import { paginated, type Paginated } from '@/lib/api/pagination';
import {
  listManagedPlacements,
  listPublicActiveCampaigns,
} from '@/lib/db/adminCampaignStore';
import { listPublicActivePromotions } from '@/lib/db/adminPromotionStore';
import { mongoCatalog } from '@/lib/db/catalog';
import { makeQueryClient } from '@/lib/queryClient';
import type { CampaignDto, CampaignPlacement } from '@/types/campaign';
import type { EyewearProduct } from '@/types/eyewear';
import type { StorefrontPromotionDto } from '@/types/promotion';

export const dynamic = 'force-dynamic';

async function loadInitialCatalog(): Promise<Paginated<EyewearProduct> | null> {
  try {
    const { items, total } = await mongoCatalog.listProducts({
      sort: 'relevance',
      page: 1,
      limit: CATALOG_PAGE_LIMIT,
      skip: 0,
    });
    return paginated(items, total, { page: 1, limit: CATALOG_PAGE_LIMIT });
  } catch (error) {
    console.error('[home] failed to preload catalog on server:', error);
    return null;
  }
}

async function loadInitialCampaigns(): Promise<{
  campaigns: CampaignDto[];
  managedPlacements: CampaignPlacement[];
}> {
  try {
    const [campaigns, managedPlacements] = await Promise.all([
      listPublicActiveCampaigns(),
      listManagedPlacements(),
    ]);
    return { campaigns, managedPlacements };
  } catch (error) {
    console.error('[home] failed to preload campaigns on server:', error);
    return { campaigns: [], managedPlacements: [] };
  }
}

async function loadInitialPromotions(): Promise<StorefrontPromotionDto[]> {
  try {
    return await listPublicActivePromotions();
  } catch (error) {
    console.error('[home] failed to preload promotions on server:', error);
    return [];
  }
}

export default async function StorefrontHomePage() {
  const [initialCatalog, campaignState, initialPromotions] = await Promise.all([
    loadInitialCatalog(),
    loadInitialCampaigns(),
    loadInitialPromotions(),
  ]);
  const queryClient = makeQueryClient();

  if (initialCatalog) {
    queryClient.setQueryData(
      catalogKeys.list(CATALOG_PAGE_LIMIT),
      initialCatalog
    );
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <HomePageClient
        initialCatalog={initialCatalog}
        initialCampaigns={campaignState.campaigns}
        managedPlacements={campaignState.managedPlacements}
        initialPromotions={initialPromotions}
      />
    </HydrationBoundary>
  );
}

