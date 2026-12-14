'use client';

import { ReactNode } from 'react';
import { ToastProvider } from './ToastContext';
import { StoreProvider } from './StoreContext';
import { AuthProvider } from './AuthContext';
import { AdminProvider } from './AdminContext';
import { GlobalToast } from '@/components/shared/GlobalToast';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <AuthProvider>
        <StoreProvider>
          <AdminProvider>
            {children}
            <GlobalToast />
          </AdminProvider>
        </StoreProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
