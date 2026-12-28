'use client';

export interface SocketRoomAck {
  ok: boolean;
  room?: string;
  error?: string;
}

export interface SocketRoomClient {
  readonly connected: boolean;
  on(event: string, listener: (...args: any[]) => void): unknown;
  off(event: string, listener: (...args: any[]) => void): unknown;
  emit(event: string, ...args: any[]): unknown;
}

export interface SocketRoomJoinContext {
  room: string;
  isReconnect: boolean;
}

export interface SocketRoomDeniedContext {
  room: string;
  error?: string;
  isReconnect: boolean;
}

export interface AcquireSocketRoomOptions {
  onJoined?: (context: SocketRoomJoinContext) => void;
  onJoinDenied?: (context: SocketRoomDeniedContext) => void;
}

export interface SharedSocketRoomHandle {
  room: string;
  release: () => void;
}

interface RoomCallbacks {
  onJoined?: (context: SocketRoomJoinContext) => void;
  onJoinDenied?: (context: SocketRoomDeniedContext) => void;
}

interface RoomEntry {
  refCount: number;
  joined: boolean;
  hasJoinedOnce: boolean;
  sawDisconnect: boolean;
  joinInFlight: boolean;
  generation: number;
  listeners: Set<RoomCallbacks>;
  handleConnect: () => void;
  handleDisconnect: () => void;
}

const roomEntriesBySocket = new WeakMap<SocketRoomClient, Map<string, RoomEntry>>();

function getRoomsForSocket(socket: SocketRoomClient): Map<string, RoomEntry> {
  let rooms = roomEntriesBySocket.get(socket);
  if (!rooms) {
    rooms = new Map<string, RoomEntry>();
    roomEntriesBySocket.set(socket, rooms);
  }
  return rooms;
}

function requestRoomJoin(
  socket: SocketRoomClient,
  roomName: string,
  entry: RoomEntry
): void {
  if (!socket.connected || entry.joinInFlight || entry.refCount <= 0) {
    return;
  }

  entry.joinInFlight = true;
  const generation = ++entry.generation;

  try {
    socket.emit('room:join', roomName, (ack: SocketRoomAck | undefined) => {
      if (entry.generation !== generation || entry.refCount <= 0) {
        return;
      }
      entry.joinInFlight = false;

      const isReconnect = entry.hasJoinedOnce || entry.sawDisconnect;
      if (ack?.ok) {
        entry.joined = true;
        entry.hasJoinedOnce = true;
        const confirmedRoom = ack.room ?? roomName;
        for (const cb of Array.from(entry.listeners)) {
          cb.onJoined?.({ room: confirmedRoom, isReconnect });
        }
        return;
      }

      entry.joined = false;
      const error = typeof ack?.error === 'string' ? ack.error : undefined;
      for (const cb of Array.from(entry.listeners)) {
        cb.onJoinDenied?.({ room: roomName, error, isReconnect });
      }
    });
  } catch (error) {
    entry.joinInFlight = false;
    throw error;
  }
}

/**
 * Reference-counted Socket.IO room manager designed for reuse across admin
 * notifications, orders, and inventory subscriptions.
 *
 * - Emits `room:join` with server ACK on initial acquire (when connected).
 * - Automatically replays `room:join` on every reconnect `connect` event.
 * - Notifies consumers via `onJoined({ room, isReconnect })` strictly after
 *   server authorization confirms membership, enabling safe REST re-sync.
 * - Emits `room:leave` only when the last consumer releases the room.
 */
export function acquireSharedSocketRoom(
  socket: SocketRoomClient,
  roomName: string,
  options?: AcquireSocketRoomOptions
): SharedSocketRoomHandle {
  const rooms = getRoomsForSocket(socket);
  const callbacks: RoomCallbacks = {
    onJoined: options?.onJoined,
    onJoinDenied: options?.onJoinDenied,
  };

  let entry = rooms.get(roomName);
  const isNewEntry = !entry;

  if (!entry) {
    const newEntry: RoomEntry = {
      refCount: 0,
      joined: false,
      hasJoinedOnce: false,
      sawDisconnect: false,
      joinInFlight: false,
      generation: 0,
      listeners: new Set<RoomCallbacks>(),
      handleConnect: () => {
        if (newEntry.refCount <= 0) return;
        newEntry.joined = false;
        newEntry.joinInFlight = false;
        try {
          requestRoomJoin(socket, roomName, newEntry);
        } catch {
          newEntry.joinInFlight = false;
        }
      },
      handleDisconnect: () => {
        if (newEntry.refCount <= 0) return;
        newEntry.joined = false;
        newEntry.joinInFlight = false;
        newEntry.sawDisconnect = true;
        newEntry.generation += 1;
      },
    };
    entry = newEntry;
    rooms.set(roomName, entry);
    socket.on('connect', entry.handleConnect);
    socket.on('disconnect', entry.handleDisconnect);
  }

  entry.refCount += 1;
  entry.listeners.add(callbacks);

  const cleanupEntryIfEmpty = (target: RoomEntry) => {
    target.listeners.delete(callbacks);
    target.refCount = Math.max(0, target.refCount - 1);
    if (target.refCount === 0) {
      target.generation += 1;
      target.joined = false;
      target.joinInFlight = false;
      rooms.delete(roomName);
      socket.off('connect', target.handleConnect);
      socket.off('disconnect', target.handleDisconnect);
    }
  };

  try {
    if (entry.joined && socket.connected) {
      callbacks.onJoined?.({ room: roomName, isReconnect: false });
    } else if (socket.connected && !entry.joinInFlight) {
      requestRoomJoin(socket, roomName, entry);
    }
  } catch (error) {
    cleanupEntryIfEmpty(entry);
    if (isNewEntry && entry.refCount === 0) {
      // Listeners and map entry are already removed; surface error cleanly.
    }
    throw error;
  }

  let released = false;
  return {
    room: roomName,
    release: () => {
      if (released) return;
      released = true;
      const current = rooms.get(roomName);
      if (!current) return;

      const wasJoined = current.joined;
      cleanupEntryIfEmpty(current);

      if (current.refCount === 0 && wasJoined && socket.connected) {
        try {
          socket.emit('room:leave', roomName);
        } catch {
          // Best-effort leave on unmount.
        }
      }
    },
  };
}
