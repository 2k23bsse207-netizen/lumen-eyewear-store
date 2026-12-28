import { createHash } from 'node:crypto';
import type { Server as SocketIoServer } from 'socket.io';
import type {
  RealtimeAuthResult,
  RealtimePresenceChannelData,
  RealtimePublishResult,
  RealtimePublisher,
} from './types';

export type SocketIoAdapterKind = 'mongo' | 'memory';

export interface SharedRealtimeBridgeState {
  io: SocketIoServer | null;
  publisher: RealtimePublisher | null;
  adapterType: SocketIoAdapterKind;
  adapterCollectionName?: string;
}

declare global {
  var __lumenRealtimeBridge: SharedRealtimeBridgeState | undefined;
}

const CHANNEL_NAME_REGEX = /^[A-Za-z0-9_\-=@,.;]{1,200}$/;
const EVENT_NAME_REGEX = /^[A-Za-z0-9_.:-]{1,100}$/;

function ensureBridgeState(): SharedRealtimeBridgeState {
  if (!globalThis.__lumenRealtimeBridge) {
    globalThis.__lumenRealtimeBridge = {
      io: null,
      publisher: null,
      adapterType: 'memory',
    };
  }
  return globalThis.__lumenRealtimeBridge;
}

function scrubMessage(error: unknown): string {
  const raw =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message.trim()
      : error instanceof Error
      ? error.message.trim()
      : 'Socket.IO publish failed.';
  return raw.slice(0, 200) || 'Socket.IO publish failed.';
}

export interface SocketIoPublisherBridge extends RealtimePublisher {
  markClosed(): void;
}

/**
 * Thin `RealtimePublisher` bridge backed by the live Socket.IO server instance.
 * Reuses the existing `RealtimePublisher` contract without duplicating
 * business logic or modifying the Pusher adapter.
 *
 * Room-join authorization is implemented in Step 2 (Socket.IO auth middleware).
 */
export function createSocketIoPublisherBridge(
  io: SocketIoServer
): SocketIoPublisherBridge {
  let closed = false;

  const markClosed = () => {
    closed = true;
  };
  const httpServer = (io as SocketIoServer & { httpServer?: { once?: (ev: string, cb: () => void) => void } }).httpServer;
  httpServer?.once?.('close', markClosed);

  return {
    providerName: 'socketio',
    markClosed,
    get isConfigured() {
      return !closed && Boolean(io.engine);
    },
    async publish(
      channel: string,
      event: string,
      data: unknown
    ): Promise<RealtimePublishResult> {
      if (closed) {
        return { ok: false, skipped: true, provider: 'socketio' };
      }

      if (!CHANNEL_NAME_REGEX.test(channel) || !EVENT_NAME_REGEX.test(event)) {
        return {
          ok: false,
          provider: 'socketio',
          error: 'Invalid realtime channel or event name.',
        };
      }

      try {
        io.to(channel).emit(event, data);
        return { ok: true, provider: 'socketio' };
      } catch (error) {
        const safeError = scrubMessage(error);
        console.error(`[realtime:socketio] publish failed (${channel}/${event}): ${safeError}`);
        return { ok: false, provider: 'socketio', error: safeError };
      }
    },
    authorizeChannel(
      _socketId: string,
      _channelName: string,
      _presenceData?: RealtimePresenceChannelData
    ): RealtimeAuthResult {
      throw new Error(
        'Socket.IO uses room-join authorization middleware (Step 2), not HTTP authorizeChannel.'
      );
    },
  };
}

/**
 * Registers the active Socket.IO server and `RealtimePublisher` bridge on
 * `globalThis` so Next.js API routes and the custom HTTP server always resolve
 * the exact same server instance across separate module graphs.
 */
export function registerSharedSocketIo(
  io: SocketIoServer,
  options?: {
    publisher?: RealtimePublisher;
    adapterType?: SocketIoAdapterKind;
    adapterCollectionName?: string;
  }
): SharedRealtimeBridgeState {
  const state = ensureBridgeState();
  state.io = io;
  state.publisher = options?.publisher ?? createSocketIoPublisherBridge(io);
  state.adapterType = options?.adapterType ?? 'memory';
  state.adapterCollectionName = options?.adapterCollectionName;
  return state;
}

export function clearSharedSocketIo(): void {
  const state = ensureBridgeState();
  state.io = null;
  state.publisher = null;
  state.adapterType = 'memory';
  state.adapterCollectionName = undefined;
}

export function getSharedSocketIoServer(): SocketIoServer | null {
  return globalThis.__lumenRealtimeBridge?.io ?? null;
}

export function getSharedSocketIoPublisher(): RealtimePublisher | null {
  return globalThis.__lumenRealtimeBridge?.publisher ?? null;
}

export function getSharedRealtimeBridgeState(): Readonly<SharedRealtimeBridgeState> {
  const state = ensureBridgeState();
  return { ...state };
}

const OBJECT_ID_HEX_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Server-only internal control room prefix. Clients are strictly forbidden
 * from joining or leaving any room starting with `__`.
 */
export const INTERNAL_CONTROL_ROOM_PREFIX = '__';

/**
 * Hashes opaque session tokens with SHA-256 so raw session identifiers are
 * never placed in Socket.IO room names, adapter payloads, or logs.
 */
export function getSocketSessionControlRoom(sessionId: string): string {
  const digest = createHash('sha256')
    .update(`lumen-socket-session:${sessionId}`)
    .digest('hex')
    .slice(0, 32);
  return `${INTERNAL_CONTROL_ROOM_PREFIX}session:${digest}`;
}

export function getSocketUserControlRoom(userId: string): string | null {
  const trimmed = userId.trim();
  if (!OBJECT_ID_HEX_REGEX.test(trimmed)) return null;
  return `${INTERNAL_CONTROL_ROOM_PREFIX}user:${trimmed}`;
}

/**
 * Immediately disconnects every live socket authenticated with `sessionId`
 * across all Cloud Run instances (via the attached Socket.IO adapter).
 * Best-effort: safe no-op when Socket.IO is inactive and never throws.
 */
export function disconnectSocketsForSession(sessionId: string): void {
  try {
    const io = getSharedSocketIoServer();
    if (!io || !sessionId || typeof sessionId !== 'string') return;
    const room = getSocketSessionControlRoom(sessionId);
    io.in(room).disconnectSockets(true);
  } catch {
    // Session revocation in MongoDB already succeeded; never fail auth/logout flows.
  }
}

/**
 * Immediately disconnects every live socket belonging to `userId` across all
 * Cloud Run instances (password change, account deactivation/suspension, etc.).
 * Best-effort: safe no-op when Socket.IO is inactive and never throws.
 */
export function disconnectSocketsForUser(userId: string): void {
  try {
    const io = getSharedSocketIoServer();
    if (!io || !userId || typeof userId !== 'string') return;
    const room = getSocketUserControlRoom(userId);
    if (!room) return;
    io.in(room).disconnectSockets(true);
  } catch {
    // Session revocation in MongoDB already succeeded; never fail auth/account flows.
  }
}
