/**
 * Pure route-classification helpers used by root providers to avoid firing
 * storefront-only network requests (catalog, cart, orders, favorites) on
 * admin portal or authentication-only pages.
 */

const AUTH_ONLY_PREFIXES = ['/login', '/register', '/forgot-password'] as const;

function normalizePathname(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const trimmed = pathname.trim();
  if (!trimmed) return null;
  const withoutQuery = trimmed.split(/[?#]/, 1)[0] ?? trimmed;
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery;
}

export function isAdminPathname(pathname: string | null | undefined): boolean {
  const normalized = normalizePathname(pathname);
  if (!normalized) return false;
  return normalized === '/admin' || normalized.startsWith('/admin/');
}

export function isAuthOnlyPathname(pathname: string | null | undefined): boolean {
  const normalized = normalizePathname(pathname);
  if (!normalized) return false;
  return AUTH_ONLY_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

/**
 * Returns `true` only on routes that actually need storefront catalog, cart,
 * wishlist, and order data. Fails closed (`false`) on unknown pathnames or
 * during SSR when no pathname is available.
 */
export function shouldLoadStorefrontData(
  pathname: string | null | undefined
): boolean {
  const normalized = normalizePathname(pathname);
  if (!normalized) return false;
  return !isAdminPathname(normalized) && !isAuthOnlyPathname(normalized);
}
