import type { Metadata } from 'next';
import { AccountSettingsClient } from '@/components/account/AccountSettingsClient';

export const metadata: Metadata = {
  title: 'Account Settings | Lumen Eyewear',
  description: 'Manage your Lumen demo customer settings, notifications, and account preferences.',
};

export default function AccountSettingsPage() {
  return <AccountSettingsClient />;
}
