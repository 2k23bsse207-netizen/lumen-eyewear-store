import {
  NoOpRealtimePublisher,
  REALTIME_PROVIDER_UNCONFIGURED_MESSAGE,
  scrubRealtimeError,
  type RealtimePublisher,
  type RealtimePublishResult,
} from '@/lib/realtime/types';

let explicitPublisher: RealtimePublisher | null = null;
let autoResolvedPublisher: RealtimePublisher | null = null;
let warnedPartialConfig = false;

/**
 * Registers an explicit `RealtimePublisher` (useful for tests or alternate
 * providers). Returns the previously active publisher.
 */
export function setRealtimePublisher(
  publisher: RealtimePublisher
): RealtimePublisher {
  const previous =
    explicitPublisher ?? autoResolvedPublisher ?? new NoOpRealtimePublisher();
  explicitPublisher = publisher;
  return previous;
}

/**
 * Clears any registered or cached auto-resolved publisher so the next call
 * re-reads server environment variables.
 */
export function resetRealtimePublisher(): void {
  explicitPublisher = null;
  autoResolvedPublisher = null;
  warnedPartialConfig = false;
}

/**
 * Resolves the server real-time publisher from environment variables.
 * Never throws: returns `NoOpRealtimePublisher` when unconfigured or partially
 * configured so existing storefront and admin flows keep working unaffected.
 */
export function resolveDefaultRealtimePublisher(
  env: Record<string, string | undefined> = process.env
): RealtimePublisher {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const {
      buildPusherMissingMessage,
      getPusherConfig,
      PusherRealtimePublisher,
    } = require('./pusher') as typeof import('./pusher');

    const cfg = getPusherConfig(env);
    if (cfg.configured) {
      return new PusherRealtimePublisher({ credentials: cfg.credentials });
    }

    if (cfg.partial) {
      const message = buildPusherMissingMessage(cfg.missing, cfg.invalidCluster);
      if (!warnedPartialConfig) {
        warnedPartialConfig = true;
        console.warn(`[realtime] ${message}`);
      }
      return new NoOpRealtimePublisher(message);
    }
  } catch {
    return new NoOpRealtimePublisher(
      'Pusher server SDK could not be loaded. Ensure the pusher package is installed.'
    );
  }

  return new NoOpRealtimePublisher(REALTIME_PROVIDER_UNCONFIGURED_MESSAGE);
}

/**
 * Returns the active publisher. Auto-resolves from server env vars inside a
 * Node.js runtime (`NEXT_RUNTIME === 'nodejs'`), staying a safe no-op in tests
 * and edge runtimes unless explicitly configured.
 */
export function getRealtimePublisher(): RealtimePublisher {
  if (explicitPublisher) return explicitPublisher;
  if (autoResolvedPublisher) return autoResolvedPublisher;

  if (process.env.NEXT_RUNTIME === 'nodejs') {
    autoResolvedPublisher = resolveDefaultRealtimePublisher(process.env);
    return autoResolvedPublisher;
  }

  return new NoOpRealtimePublisher(REALTIME_PROVIDER_UNCONFIGURED_MESSAGE);
}

/**
 * Best-effort publish helper. Guaranteed never to throw so authoritative
 * MongoDB writes are never rolled back or failed by real-time outages.
 */
export async function publishRealtimeEvent(
  channel: string,
  event: string,
  data: unknown,
  publisher: RealtimePublisher = getRealtimePublisher()
): Promise<RealtimePublishResult> {
  if (!publisher.isConfigured) {
    return {
      ok: false,
      skipped: true,
      provider: publisher.providerName,
    };
  }

  try {
    return await publisher.publish(channel, event, data);
  } catch (error) {
    const safeError = scrubRealtimeError(error);
    console.error(`[realtime] publish failed (${channel}/${event}): ${safeError}`);
    return {
      ok: false,
      provider: publisher.providerName,
      error: safeError,
    };
  }
}
