import { ReactNode } from 'react';
import { AdminProvider } from '@/context/AdminContext';

export default function AdminRouteGroupLayout({ children }: { children: ReactNode }) {
  return <AdminProvider>{children}</AdminProvider>;
}
