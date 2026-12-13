import type { Metadata } from 'next';
import { SignInPageClient } from '@/components/auth/SignInPageClient';

export const metadata: Metadata = {
  title: 'Sign In | Lumen Eyewear',
  description: 'Sign in to access your Lumen customer dashboard, orders, addresses, and wishlist.',
};

export default function LoginPage() {
  return <SignInPageClient />;
}
