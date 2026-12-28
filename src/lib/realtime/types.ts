import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ApiError } from '@/lib/api/response';

export const ADMIN_OPS_CHANNEL = 'private-admin-ops' as const;
export const INVENTORY_UPDATES_CHANNEL = 'inventory-updates' as const;
export const PRESENCE_STOREFRONT_CHANNEL = 'presence-storefront' as const;

export const USER_CHANNEL_PREFIX = 'private-user-' as const;
export const ORDER_CHANNEL_PREFIX = 'private-order-' as const;

export const REALTIME_PROVIDER_UNCONFIGURED_MESSAGE =
  'Real-time updates are not configured on the server.';

const SOCKET_ID_REGEX = /^\d{1,20}\.\d{1,20}$/;
const CHANNEL_NAME_REGEX = /^[A-Za-z0-9_\-=@,.;]{1,200}$/;
const EVENT_NAME_REGEX = /^[A-Za-z0-9_.:-]{1,100}$/;
const OBJECT_ID_HEX_REGEX = /^[0-9a-fA-F]{24}$/;

export const realtimeAuthRequestSchema = z
  .object({
    socket_id: z
      .string({ message: 'Valid socket_id is required.' })
      .trim()
      .regex(SOCKET_ID_REGEX, 'Invalid socket_id format.'),
    channel_name: z
      .string({ message: 'Valid channel_name is required.' })
      .trim()
      .regex(CHANNEL_NAME_REGEX, 'Invalid channel_name format.'),
  })
  .strict();

export type RealtimeAuthRequestInput = z.infer<typeof realtimeAuthRequestSchema>;

export interface RealtimePresenceChannelData {
  user_id: string;
  user_info?: Record<string, string | number | boolean | null>;
}

export interface RealtimeAuthResult {
  auth: string;
  channel_data?: string;
}

export interface RealtimePublishResult {
  ok: boolean;
  skipped?: boolean;
  provider: string;
  error?: string;
}

/**
 * Provider-independent real-time pub/sub boundary (mirrors MediaStorageProvider).
 * Concrete adapters (Pusher, Ably, etc.) implement this interface so routes and
 * services never couple directly to a vendor SDK.
 */
export interface RealtimePublisher {
  readonly providerName: string;
  readonly isConfigured: boolean;
  publish(
    channel: string,
    event: string,
    data: unknown
  ): Promise<RealtimePublishResult>;
  authorizeChannel(
    socketId: string,
    channelName: string,
    presenceData?: RealtimePresenceChannelData
  ): RealtimeAuthResult;
}

export class NoOpRealtimePublisher implements RealtimePublisher {
  readonly providerName = 'unconfigured';
  readonly isConfigured = false;
  readonly message: string;

  constructor(message: string = REALTIME_PROVIDER_UNCONFIGURED_MESSAGE) {
    this.message = message;
  }

  async publish(
    _channel: string,
    _event: string,
    _data: unknown
  ): Promise<RealtimePublishResult> {
    return {
      ok: false,
      skipped: true,
      provider: this.providerName,
    };
  }

  authorizeChannel(): RealtimeAuthResult {
    throw new ApiError(this.message, 503);
  }
}

export function getUserChannelName(userId: string): string {
  const trimmed = userId.trim();
  if (!OBJECT_ID_HEX_REGEX.test(trimmed)) {
    throw new Error('Invalid user id for private realtime channel.');
  }
  return `${USER_CHANNEL_PREFIX}${trimmed}`;
}

export function getOrderChannelName(orderNumber: string): string {
  const normalized = orderNumber.replace(/^#/, '').trim().toUpperCase();
  return `${ORDER_CHANNEL_PREFIX}${normalized}`;
}

export function isValidObjectIdHex(value: string): boolean {
  return OBJECT_ID_HEX_REGEX.test(value);
}

export function isValidEventName(value: string): boolean {
  return EVENT_NAME_REGEX.test(value);
}

export function isValidChannelName(value: string): boolean {
  return CHANNEL_NAME_REGEX.test(value);
}

/**
 * Derives an irreversible, non-PII presence identifier from the verified
 * `lumen_guest_scope` identifier. Never exposes user IDs, emails, names, or IPs.
 */
export function deriveAnonymousPresenceId(guestScopeId: string): string {
  const digest = createHash('sha256')
    .update(`lumen-presence:${guestScopeId}`)
    .digest('hex')
    .slice(0, 32);
  return `visitor_${digest}`;
}

/**
 * Strips any accidental secret echoing before logging or returning diagnostics.
 */
export function scrubRealtimeError(error: unknown, secret?: string): string {
  const raw =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message.trim()
      : error instanceof Error
      ? error.message.trim()
      : 'Real-time publish failed.';
  const cleaned = secret ? raw.replaceAll(secret, '[redacted]') : raw;
  return cleaned.slice(0, 200) || 'Real-time publish failed.';
}
