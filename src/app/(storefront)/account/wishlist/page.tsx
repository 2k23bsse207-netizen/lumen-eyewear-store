import type { Metadata } from 'next';
import { AccountWishlistClient } from '@/components/account/AccountWishlistClient';

export const metadata: Metadata = {
  title: 'Saved Wishlist | Lumen Eyewear',
  description: 'Review your saved favorite eyewear frames and add them to your bag.',
};

export default function AccountWishlistPage() {
  return <AccountWishlistClient />;
}
