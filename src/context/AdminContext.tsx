'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  createInitialDemoAdminSession,
  demoAdminSignOut,
} from '@/lib/adminAuth';
import {
  loadDemoAdminFromStorage,
  saveDemoAdminToStorage,
} from '@/lib/storage';
import { useStore } from '@/context/StoreContext';
import type { DemoAdminSession, DemoAdminUser } from '@/types/eyewear';
import type { ProviderHydrationState } from '@/types';

export interface AdminContextValue extends ProviderHydrationState {
  adminSession: DemoAdminSession;
  currentAdmin: DemoAdminUser | null;
  isAdminAuthenticated: boolean;
  inspectOrderNumber: string | null;
  adminRedirectPath: string | null;
  setInspectOrderNumber: (orderNumber: string | null) => void;
  setAdminRedirectPath: (path: string | null) => void;
  consumeAdminRedirectSuppression: () => boolean;
  authenticateAdminSession: (session: DemoAdminSession) => void;
  signOutAdmin: () => void;
}

const AdminContext = createContext<AdminContextValue | undefined>(undefined);

export function AdminProvider({ children }: { children: ReactNode }) {
  const { showToast } = useStore();
  const [hasHydrated, setHasHydrated] = useState(false);
  const [adminSession, setAdminSession] = useState<DemoAdminSession>(() =>
    createInitialDemoAdminSession()
  );
  const [inspectOrderNumber, setInspectOrderNumber] = useState<string | null>(null);
  const [adminRedirectPath, setAdminRedirectPath] = useState<string | null>(null);
  const suppressAdminRedirectRef = useRef(false);

  useEffect(() => {
    const stored = loadDemoAdminFromStorage();
    if (stored) {
      setAdminSession(stored);
    }
    setHasHydrated(true);
  }, []);

  useEffect(() => {
    if (!hasHydrated) return;
    saveDemoAdminToStorage(adminSession);
  }, [adminSession, hasHydrated]);

  const currentAdmin =
    adminSession.isAuthenticated && adminSession.admin ? adminSession.admin : null;
  const isAdminAuthenticated = Boolean(currentAdmin);

  const authenticateAdminSession = useCallback(
    (nextSession: DemoAdminSession) => {
      saveDemoAdminToStorage(nextSession);
      setAdminSession(nextSession);
      showToast(`Signed in to Admin as ${nextSession.admin?.name || 'Admin'}`);
    },
    [showToast]
  );

  const consumeAdminRedirectSuppression = useCallback(() => {
    if (!suppressAdminRedirectRef.current) return false;
    suppressAdminRedirectRef.current = false;
    return true;
  }, []);

  const signOutAdmin = useCallback(() => {
    suppressAdminRedirectRef.current = true;
    setAdminRedirectPath(null);
    const signedOut = demoAdminSignOut();
    saveDemoAdminToStorage(signedOut);
    setAdminSession(signedOut);
    setInspectOrderNumber(null);
    showToast('Signed out of Admin Portal');
  }, [showToast]);

  return (
    <AdminContext.Provider
      value={{
        hasHydrated,
        adminSession,
        currentAdmin,
        isAdminAuthenticated,
        inspectOrderNumber,
        adminRedirectPath,
        setInspectOrderNumber,
        setAdminRedirectPath,
        consumeAdminRedirectSuppression,
        authenticateAdminSession,
        signOutAdmin,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
}

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error('useAdmin must be used within AdminProvider');
  }
  return ctx;
}
