import type { Metadata } from 'next';
import { AdminPromotionsClient } from '@/components/admin/AdminPromotionsClient';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';

export const metadata: Metadata = {
  title: 'Admin Coupons | Lumen Eyewear',
  description:
    'Create and manage customer-entered coupon codes, private codes, expiry dates, and targeting.',
};

export default async function AdminCouponsPage() {
  await assertAdminPageAccess();
  return <AdminPromotionsClient mode="coupons" />;
}
