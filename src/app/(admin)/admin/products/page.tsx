import type { Metadata } from 'next';
import { AdminProductsClient } from '@/components/admin/AdminProductsClient';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';

export const metadata: Metadata = {
  title: 'Admin Products | Lumen Eyewear',
  description: 'Manage Lumen eyewear products, color variants, pricing, and inventory levels.',
};

export default async function AdminProductsPage() {
  await assertAdminPageAccess();
  return <AdminProductsClient />;
}
