import type { Metadata } from 'next';
import { AccountOrdersClient } from '@/components/account/AccountOrdersClient';

export const metadata: Metadata = {
  title: 'Order History | Lumen Eyewear',
  description: 'Review your past demo orders and prescription lens details.',
};

export default function AccountOrdersPage() {
  return <AccountOrdersClient />;
}
