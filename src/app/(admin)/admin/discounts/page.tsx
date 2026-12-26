import type { Metadata } from 'next';
import { AdminPromotionsClient } from '@/components/admin/AdminPromotionsClient';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';

export const metadata: Metadata = {
  title: 'Admin Discounts | Lumen Eyewear',
  description:
    'Create and manage automatic discounts applied when customers meet eligibility conditions.',
};

export default async function AdminDiscountsPage() {
  await assertAdminPageAccess();
  return <AdminPromotionsClient mode="discounts" />;
}
