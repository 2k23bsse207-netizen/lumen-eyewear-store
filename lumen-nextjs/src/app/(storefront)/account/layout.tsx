import { ReactNode } from 'react';
import { AccountGuardLayout } from '@/components/account/AccountGuardLayout';

export default function AccountSectionLayout({ children }: { children: ReactNode }) {
  return <AccountGuardLayout>{children}</AccountGuardLayout>;
}
