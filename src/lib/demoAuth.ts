import {
  CustomerAccountSettings,
  DemoAccountSession,
  DemoUser,
  SavedAddress,
} from '../types/eyewear';
import { appConfig } from '../config/env';

/**
 * Frontend-only Demo Authentication Boundary.
 *
 * This module simulates sign-in, account creation, password reset, and per-customer
 * preferences solely in browser memory and localStorage so the UI can be exercised
 * without a backend server. When connecting real authentication later, swap these
 * handlers for backend API / OAuth calls and never persist credentials client-side.
 */

export const DEMO_DEFAULT_USER: DemoUser = {
  id: 'demo-user-1',
  firstName: 'Jordan',
  lastName: 'Taylor',
  email: appConfig.demoCustomerEmail,
  phone: '(415) 555-0194',
  preferredPd: '63 mm',
  memberSince: 'December 2026',
};

export const DEMO_DEFAULT_ADDRESSES: SavedAddress[] = [
  {
    id: 'addr-demo-home',
    label: 'Home',
    recipientName: 'Jordan Taylor',
    phone: '(415) 555-0194',
    country: 'United States',
    street: '742 Evergreen Terrace',
    apartment: 'Apt 4B',
    city: 'San Francisco',
    state: 'CA',
    zipCode: '94107',
    isDefault: true,
  },
];

export const DEFAULT_ACCOUNT_SETTINGS: CustomerAccountSettings = {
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

export function createInitialDemoAccountSession(): DemoAccountSession {
  return {
    isAuthenticated: false,
    user: null,
    addressesByUserId: {
      [DEMO_DEFAULT_USER.id]: DEMO_DEFAULT_ADDRESSES,
    },
    settingsByUserId: {
      [DEMO_DEFAULT_USER.id]: DEFAULT_ACCOUNT_SETTINGS,
    },
    registeredProfiles: [DEMO_DEFAULT_USER],
  };
}

export function getUserAddresses(
  session: DemoAccountSession,
  userId: string
): SavedAddress[] {
  return session.addressesByUserId?.[userId] || [];
}

export function getUserSettings(
  session: DemoAccountSession,
  userId: string
): CustomerAccountSettings {
  return session.settingsByUserId?.[userId] || DEFAULT_ACCOUNT_SETTINGS;
}

export function demoSignIn(
  session: DemoAccountSession,
  email: string,
  _password: string
): DemoAccountSession {
  const normalizedEmail = email.trim().toLowerCase();
  const existingProfile = session.registeredProfiles.find(
    (p) => p.email.toLowerCase() === normalizedEmail
  );

  const fallbackFirst = normalizedEmail.split('@')[0] || 'Customer';
  const formattedFirst =
    fallbackFirst.charAt(0).toUpperCase() +
    fallbackFirst.slice(1).replace(/[^a-zA-Z]/g, '');

  const user: DemoUser = existingProfile || {
    id: `demo-user-${Date.now()}`,
    firstName: formattedFirst || 'Lumen',
    lastName: 'Member',
    email: normalizedEmail,
    phone: '',
    preferredPd: '',
    memberSince: new Date().toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    }),
  };

  const registeredProfiles = existingProfile
    ? session.registeredProfiles
    : [user, ...session.registeredProfiles];

  const addressesByUserId = session.addressesByUserId?.[user.id]
    ? session.addressesByUserId
    : {
        ...session.addressesByUserId,
        [user.id]: user.id === DEMO_DEFAULT_USER.id ? DEMO_DEFAULT_ADDRESSES : [],
      };

  const settingsByUserId = session.settingsByUserId?.[user.id]
    ? session.settingsByUserId
    : {
        ...session.settingsByUserId,
        [user.id]: DEFAULT_ACCOUNT_SETTINGS,
      };

  return {
    ...session,
    isAuthenticated: true,
    user,
    addressesByUserId,
    settingsByUserId,
    registeredProfiles,
  };
}

export function demoSignInWithPreset(
  session: DemoAccountSession
): DemoAccountSession {
  const existing =
    session.registeredProfiles.find((p) => p.id === DEMO_DEFAULT_USER.id) ||
    DEMO_DEFAULT_USER;

  const registeredProfiles = session.registeredProfiles.some(
    (p) => p.id === existing.id
  )
    ? session.registeredProfiles
    : [existing, ...session.registeredProfiles];

  const addressesByUserId = session.addressesByUserId?.[existing.id]
    ? session.addressesByUserId
    : {
        ...session.addressesByUserId,
        [existing.id]: DEMO_DEFAULT_ADDRESSES,
      };

  const settingsByUserId = session.settingsByUserId?.[existing.id]
    ? session.settingsByUserId
    : {
        ...session.settingsByUserId,
        [existing.id]: DEFAULT_ACCOUNT_SETTINGS,
      };

  return {
    ...session,
    isAuthenticated: true,
    user: existing,
    addressesByUserId,
    settingsByUserId,
    registeredProfiles,
  };
}

export function demoCreateAccount(
  session: DemoAccountSession,
  input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
  }
): DemoAccountSession {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = session.registeredProfiles.find(
    (p) => p.email.toLowerCase() === normalizedEmail
  );

  const newUser: DemoUser = existing
    ? {
        ...existing,
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        phone: (input.phone || existing.phone || '').trim(),
      }
    : {
        id: `demo-user-${Date.now()}`,
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        email: normalizedEmail,
        phone: (input.phone || '').trim(),
        preferredPd: '',
        memberSince: new Date().toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
        }),
      };

  const remainingProfiles = session.registeredProfiles.filter(
    (p) => p.email.toLowerCase() !== normalizedEmail
  );

  return {
    ...session,
    isAuthenticated: true,
    user: newUser,
    addressesByUserId: {
      ...session.addressesByUserId,
      [newUser.id]: session.addressesByUserId?.[newUser.id] || [],
    },
    settingsByUserId: {
      ...session.settingsByUserId,
      [newUser.id]: session.settingsByUserId?.[newUser.id] || DEFAULT_ACCOUNT_SETTINGS,
    },
    registeredProfiles: [newUser, ...remainingProfiles],
  };
}

export function demoSignOut(session: DemoAccountSession): DemoAccountSession {
  return {
    ...session,
    isAuthenticated: false,
    user: null,
  };
}

export function demoResetCustomerAccount(
  session: DemoAccountSession,
  userId: string
): DemoAccountSession {
  const isDefaultDemoUser = userId === DEMO_DEFAULT_USER.id;
  const currentProfile =
    session.registeredProfiles.find((p) => p.id === userId) || session.user;

  const resetUser: DemoUser | null = isDefaultDemoUser
    ? { ...DEMO_DEFAULT_USER }
    : currentProfile
    ? {
        ...currentProfile,
        phone: '',
        preferredPd: '',
      }
    : null;

  return {
    ...session,
    user: session.user?.id === userId ? resetUser : session.user,
    registeredProfiles: resetUser
      ? session.registeredProfiles.map((p) => (p.id === userId ? resetUser : p))
      : session.registeredProfiles,
    addressesByUserId: {
      ...session.addressesByUserId,
      [userId]: isDefaultDemoUser ? DEMO_DEFAULT_ADDRESSES : [],
    },
    settingsByUserId: {
      ...session.settingsByUserId,
      [userId]: DEFAULT_ACCOUNT_SETTINGS,
    },
  };
}

export function demoRequestPasswordReset(email: string): {
  sent: boolean;
  message: string;
} {
  return {
    sent: true,
    message: `Demo reset link prepared for ${email.trim()}. Because this is a frontend-only demo, no real email was dispatched.`,
  };
}
