'use client';

import { io, type Socket } from 'socket.io-client';

export const SOCKET_IO_PATH = '/socket.io' as const;

let singletonSocket: Socket | null = null;

/**
 * Creates or returns the singleton browser Socket.IO client connected to the
 * same-origin custom HTTP server. HttpOnly `lumen_session` and signed
 * `lumen_guest_scope` cookies are sent automatically via `withCredentials`.
 *
 * No user IDs, roles, admin flags, or secrets are ever sent from the client.
 */
export function getSocketIoClient(): Socket | null {
  if (typeof window === 'undefined') return null;
  if (singletonSocket) return singletonSocket;

  singletonSocket = io({
    path: SOCKET_IO_PATH,
    withCredentials: true,
    transports: ['websocket'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15_000,
  });

  return singletonSocket;
}

export function disconnectSocketIoClient(): void {
  if (!singletonSocket) return;
  const socket = singletonSocket;
  singletonSocket = null;
  try {
    socket.removeAllListeners();
    socket.disconnect();
  } catch {
    // Best-effort client cleanup.
  }
}
