import type { Metadata } from 'next';
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient';

export const metadata: Metadata = {
  title: 'Admin Dashboard | Lumen Eyewear',
  description: 'Lumen Eyewear Admin Dashboard overview with live revenue, orders, and inventory analytics.',
};

export default function AdminDashboardPage() {
  return <AdminDashboardClient />;
}
