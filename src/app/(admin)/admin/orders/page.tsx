import type { Metadata } from 'next';
import { AdminOrdersClient } from '@/components/admin/AdminOrdersClient';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';

export const metadata: Metadata = {
  title: 'Admin Orders | Lumen Eyewear',
  description: 'Inspect persisted Lumen customer eyewear orders and update fulfillment statuses.',
};

export default async function AdminOrdersPage() {
  await assertAdminPageAccess();
  return <AdminOrdersClient />;
}
