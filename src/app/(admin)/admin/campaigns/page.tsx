import type { Metadata } from 'next';
import { AdminCampaignsClient } from '@/components/admin/AdminCampaignsClient';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';

export const metadata: Metadata = {
  title: 'Admin Campaigns | Lumen Eyewear',
  description:
    'Manage homepage hero, seasonal promo, lens defense, and dual feature campaigns with responsive imagery and focal points.',
};

export default async function AdminCampaignsPage() {
  await assertAdminPageAccess();
  return <AdminCampaignsClient />;
}
