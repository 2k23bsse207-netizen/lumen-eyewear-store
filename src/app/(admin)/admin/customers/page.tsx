import type { Metadata } from 'next';
import { AdminCustomersClient } from '@/components/admin/AdminCustomersClient';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';

export const metadata: Metadata = {
  title: 'Admin Customers | Lumen Eyewear',
  description: 'View registered Lumen customer accounts and aggregated order activity.',
};

export default async function AdminCustomersPage() {
  await assertAdminPageAccess();
  return <AdminCustomersClient />;
}
