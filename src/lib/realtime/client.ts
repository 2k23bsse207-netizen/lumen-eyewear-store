'use client';

import PusherClient from 'pusher-js';

export interface PublicPusherConfig {
  key: string;
  cluster: string;
}

const CLUSTER_REGEX = /^[a-z0-9-]{2,24}$/;

/**
 * Reads strictly public browser-safe Pusher settings (`NEXT_PUBLIC_*`).
 * Server secrets are never referenced or bundled on the client.
 */
export function getPublicPusherConfig(): PublicPusherConfig | null {
  const key = process.env.NEXT_PUBLIC_PUSHER_KEY?.trim() ?? '';
  const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER?.trim().toLowerCase() ?? '';
  if (!key || !cluster || !CLUSTER_REGEX.test(cluster)) {
    return null;
  }
  return { key, cluster };
}

export function isRealtimeClientConfigured(): boolean {
  return getPublicPusherConfig() !== null;
}

let singletonClient: PusherClient | null = null;

/**
 * Creates or returns the singleton browser Pusher client wired to Lumen's
 * session-authenticated `/api/realtime/auth` endpoint. Returns `null` when
 * public Pusher env vars are not configured.
 */
export function getRealtimeClient(): PusherClient | null {
  if (typeof window === 'undefined') return null;
  if (singletonClient) return singletonClient;

  const config = getPublicPusherConfig();
  if (!config) return null;

  singletonClient = new PusherClient(config.key, {
    cluster: config.cluster,
    forceTLS: true,
    channelAuthorization: {
      endpoint: '/api/realtime/auth',
      transport: 'ajax',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
      },
    },
  });

  return singletonClient;
}

export function disconnectRealtimeClient(): void {
  if (!singletonClient) return;
  try {
    singletonClient.disconnect();
  } finally {
    singletonClient = null;
  }
}
