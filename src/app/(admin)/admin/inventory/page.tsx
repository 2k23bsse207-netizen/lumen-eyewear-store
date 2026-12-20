import type { Metadata } from 'next';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';
import { AdminInventoryClient } from '@/components/admin/AdminInventoryClient';

export const metadata: Metadata = {
  title: 'Inventory | Lumen Eyewear Admin',
  description: 'Manage pooled product stock levels, thresholds, and movement history.',
};

export default async function AdminInventoryPage() {
  await assertAdminPageAccess();
  return <AdminInventoryClient />;
}
