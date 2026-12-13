import type { Metadata } from 'next';
import { AccountProfileClient } from '@/components/account/AccountProfileClient';

export const metadata: Metadata = {
  title: 'Profile Details | Lumen Eyewear',
  description: 'Manage your Lumen demo customer contact details and preferred PD.',
};

export default function AccountProfilePage() {
  return <AccountProfileClient />;
}
