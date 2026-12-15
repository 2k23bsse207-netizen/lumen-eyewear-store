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
  createInitialDemoAccountSession,
  DEFAULT_ACCOUNT_SETTINGS,
  demoCreateAccount,
  demoResetCustomerAccount,
  demoSignIn,
  demoSignInWithPreset,
  demoSignOut,
  getUserAddresses,
  getUserSettings,
} from '@/lib/demoAuth';
import {
  loadDemoAccountFromStorage,
  saveDemoAccountToStorage,
} from '@/lib/storage';
import { useShowToast } from '@/context/ToastContext';
import type {
  CustomerAccountSettings,
  DemoAccountSession,
  DemoUser,
  SavedAddress,
} from '@/types/eyewear';
import type { DemoSessionPlaceholder, ProviderHydrationState } from '@/types';

export interface AuthContextValue extends ProviderHydrationState {
  accountSession: DemoAccountSession;
  currentUser: DemoUser | null;
  customerSession: DemoSessionPlaceholder;
  activeUserAddresses: SavedAddress[];
  activeUserSettings: CustomerAccountSettings;
  defaultAddress: SavedAddress | null;
  authRedirectPath: string | null;
  setAuthRedirectPath: (path: string | null) => void;
  consumeAuthRedirectSuppression: () => boolean;
  signIn: (email: string, password: string) => DemoUser | null;
  quickDemoSignIn: () => DemoUser | null;
  createAccount: (input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
  }) => DemoUser | null;
  signOutCustomer: () => void;
  updateProfile: (updated: DemoUser) => void;
  addAddress: (addrData: Omit<SavedAddress, 'id'>) => void;
  updateAddress: (updated: SavedAddress) => void;
  deleteAddress: (addressId: string) => void;
  selectDefaultAddress: (addressId: string) => void;
  updateSettings: (updated: CustomerAccountSettings) => void;
  resetDemoAccount: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const showToast = useShowToast();
  const [hasHydrated, setHasHydrated] = useState(false);
  const [accountSession, setAccountSession] = useState<DemoAccountSession>(() =>
    createInitialDemoAccountSession()
  );
  const accountSessionRef = useRef(accountSession);
  accountSessionRef.current = accountSession;
  const [authRedirectPath, setAuthRedirectPath] = useState<string | null>(null);
  const suppressAuthRedirectRef = useRef(false);

  useEffect(() => {
    const stored = loadDemoAccountFromStorage();
    if (stored) {
      accountSessionRef.current = stored;
      setAccountSession(stored);
    }
    setHasHydrated(true);
  }, []);

  useEffect(() => {
    if (!hasHydrated) return;
    saveDemoAccountToStorage(accountSession);
  }, [accountSession, hasHydrated]);

  const currentUser =
    accountSession.isAuthenticated && accountSession.user ? accountSession.user : null;

  const customerSession: DemoSessionPlaceholder = useMemo(
    () => ({
      isAuthenticated: Boolean(currentUser),
      email: currentUser?.email ?? null,
    }),
    [currentUser]
  );

  const activeUserAddresses = useMemo(
    () => (currentUser ? getUserAddresses(accountSession, currentUser.id) : []),
    [accountSession, currentUser]
  );

  const activeUserSettings = useMemo(
    () =>
      currentUser
        ? getUserSettings(accountSession, currentUser.id)
        : DEFAULT_ACCOUNT_SETTINGS,
    [accountSession, currentUser]
  );

  const defaultAddress = useMemo(
    () => activeUserAddresses.find((a) => a.isDefault) || activeUserAddresses[0] || null,
    [activeUserAddresses]
  );

  const signIn = useCallback(
    (email: string, password: string): DemoUser | null => {
      const nextSession = demoSignIn(accountSessionRef.current, email, password);
      accountSessionRef.current = nextSession;
      setAccountSession(nextSession);
      showToast(`Welcome back, ${nextSession.user?.firstName || 'Customer'}`);
      return nextSession.user;
    },
    [showToast]
  );

  const quickDemoSignIn = useCallback((): DemoUser | null => {
    const nextSession = demoSignInWithPreset(accountSessionRef.current);
    accountSessionRef.current = nextSession;
    setAccountSession(nextSession);
    showToast(`Signed in as ${nextSession.user?.firstName}`);
    return nextSession.user;
  }, [showToast]);

  const createAccount = useCallback(
    (input: {
      firstName: string;
      lastName: string;
      email: string;
      phone?: string;
    }): DemoUser | null => {
      const nextSession = demoCreateAccount(accountSessionRef.current, input);
      accountSessionRef.current = nextSession;
      setAccountSession(nextSession);
      showToast(`Account created for ${nextSession.user?.firstName}`);
      return nextSession.user;
    },
    [showToast]
  );

  const consumeAuthRedirectSuppression = useCallback(() => {
    if (!suppressAuthRedirectRef.current) return false;
    suppressAuthRedirectRef.current = false;
    return true;
  }, []);

  const signOutCustomer = useCallback(() => {
    suppressAuthRedirectRef.current = true;
    setAuthRedirectPath(null);
    const nextSession = demoSignOut(accountSessionRef.current);
    accountSessionRef.current = nextSession;
    setAccountSession(nextSession);
  }, []);

  const updateProfile = useCallback(
    (updated: DemoUser) => {
      setAccountSession((prev) => {
        const existsInRegistered = prev.registeredProfiles.some((p) => p.id === updated.id);
        const nextProfiles = existsInRegistered
          ? prev.registeredProfiles.map((p) => (p.id === updated.id ? updated : p))
          : [updated, ...prev.registeredProfiles];
        return {
          ...prev,
          user: updated,
          registeredProfiles: nextProfiles,
        };
      });
      showToast('Profile saved');
    },
    [showToast]
  );

  const addAddress = useCallback(
    (addrData: Omit<SavedAddress, 'id'>) => {
      setAccountSession((prev) => {
        const userId = prev.user?.id;
        if (!userId) return prev;
        const existing = prev.addressesByUserId?.[userId] || [];
        const newAddr: SavedAddress = {
          ...addrData,
          id: `addr-${Date.now()}`,
          isDefault: addrData.isDefault || existing.length === 0,
        };
        const base = newAddr.isDefault
          ? existing.map((a) => ({ ...a, isDefault: false }))
          : existing;
        return {
          ...prev,
          addressesByUserId: {
            ...prev.addressesByUserId,
            [userId]: [newAddr, ...base],
          },
        };
      });
      showToast('Address added');
    },
    [showToast]
  );

  const updateAddress = useCallback(
    (updated: SavedAddress) => {
      setAccountSession((prev) => {
        const userId = prev.user?.id;
        if (!userId) return prev;
        const existing = prev.addressesByUserId?.[userId] || [];
        const nextAddresses = existing.map((a) => {
          if (a.id === updated.id) return updated;
          return updated.isDefault ? { ...a, isDefault: false } : a;
        });
        if (!nextAddresses.some((a) => a.isDefault) && nextAddresses.length > 0) {
          nextAddresses[0] = { ...nextAddresses[0], isDefault: true };
        }
        return {
          ...prev,
          addressesByUserId: {
            ...prev.addressesByUserId,
            [userId]: nextAddresses,
          },
        };
      });
      showToast('Address updated');
    },
    [showToast]
  );

  const deleteAddress = useCallback(
    (addressId: string) => {
      setAccountSession((prev) => {
        const userId = prev.user?.id;
        if (!userId) return prev;
        const existing = prev.addressesByUserId?.[userId] || [];
        const remaining = existing.filter((a) => a.id !== addressId);
        if (remaining.length > 0 && !remaining.some((a) => a.isDefault)) {
          remaining[0] = { ...remaining[0], isDefault: true };
        }
        return {
          ...prev,
          addressesByUserId: {
            ...prev.addressesByUserId,
            [userId]: remaining,
          },
        };
      });
      showToast('Address deleted');
    },
    [showToast]
  );

  const selectDefaultAddress = useCallback(
    (addressId: string) => {
      setAccountSession((prev) => {
        const userId = prev.user?.id;
        if (!userId) return prev;
        const existing = prev.addressesByUserId?.[userId] || [];
        return {
          ...prev,
          addressesByUserId: {
            ...prev.addressesByUserId,
            [userId]: existing.map((a) => ({
              ...a,
              isDefault: a.id === addressId,
            })),
          },
        };
      });
      showToast('Default address updated');
    },
    [showToast]
  );

  const updateSettings = useCallback(
    (updated: CustomerAccountSettings) => {
      setAccountSession((prev) => {
        const userId = prev.user?.id;
        if (!userId) return prev;
        return {
          ...prev,
          settingsByUserId: {
            ...prev.settingsByUserId,
            [userId]: updated,
          },
        };
      });
      showToast('Account settings saved');
    },
    [showToast]
  );

  const resetDemoAccount = useCallback(() => {
    setAccountSession((prev) => {
      const userId = prev.user?.id;
      if (!userId) return prev;
      return demoResetCustomerAccount(prev, userId);
    });
    showToast('Demo account reset to defaults');
  }, [showToast]);

  const value = useMemo<AuthContextValue>(
    () => ({
      hasHydrated,
      accountSession,
      currentUser,
      customerSession,
      activeUserAddresses,
      activeUserSettings,
      defaultAddress,
      authRedirectPath,
      setAuthRedirectPath,
      consumeAuthRedirectSuppression,
      signIn,
      quickDemoSignIn,
      createAccount,
      signOutCustomer,
      updateProfile,
      addAddress,
      updateAddress,
      deleteAddress,
      selectDefaultAddress,
      updateSettings,
      resetDemoAccount,
    }),
    [
      hasHydrated,
      accountSession,
      currentUser,
      customerSession,
      activeUserAddresses,
      activeUserSettings,
      defaultAddress,
      authRedirectPath,
      consumeAuthRedirectSuppression,
      signIn,
      quickDemoSignIn,
      createAccount,
      signOutCustomer,
      updateProfile,
      addAddress,
      updateAddress,
      deleteAddress,
      selectDefaultAddress,
      updateSettings,
      resetDemoAccount,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
