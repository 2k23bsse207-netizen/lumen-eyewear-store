/**
 * Public Client Environment Configuration (Vite `import.meta.env`).
 *
 * IMPORTANT: Any variable prefixed with `VITE_` is embedded into the public
 * browser bundle at build time. NEVER place private secrets, API secret keys,
 * database passwords, or admin credentials in `VITE_*` variables.
 */

function readViteEnv(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return fallback;
}

export const appConfig = {
  appName: readViteEnv(import.meta.env.VITE_APP_NAME, 'Lumen Eyewear'),
  appUrl: readViteEnv(
    import.meta.env.VITE_APP_URL,
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
  ),
  supportEmail: readViteEnv(
    import.meta.env.VITE_SUPPORT_EMAIL,
    'service@zennioptical.com'
  ),
  supportPhone: readViteEnv(
    import.meta.env.VITE_SUPPORT_PHONE,
    '+1 (800) 211-2105'
  ),
  demoAdminEmail: readViteEnv(
    import.meta.env.VITE_DEMO_ADMIN_EMAIL,
    'admin@lumeneyewear.com'
  ),
  demoCustomerEmail: readViteEnv(
    import.meta.env.VITE_DEMO_CUSTOMER_EMAIL,
    'jordan.taylor@example.com'
  ),
} as const;
