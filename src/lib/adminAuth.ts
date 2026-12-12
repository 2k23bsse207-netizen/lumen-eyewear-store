import { DemoAdminSession, DemoAdminUser } from '../types/eyewear';
import { appConfig } from '../config/env';

/**
 * Frontend-only Demo Admin Authentication Boundary.
 *
 * Completely isolated from customer DemoAccountSession.
 * Real admin authorization and server-side RBAC will replace this module later.
 */

export const DEMO_ADMIN_USER: DemoAdminUser = {
  id: 'admin-demo-1',
  name: 'Maya Lin',
  email: appConfig.demoAdminEmail,
  roleTitle: 'Store Administrator',
};

export function createInitialDemoAdminSession(): DemoAdminSession {
  return {
    isAuthenticated: false,
    admin: null,
  };
}

export function demoAdminSignIn(
  email: string,
  password: string
): { session: DemoAdminSession | null; error: string | null } {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { session: null, error: 'Enter a valid admin email address.' };
  }
  if (password.trim().length < 6) {
    return { session: null, error: 'Admin password must be at least 6 characters.' };
  }

  // Accept preset demo admin credentials or any valid email with >= 6 char password in demo mode
  const isPreset = normalizedEmail === DEMO_ADMIN_USER.email.toLowerCase();
  const displayName = isPreset
    ? DEMO_ADMIN_USER.name
    : normalizedEmail
        .split('@')[0]
        .replace(/[^a-zA-Z ]/g, ' ')
        .trim()
        .replace(/\b\w/g, (c) => c.toUpperCase()) || 'Admin User';

  return {
    session: {
      isAuthenticated: true,
      admin: {
        id: isPreset ? DEMO_ADMIN_USER.id : `admin-${Date.now()}`,
        name: displayName,
        email: normalizedEmail,
        roleTitle: 'Store Administrator',
      },
    },
    error: null,
  };
}

export function demoAdminSignInPreset(): DemoAdminSession {
  return {
    isAuthenticated: true,
    admin: { ...DEMO_ADMIN_USER },
  };
}

export function demoAdminSignOut(): DemoAdminSession {
  return {
    isAuthenticated: false,
    admin: null,
  };
}
