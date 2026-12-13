import type { Metadata } from 'next';
import { AccountDashboardClient } from '@/components/account/AccountDashboardClient';

export const metadata: Metadata = {
  title: 'My Account | Lumen Eyewear',
  description: 'Manage your Lumen Eyewear orders, saved addresses, profile, and wishlist.',
};

export default function AccountPage() {
  return <AccountDashboardClient />;
}
