'use client';

import { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { getQueryClient } from '@/lib/queryClient';
import { ToastProvider } from './ToastContext';
import { StoreProvider } from './StoreContext';
import { AuthProvider } from './AuthContext';
import { GlobalToast } from '@/components/shared/GlobalToast';

export function AppProviders({ children }: { children: ReactNode }) {
  const queryClient = getQueryClient();

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <StoreProvider>
            {children}
            <GlobalToast />
          </StoreProvider>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
