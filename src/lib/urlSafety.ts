/**
 * Validates user- or storage-supplied image URLs so unsafe schemes
 * (e.g., `javascript:`, `vbscript:`, or `data:text/html`) cannot reach `<img src>`.
 */
export function sanitizeImageUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Allow safe root-relative asset paths (disallow protocol-relative `//`)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return undefined;
  } catch {
    return undefined;
  }
}
