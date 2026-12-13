import type { Metadata } from 'next';
import { CreateAccountPageClient } from '@/components/auth/CreateAccountPageClient';

export const metadata: Metadata = {
  title: 'Create Account | Lumen Eyewear',
  description: 'Register for a demo Lumen Eyewear customer account.',
};

export default function RegisterPage() {
  return <CreateAccountPageClient />;
}
