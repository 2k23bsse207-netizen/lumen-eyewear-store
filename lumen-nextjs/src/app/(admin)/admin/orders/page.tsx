import type { Metadata } from 'next';
import { AdminOrdersClient } from '@/components/admin/AdminOrdersClient';

export const metadata: Metadata = {
  title: 'Admin Orders | Lumen Eyewear',
  description: 'Inspect Lumen customer eyewear orders and update demo fulfillment statuses.',
};

export default function AdminOrdersPage() {
  return <AdminOrdersClient />;
}
