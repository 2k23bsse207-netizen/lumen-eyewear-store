import type { Metadata } from 'next';
import { AdminLoginClient } from '@/components/admin/AdminLoginClient';

export const metadata: Metadata = {
  title: 'Admin Sign In | Lumen Eyewear',
  description: 'Sign in to the Lumen demo Admin Console to manage eyewear inventory and orders.',
};

export default function AdminLoginPage() {
  return <AdminLoginClient />;
}
