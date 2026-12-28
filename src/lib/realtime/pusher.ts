import Pusher from 'pusher';
import { ApiError } from '@/lib/api/response';
import {
  isValidChannelName,
  isValidEventName,
  REALTIME_PROVIDER_UNCONFIGURED_MESSAGE,
  scrubRealtimeError,
  type RealtimeAuthResult,
  type RealtimePresenceChannelData,
  type RealtimePublisher,
  type RealtimePublishResult,
} from '@/lib/realtime/types';

export const PUSHER_REQUIRED_ENV_VARS = [
  'PUSHER_APP_ID',
  'PUSHER_KEY',
  'PUSHER_SECRET',
  'PUSHER_CLUSTER',
] as const;

const CLUSTER_REGEX = /^[a-z0-9-]{2,24}$/;

export interface PusherCredentials {
  appId: string;
  key: string;
  secret: string;
  cluster: string;
}

export type PusherConfigResult =
  | {
      configured: true;
      credentials: PusherCredentials;
    }
  | {
      configured: false;
      missing: string[];
      invalidCluster: boolean;
      partial: boolean;
    };

/**
 * Minimal subset of the official Pusher server SDK used by this adapter so
 * unit tests can inject a fake client without making network requests.
 */
export interface PusherServerClientLike {
  trigger(channel: string | string[], event: string, data: unknown): Promise<unknown>;
  authorizeChannel(
    socketId: string,
    channelName: string,
    presenceData?: RealtimePresenceChannelData
  ): RealtimeAuthResult;
}

export function getPusherConfig(
  env: Record<string, string | undefined> = process.env
): PusherConfigResult {
  const appId = env.PUSHER_APP_ID?.trim() ?? '';
  const key = env.PUSHER_KEY?.trim() ?? '';
  const secret = env.PUSHER_SECRET?.trim() ?? '';
  const cluster = env.PUSHER_CLUSTER?.trim().toLowerCase() ?? '';

  const missing: string[] = [];
  if (!appId) missing.push('PUSHER_APP_ID');
  if (!key) missing.push('PUSHER_KEY');
  if (!secret) missing.push('PUSHER_SECRET');
  if (!cluster) missing.push('PUSHER_CLUSTER');

  const invalidCluster = Boolean(cluster) && !CLUSTER_REGEX.test(cluster);

  if (missing.length === 0 && !invalidCluster) {
    return {
      configured: true,
      credentials: { appId, key, secret, cluster },
    };
  }

  return {
    configured: false,
    missing,
    invalidCluster,
    partial: missing.length < PUSHER_REQUIRED_ENV_VARS.length || invalidCluster,
  };
}

export function buildPusherMissingMessage(
  missing: ReadonlyArray<string>,
  invalidCluster = false
): string {
  if (invalidCluster) {
    return 'Real-time updates are misconfigured: PUSHER_CLUSTER must be a valid cluster slug (e.g. ap1, us2, eu).';
  }
  if (missing.length === 0 || missing.length === PUSHER_REQUIRED_ENV_VARS.length) {
    return REALTIME_PROVIDER_UNCONFIGURED_MESSAGE;
  }
  return `Real-time updates are partially configured. Missing server environment variable${
    missing.length === 1 ? '' : 's'
  }: ${missing.join(', ')}.`;
}

/**
 * Server-side Pusher Channels adapter implementing `RealtimePublisher`.
 * Secrets are read strictly from server environment variables and never exposed
 * to client bundles or API responses. `publish` is best-effort and never throws.
 */
export class PusherRealtimePublisher implements RealtimePublisher {
  readonly providerName = 'pusher';
  readonly isConfigured: boolean;

  private readonly credentials: PusherCredentials | null;
  private readonly missingVars: string[];
  private readonly invalidCluster: boolean;
  private readonly client: PusherServerClientLike | null;

  constructor(
    options: {
      credentials?: PusherCredentials | null;
      env?: Record<string, string | undefined>;
      client?: PusherServerClientLike;
    } = {}
  ) {
    if (options.credentials) {
      this.credentials = options.credentials;
      this.missingVars = [];
      this.invalidCluster = false;
      this.isConfigured = true;
    } else if (options.credentials === null) {
      this.credentials = null;
      this.missingVars = [...PUSHER_REQUIRED_ENV_VARS];
      this.invalidCluster = false;
      this.isConfigured = false;
    } else {
      const cfg = getPusherConfig(options.env);
      if (cfg.configured) {
        this.credentials = cfg.credentials;
        this.missingVars = [];
        this.invalidCluster = false;
        this.isConfigured = true;
      } else {
        this.credentials = null;
        this.missingVars = cfg.missing;
        this.invalidCluster = cfg.invalidCluster;
        this.isConfigured = false;
      }
    }

    if (options.client) {
      this.client = options.client;
    } else if (this.credentials) {
      this.client = new Pusher({
        appId: this.credentials.appId,
        key: this.credentials.key,
        secret: this.credentials.secret,
        cluster: this.credentials.cluster,
        useTLS: true,
      }) as unknown as PusherServerClientLike;
    } else {
      this.client = null;
    }
  }

  async publish(
    channel: string,
    event: string,
    data: unknown
  ): Promise<RealtimePublishResult> {
    if (!this.isConfigured || !this.client) {
      return {
        ok: false,
        skipped: true,
        provider: this.providerName,
      };
    }

    if (!isValidChannelName(channel) || !isValidEventName(event)) {
      return {
        ok: false,
        provider: this.providerName,
        error: 'Invalid realtime channel or event name.',
      };
    }

    try {
      await this.client.trigger(channel, event, data);
      return {
        ok: true,
        provider: this.providerName,
      };
    } catch (error) {
      const safeError = scrubRealtimeError(error, this.credentials?.secret);
      console.error(`[realtime:pusher] publish failed (${channel}/${event}): ${safeError}`);
      return {
        ok: false,
        provider: this.providerName,
        error: safeError,
      };
    }
  }

  authorizeChannel(
    socketId: string,
    channelName: string,
    presenceData?: RealtimePresenceChannelData
  ): RealtimeAuthResult {
    if (!this.isConfigured || !this.client) {
      throw new ApiError(
        buildPusherMissingMessage(this.missingVars, this.invalidCluster),
        503
      );
    }

    const auth = this.client.authorizeChannel(socketId, channelName, presenceData);
    return auth.channel_data
      ? { auth: auth.auth, channel_data: auth.channel_data }
      : { auth: auth.auth };
  }
}
