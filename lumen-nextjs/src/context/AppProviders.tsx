'use client';

import { ReactNode } from 'react';
import { StoreProvider } from './StoreContext';
import { AuthProvider } from './AuthContext';
import { AdminProvider } from './AdminContext';
import { GlobalToast } from '@/components/shared/GlobalToast';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <StoreProvider>
      <AuthProvider>
        <AdminProvider>
          {children}
          <GlobalToast />
        </AdminProvider>
      </AuthProvider>
    </StoreProvider>
  );
}
