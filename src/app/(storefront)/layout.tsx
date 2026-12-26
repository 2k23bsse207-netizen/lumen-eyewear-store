import { ReactNode } from 'react';
import { StorefrontShell } from '@/components/layout/StorefrontShell';
import { hasServerAdminAccess } from '@/lib/adminPageAuth';
import { listPublicActivePromotions } from '@/lib/db/adminPromotionStore';
import type { StorefrontPromotionDto } from '@/types/promotion';

export const dynamic = 'force-dynamic';

async function loadAnnouncementPromotion(): Promise<StorefrontPromotionDto | null> {
  try {
    const promos = await listPublicActivePromotions();
    return promos.find((p) => p.showInAnnouncementBar) ?? null;
  } catch (error) {
    console.error('[storefront-layout] failed to load announcement promotion:', error);
    return null;
  }
}

export default async function StorefrontLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [isServerAdmin, announcementPromotion] = await Promise.all([
    hasServerAdminAccess(),
    loadAnnouncementPromotion(),
  ]);
  return (
    <StorefrontShell
      isServerAdmin={isServerAdmin}
      announcementPromotion={announcementPromotion}
    >
      {children}
    </StorefrontShell>
  );
}

