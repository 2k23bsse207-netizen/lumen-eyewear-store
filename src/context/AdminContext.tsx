'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  adminLogin,
  adminLogout,
  ApiClientError,
  fetchAdminSession,
} from '@/lib/api/client';
import { useShowToast } from '@/context/ToastContext';
import type { AdminSession, AdminUser } from '@/types/eyewear';
import type { ProviderHydrationState } from '@/types';

export interface AdminContextValue extends ProviderHydrationState {
  adminSession: AdminSession;
  currentAdmin: AdminUser | null;
  isAdminAuthenticated: boolean;
  inspectOrderNumber: string | null;
  adminRedirectPath: string | null;
  setInspectOrderNumber: (orderNumber: string | null) => void;
  setAdminRedirectPath: (path: string | null) => void;
  consumeAdminRedirectSuppression: () => boolean;
  /** Server-side sign-in; resolves to an error message, or null on success. */
  signInAdmin: (email: string, password: string) => Promise<string | null>;
  /** Revokes the server session; resolves false when the revoke failed. */
  signOutAdmin: () => Promise<boolean>;
}

const AdminContext = createContext<AdminContextValue | undefined>(undefined);

const INITIAL_ADMIN_SESSION: AdminSession = {
  isAuthenticated: false,
  admin: null,
};

export function AdminProvider({ children }: { children: ReactNode }) {
  const showToast = useShowToast();
  const [hasHydrated, setHasHydrated] = useState(false);
  const [adminSession, setAdminSession] = useState<AdminSession>(
    INITIAL_ADMIN_SESSION
  );
  const [inspectOrderNumber, setInspectOrderNumber] = useState<string | null>(null);
  const [adminRedirectPath, setAdminRedirectPath] = useState<string | null>(null);
  const suppressAdminRedirectRef = useRef(false);
  const sessionEpochRef = useRef(0);

  // The httpOnly server session is authoritative; there is no localStorage
  // admin state anymore. A failed session check fails closed (signed out).
  useEffect(() => {
    let cancelled = false;
    const epochAtStart = sessionEpochRef.current;
    fetchAdminSession()
      .then((payload) => {
        if (cancelled || sessionEpochRef.current !== epochAtStart) return;
        setAdminSession(
          payload.admin
            ? { isAuthenticated: true, admin: payload.admin }
            : INITIAL_ADMIN_SESSION
        );
      })
      .catch(() => {
        // Network/server error: treat as signed out and let the guard redirect.
      })
      .finally(() => {
        if (!cancelled && sessionEpochRef.current === epochAtStart) {
          setHasHydrated(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const currentAdmin =
    adminSession.isAuthenticated && adminSession.admin ? adminSession.admin : null;
  const isAdminAuthenticated = Boolean(currentAdmin);

  const signInAdmin = useCallback(
    async (email: string, password: string): Promise<string | null> => {
      try {
        const payload = await adminLogin({ email, password });
        if (!payload.admin) return 'Administrator access required.';
        sessionEpochRef.current += 1;
        setAdminSession({ isAuthenticated: true, admin: payload.admin });
        setHasHydrated(true);
        showToast(`Signed in to Admin as ${payload.admin.name}`);
        return null;
      } catch (error) {
        return error instanceof ApiClientError
          ? error.message
          : 'Unable to sign in. Please try again.';
      }
    },
    [showToast]
  );

  const consumeAdminRedirectSuppression = useCallback(() => {
    if (!suppressAdminRedirectRef.current) return false;
    suppressAdminRedirectRef.current = false;
    return true;
  }, []);

  const signOutAdmin = useCallback(async (): Promise<boolean> => {
    try {
      await adminLogout();
    } catch {
      // The server session would survive, so keep the UI signed in and say why.
      showToast('Unable to sign out. Please try again.');
      return false;
    }
    suppressAdminRedirectRef.current = true;
    sessionEpochRef.current += 1;
    setAdminRedirectPath(null);
    setAdminSession(INITIAL_ADMIN_SESSION);
    setInspectOrderNumber(null);
    showToast('Signed out of Admin Portal');
    return true;
  }, [showToast]);

  const value = useMemo<AdminContextValue>(
    () => ({
      hasHydrated,
      adminSession,
      currentAdmin,
      isAdminAuthenticated,
      inspectOrderNumber,
      adminRedirectPath,
      setInspectOrderNumber,
      setAdminRedirectPath,
      consumeAdminRedirectSuppression,
      signInAdmin,
      signOutAdmin,
    }),
    [
      hasHydrated,
      adminSession,
      currentAdmin,
      isAdminAuthenticated,
      inspectOrderNumber,
      adminRedirectPath,
      consumeAdminRedirectSuppression,
      signInAdmin,
      signOutAdmin,
    ]
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error('useAdmin must be used within AdminProvider');
  }
  return ctx;
}
