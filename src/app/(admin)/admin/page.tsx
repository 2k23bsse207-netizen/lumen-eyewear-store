import type { Metadata } from 'next';
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';

export const metadata: Metadata = {
  title: 'Admin Dashboard | Lumen Eyewear',
  description: 'Lumen Eyewear Admin Dashboard overview with live revenue, orders, and inventory analytics.',
};

export default async function AdminDashboardPage() {
  await assertAdminPageAccess();
  return <AdminDashboardClient />;
}
