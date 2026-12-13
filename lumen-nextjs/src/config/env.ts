/**
 * Public Client Environment Configuration (Next.js `process.env.NEXT_PUBLIC_*`).
 *
 * IMPORTANT: Only literal `process.env.NEXT_PUBLIC_*` reads are inlined into the
 * browser bundle by Next.js. Never store private secrets, database passwords,
 * or server-only credentials in `NEXT_PUBLIC_*` variables.
 */

function readEnv(value: string | undefined, fallback: string): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return fallback;
}

export const appConfig = {
  appName: readEnv(process.env.NEXT_PUBLIC_APP_NAME, 'Lumen Eyewear'),
  appUrl: readEnv(process.env.NEXT_PUBLIC_APP_URL, 'http://localhost:3000'),
  supportEmail: readEnv(
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL,
    'support@lumeneyewear.example'
  ),
  supportPhone: readEnv(
    process.env.NEXT_PUBLIC_SUPPORT_PHONE,
    '+1 (800) 555-0199'
  ),
  demoAdminEmail: readEnv(
    process.env.NEXT_PUBLIC_DEMO_ADMIN_EMAIL,
    'admin@lumeneyewear.example'
  ),
  demoCustomerEmail: readEnv(
    process.env.NEXT_PUBLIC_DEMO_CUSTOMER_EMAIL,
    'jordan.taylor@example.com'
  ),
} as const;
