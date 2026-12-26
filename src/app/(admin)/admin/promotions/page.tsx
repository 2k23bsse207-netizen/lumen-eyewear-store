import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';

export const metadata: Metadata = {
  title: 'Admin Promotions | Lumen Eyewear',
  description:
    'Create and manage coupon codes, optional automatic offers, private discounts, and product or variant targeting.',
};

export default async function AdminPromotionsPage() {
  await assertAdminPageAccess();
  redirect('/admin/coupons');
}
