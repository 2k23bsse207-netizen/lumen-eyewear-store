import type { Metadata } from 'next';
import { AccountOrderDetailClient } from '@/components/account/AccountOrderDetailClient';

export const metadata: Metadata = {
  title: 'Order Details | Lumen Eyewear',
  description: 'Inspect lens customization and shipping details for your demo order.',
};

export default async function AccountOrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  return <AccountOrderDetailClient orderId={decodeURIComponent(orderId)} />;
}
