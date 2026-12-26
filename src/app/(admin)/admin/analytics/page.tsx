import type { Metadata } from 'next';
import { AdminAnalyticsClient } from '@/components/admin/AdminAnalyticsClient';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';

export const metadata: Metadata = {
  title: 'Analytics | Lumen Eyewear Admin',
  description: 'Revenue, order trends, fulfillment breakdown, and best-selling frames for Lumen Eyewear.',
};

export default async function AdminAnalyticsPage() {
  await assertAdminPageAccess();
  return <AdminAnalyticsClient />;
}
