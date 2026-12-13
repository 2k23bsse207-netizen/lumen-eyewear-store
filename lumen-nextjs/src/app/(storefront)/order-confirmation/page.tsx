import type { Metadata } from 'next';
import { OrderConfirmationPageClient } from '@/components/checkout/OrderConfirmationPageClient';

export const metadata: Metadata = {
  title: 'Order Confirmation | Lumen Eyewear',
  description: 'Review your confirmed demo eyewear order details.',
};

export default function OrderConfirmationPage() {
  return <OrderConfirmationPageClient />;
}
