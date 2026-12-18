import type { Metadata } from 'next';
import { OrderConfirmationPageClient } from '@/components/checkout/OrderConfirmationPageClient';

export const metadata: Metadata = {
  title: 'Order Confirmation | Lumen Eyewear',
  description: 'Review your persisted demo eyewear order details.',
};

export default async function OrderConfirmationPage({
  searchParams,
}: {
  searchParams: Promise<{ orderNumber?: string }>;
}) {
  const params = await searchParams;
  return <OrderConfirmationPageClient orderNumber={params?.orderNumber} />;
}
