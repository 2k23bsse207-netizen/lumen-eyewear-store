import type { Metadata } from 'next';
import { ForgotPasswordPageClient } from '@/components/auth/ForgotPasswordPageClient';

export const metadata: Metadata = {
  title: 'Reset Password | Lumen Eyewear',
  description: 'Reset your Lumen Eyewear demo customer password.',
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordPageClient />;
}
