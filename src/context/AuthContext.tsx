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
import { useQueryClient } from '@tanstack/react-query';
import {
  apiAddAddress,
  apiChangePassword,
  apiDeleteAddress,
  apiLogin,
  apiLogout,
  apiRegister,
  apiSelectDefaultAddress,
  apiUpdateAddress,
  apiUpdateProfile,
  apiUpdateSettings,
  fetchAccountSummary,
  fetchSession,
} from '@/lib/api/client';
import { cartKeys } from '@/hooks/useCart';
import { favoritesKeys } from '@/hooks/useFavorites';
import { orderKeys } from '@/hooks/useOrders';
import {
  clearExplicitGuestFavorites,
  peekExplicitGuestFavoriteIdsForAuth,
} from '@/lib/storage';
import { useShowToast } from '@/context/ToastContext';
import { resolvePostLoginRedirect, type AuthUserRole } from '@/lib/authRedirect';
import type {
  CustomerAccountSettings,
  DemoUser,
  SavedAddress,
} from '@/types/eyewear';
import type { DemoSessionPlaceholder, ProviderHydrationState } from '@/types';

export interface SignInResult {
  user: DemoUser;
  role: AuthUserRole;
  redirectTo: string;
}

const DEFAULT_SETTINGS: CustomerAccountSettings = {
  communication: {
    marketingEmails: true,
    orderUpdates: true,
    promotionalNotifications: false,
  },
  preferences: {
    currency: 'USD',
    language: 'English (US)',
  },
};

export interface AuthContextValue extends ProviderHydrationState {
  currentUser: DemoUser | null;
  customerSession: DemoSessionPlaceholder;
  activeUserAddresses: SavedAddress[];
  activeUserSettings: CustomerAccountSettings;
  passwordUpdatedAt: string | null;
  defaultAddress: SavedAddress | null;
  authRedirectPath: string | null;
  setAuthRedirectPath: (path: string | null) => void;
  consumeAuthRedirectSuppression: () => boolean;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  createAccount: (input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    password: string;
  }) => Promise<DemoUser>;
  signOutCustomer: () => Promise<void>;
  refreshSession: () => Promise<DemoUser | null>;
  updateProfile: (updated: DemoUser) => Promise<DemoUser>;
  addAddress: (addrData: Omit<SavedAddress, 'id'>) => Promise<SavedAddress[]>;
  updateAddress: (updated: SavedAddress) => Promise<SavedAddress[]>;
  deleteAddress: (addressId: string) => Promise<SavedAddress[]>;
  selectDefaultAddress: (addressId: string) => Promise<SavedAddress[]>;
  updateSettings: (
    updated: CustomerAccountSettings
  ) => Promise<CustomerAccountSettings>;
  changePassword: (input: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const showToast = useShowToast();
  const queryClient = useQueryClient();
  const [hasHydrated, setHasHydrated] = useState(false);
  const [currentUser, setCurrentUser] = useState<DemoUser | null>(null);
  const [activeUserAddresses, setActiveUserAddresses] = useState<SavedAddress[]>([]);
  const [activeUserSettings, setActiveUserSettings] =
    useState<CustomerAccountSettings>(DEFAULT_SETTINGS);
  const [passwordUpdatedAt, setPasswordUpdatedAt] = useState<string | null>(null);
  const [authRedirectPath, setAuthRedirectPath] = useState<string | null>(null);
  const suppressAuthRedirectRef = useRef(false);

  const clearClientSession = useCallback(() => {
    setCurrentUser(null);
    setActiveUserAddresses([]);
    setActiveUserSettings(DEFAULT_SETTINGS);
    setPasswordUpdatedAt(null);
  }, []);

  const refreshSession = useCallback(async (): Promise<DemoUser | null> => {
    try {
      const sessionPayload = await fetchSession();
      if (!sessionPayload.user) {
        clearClientSession();
        return null;
      }
      try {
        const summary = await fetchAccountSummary();
        setCurrentUser(summary.user);
        setActiveUserAddresses(summary.addresses);
        setActiveUserSettings(summary.settings);
        setPasswordUpdatedAt(summary.passwordUpdatedAt ?? null);
        return summary.user;
      } catch {
        setCurrentUser(sessionPayload.user);
        return sessionPayload.user;
      }
    } catch {
      clearClientSession();
      return null;
    } finally {
      setHasHydrated(true);
    }
  }, [clearClientSession]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const sessionPayload = await fetchSession();
        if (cancelled) return;
        if (!sessionPayload.user) {
          clearClientSession();
          return;
        }
        try {
          const summary = await fetchAccountSummary();
          if (cancelled) return;
          setCurrentUser(summary.user);
          setActiveUserAddresses(summary.addresses);
          setActiveUserSettings(summary.settings);
          setPasswordUpdatedAt(summary.passwordUpdatedAt ?? null);
        } catch {
          if (cancelled) return;
          setCurrentUser(sessionPayload.user);
        }
      } catch {
        if (!cancelled) {
          clearClientSession();
        }
      } finally {
        if (!cancelled) {
          setHasHydrated(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [clearClientSession]);

  const customerSession: DemoSessionPlaceholder = useMemo(
    () => ({
      isAuthenticated: Boolean(currentUser),
      email: currentUser?.email ?? null,
    }),
    [currentUser]
  );

  const defaultAddress = useMemo(
    () => activeUserAddresses.find((a) => a.isDefault) || activeUserAddresses[0] || null,
    [activeUserAddresses]
  );

  const invalidateScopeQueries = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: cartKeys.all });
    void queryClient.invalidateQueries({ queryKey: cartKeys.draftAll });
    void queryClient.invalidateQueries({ queryKey: favoritesKeys.all });
    void queryClient.invalidateQueries({ queryKey: orderKeys.all });
    void queryClient.invalidateQueries({ queryKey: ['product-reviews'] });
  }, [queryClient]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<SignInResult> => {
      const guestFavoriteIds = peekExplicitGuestFavoriteIdsForAuth();
      const payload = await apiLogin({
        email,
        password,
        ...(guestFavoriteIds.length > 0 ? { guestFavoriteIds } : {}),
      });
      const role: AuthUserRole = payload.role === 'admin' ? 'admin' : 'customer';
      const redirectTo = resolvePostLoginRedirect({
        role,
        serverRedirectTo: payload.redirectTo,
      });
      clearExplicitGuestFavorites();
      setCurrentUser(payload.user);
      setActiveUserAddresses(payload.addresses);
      setActiveUserSettings(payload.settings);
      setPasswordUpdatedAt(payload.passwordUpdatedAt ?? null);
      if (role === 'admin') {
        showToast('Signed in to Lumen Admin');
      } else {
        invalidateScopeQueries();
        showToast(`Welcome back, ${payload.user.firstName}`);
      }
      return {
        user: payload.user,
        role,
        redirectTo,
      };
    },
    [invalidateScopeQueries, showToast]
  );

  const createAccount = useCallback(
    async (input: {
      firstName: string;
      lastName: string;
      email: string;
      phone?: string;
      password: string;
    }): Promise<DemoUser> => {
      const guestFavoriteIds = peekExplicitGuestFavoriteIdsForAuth();
      const payload = await apiRegister({
        ...input,
        ...(guestFavoriteIds.length > 0 ? { guestFavoriteIds } : {}),
      });
      clearExplicitGuestFavorites();
      setCurrentUser(payload.user);
      setActiveUserAddresses(payload.addresses);
      setActiveUserSettings(payload.settings);
      setPasswordUpdatedAt(payload.passwordUpdatedAt ?? null);
      invalidateScopeQueries();
      showToast(`Account created for ${payload.user.firstName}`);
      return payload.user;
    },
    [invalidateScopeQueries, showToast]
  );

  const consumeAuthRedirectSuppression = useCallback(() => {
    if (!suppressAuthRedirectRef.current) return false;
    suppressAuthRedirectRef.current = false;
    return true;
  }, []);

  const signOutCustomer = useCallback(async (): Promise<void> => {
    suppressAuthRedirectRef.current = true;
    setAuthRedirectPath(null);
    try {
      await apiLogout();
    } catch {
      // Clear local auth state even if network call fails
    } finally {
      clearClientSession();
      queryClient.removeQueries({ queryKey: cartKeys.all });
      queryClient.removeQueries({ queryKey: cartKeys.draftAll });
      queryClient.removeQueries({ queryKey: favoritesKeys.all });
      queryClient.removeQueries({ queryKey: orderKeys.all });
      invalidateScopeQueries();
    }
  }, [clearClientSession, invalidateScopeQueries, queryClient]);

  const updateProfile = useCallback(
    async (updated: DemoUser): Promise<DemoUser> => {
      const { user } = await apiUpdateProfile({
        firstName: updated.firstName,
        lastName: updated.lastName,
        email: updated.email,
        phone: updated.phone,
        preferredPd: updated.preferredPd ?? '',
      });
      setCurrentUser(user);
      showToast('Profile saved');
      return user;
    },
    [showToast]
  );

  const addAddress = useCallback(
    async (addrData: Omit<SavedAddress, 'id'>): Promise<SavedAddress[]> => {
      const { addresses } = await apiAddAddress(addrData);
      setActiveUserAddresses(addresses);
      showToast('Address added');
      return addresses;
    },
    [showToast]
  );

  const updateAddress = useCallback(
    async (updated: SavedAddress): Promise<SavedAddress[]> => {
      const { addresses } = await apiUpdateAddress(updated);
      setActiveUserAddresses(addresses);
      showToast('Address updated');
      return addresses;
    },
    [showToast]
  );

  const deleteAddress = useCallback(
    async (addressId: string): Promise<SavedAddress[]> => {
      const { addresses } = await apiDeleteAddress(addressId);
      setActiveUserAddresses(addresses);
      showToast('Address deleted');
      return addresses;
    },
    [showToast]
  );

  const selectDefaultAddress = useCallback(
    async (addressId: string): Promise<SavedAddress[]> => {
      const { addresses } = await apiSelectDefaultAddress(addressId);
      setActiveUserAddresses(addresses);
      showToast('Default address updated');
      return addresses;
    },
    [showToast]
  );

  const updateSettings = useCallback(
    async (
      updated: CustomerAccountSettings
    ): Promise<CustomerAccountSettings> => {
      const res = await apiUpdateSettings(updated);
      setActiveUserSettings(res.settings);
      if (res.passwordUpdatedAt) {
        setPasswordUpdatedAt(res.passwordUpdatedAt);
      }
      showToast('Account settings saved');
      return res.settings;
    },
    [showToast]
  );

  const changePassword = useCallback(
    async (input: {
      currentPassword: string;
      newPassword: string;
    }): Promise<string> => {
      const res = await apiChangePassword(input);
      setPasswordUpdatedAt(res.passwordUpdatedAt);
      showToast('Password updated');
      return res.passwordUpdatedAt;
    },
    [showToast]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      hasHydrated,
      currentUser,
      customerSession,
      activeUserAddresses,
      activeUserSettings,
      passwordUpdatedAt,
      defaultAddress,
      authRedirectPath,
      setAuthRedirectPath,
      consumeAuthRedirectSuppression,
      signIn,
      createAccount,
      signOutCustomer,
      refreshSession,
      updateProfile,
      addAddress,
      updateAddress,
      deleteAddress,
      selectDefaultAddress,
      updateSettings,
      changePassword,
    }),
    [
      hasHydrated,
      currentUser,
      customerSession,
      activeUserAddresses,
      activeUserSettings,
      passwordUpdatedAt,
      defaultAddress,
      authRedirectPath,
      consumeAuthRedirectSuppression,
      signIn,
      createAccount,
      signOutCustomer,
      refreshSession,
      updateProfile,
      addAddress,
      updateAddress,
      deleteAddress,
      selectDefaultAddress,
      updateSettings,
      changePassword,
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
