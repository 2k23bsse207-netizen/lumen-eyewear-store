import type { Metadata } from 'next';
import { AccountAddressesClient } from '@/components/account/AccountAddressesClient';

export const metadata: Metadata = {
  title: 'Saved Addresses | Lumen Eyewear',
  description: 'Manage your saved shipping addresses for faster checkout.',
};

export default function AccountAddressesPage() {
  return <AccountAddressesClient />;
}
