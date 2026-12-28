import type { Server as HttpServer } from 'node:http';
import { Server as SocketIoServer, type ServerOptions } from 'socket.io';
import type { SocketIoAdapterHandle } from './mongoAdapter';
import {
  clearSharedSocketIo,
  createSocketIoPublisherBridge,
  registerSharedSocketIo,
} from './socketBridge';

export const DEFAULT_SOCKET_IO_PATH = '/socket.io';
export const DEFAULT_SOCKET_IO_MAX_HTTP_BUFFER_SIZE = 16 * 1024; // 16 KB
export const DEFAULT_SOCKET_IO_PING_INTERVAL_MS = 25_000;
export const DEFAULT_SOCKET_IO_PING_TIMEOUT_MS = 20_000;

export interface CreateSocketIoServerOptions {
  path?: string;
  corsOrigins?: string[];
  adapterHandle?: SocketIoAdapterHandle;
  /** Skip registering on `globalThis.__lumenRealtimeBridge` (useful for isolated multi-instance tests). */
  skipGlobalRegistration?: boolean;
  /** Suppress connection/disconnection console logs in unit tests. */
  quiet?: boolean;
  serverOptions?: Partial<ServerOptions>;
}

export interface SocketIoRuntime {
  io: SocketIoServer;
  getActiveSocketCount(): number;
  setAdapterHandle(handle: SocketIoAdapterHandle): void;
  shutdown(): Promise<void>;
}

/**
 * Attaches a Socket.IO server to an existing Node.js `http.Server` with
 * conservative Cloud Run-ready settings and safe lifecycle management.
 *
 * Step 1 scope: connection establishment, clean disconnect, shared publisher
 * bridge, and adapter attachment hook. Authentication middleware and room
 * authorization are implemented in Step 2; feature migrations follow in Steps 3-7.
 */
export function createSocketIoServer(
  httpServer: HttpServer,
  options: CreateSocketIoServerOptions = {}
): SocketIoRuntime {
  const path = options.path ?? DEFAULT_SOCKET_IO_PATH;
  const corsOrigins = (options.corsOrigins ?? []).map((o) => o.trim()).filter(Boolean);
  let adapterHandle: SocketIoAdapterHandle | null = options.adapterHandle ?? null;

  const io = new SocketIoServer(httpServer, {
    path,
    serveClient: false,
    maxHttpBufferSize: DEFAULT_SOCKET_IO_MAX_HTTP_BUFFER_SIZE,
    pingInterval: DEFAULT_SOCKET_IO_PING_INTERVAL_MS,
    pingTimeout: DEFAULT_SOCKET_IO_PING_TIMEOUT_MS,
    transports: ['websocket', 'polling'],
    ...(corsOrigins.length > 0
      ? {
          cors: {
            origin: corsOrigins,
            credentials: true,
            methods: ['GET', 'POST'],
          },
        }
      : {}),
    ...options.serverOptions,
  });

  const publisher = createSocketIoPublisherBridge(io);

  const syncGlobalState = () => {
    if (options.skipGlobalRegistration) return;
    registerSharedSocketIo(io, {
      publisher,
      adapterType: adapterHandle?.type ?? 'memory',
      adapterCollectionName: adapterHandle?.collectionName,
    });
  };

  syncGlobalState();

  io.on('connection', (socket) => {
    if (!options.quiet) {
      console.log(`[realtime:socketio] client connected (active=${io.engine.clientsCount})`);
    }

    socket.on('disconnect', (reason) => {
      if (!options.quiet) {
        console.log(
          `[realtime:socketio] client disconnected (reason=${reason}, active=${io.engine.clientsCount})`
        );
      }
    });
  });

  let shutdownPromise: Promise<void> | null = null;

  return {
    io,
    getActiveSocketCount() {
      return io.engine.clientsCount;
    },
    setAdapterHandle(handle: SocketIoAdapterHandle) {
      adapterHandle = handle;
      syncGlobalState();
    },
    shutdown() {
      if (shutdownPromise) return shutdownPromise;

      shutdownPromise = (async () => {
        publisher.markClosed();
        if (!options.skipGlobalRegistration) {
          clearSharedSocketIo();
        }

        // Disconnect live sockets so `io.close()` resolves promptly on SIGTERM.
        io.disconnectSockets(true);

        if (adapterHandle) {
          try {
            await adapterHandle.close();
          } catch (error) {
            console.error(
              '[realtime:socketio] error closing adapter:',
              error instanceof Error ? error.message : 'unknown error'
            );
          }
          adapterHandle = null;
        }

        await new Promise<void>((resolve) => {
          io.close(() => resolve());
        });
      })();

      return shutdownPromise;
    },
  };
}
