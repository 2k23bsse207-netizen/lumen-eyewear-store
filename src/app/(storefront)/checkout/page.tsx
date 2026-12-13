import type { Metadata } from 'next';
import { CheckoutPageClient } from '@/components/checkout/CheckoutPageClient';

export const metadata: Metadata = {
  title: 'Checkout | Lumen Eyewear',
  description: 'Review your custom eyewear, shipping options, and demo order summary.',
};

export default function CheckoutPage() {
  return <CheckoutPageClient />;
}
