import http from 'node:http';
import mongoose, { type Mongoose } from 'mongoose';
import next from 'next';
import { attachMongoAdapter } from './src/lib/realtime/mongoAdapter';
import {
  attachSocketAuth,
  createFailClosedSocketAuthDeps,
  createMongoSocketAuthDeps,
} from './src/lib/realtime/socketAuth';
import { createSocketIoServer } from './src/lib/realtime/socketServer';

interface MongooseCache {
  conn: Mongoose | null;
  promise: Promise<void> | null;
}

declare global {
  var __lumenMongooseCache: MongooseCache | undefined;
}

const DEFAULT_PORT = 3000;
const DEFAULT_HOSTNAME = '0.0.0.0';
const SHUTDOWN_TIMEOUT_MS = 10_000;

function parseCorsOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  const origins: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === '*') continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origins.push(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries.
    }
  }
  return Array.from(new Set(origins));
}

function scrubStartupError(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : 'Unknown error';
  return message.replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, '[redacted-mongo-uri]').slice(0, 240);
}

/**
 * Connects or reuses the exact same `globalThis.__lumenMongooseCache` instance
 * used by `src/lib/db/mongoose.ts` so Next.js API routes and Socket.IO's
 * MongoDB adapter share ONE MongoDB connection pool.
 */
async function ensureSharedMongooseConnection(): Promise<Mongoose | null> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    console.warn(
      '[server] MONGODB_URI is not set; starting Socket.IO without @socket.io/mongo-adapter (single-instance mode).'
    );
    return null;
  }

  const cached: MongooseCache = globalThis.__lumenMongooseCache ?? {
    conn: null,
    promise: null,
  };
  globalThis.__lumenMongooseCache = cached;

  if (cached.conn && cached.conn.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    mongoose.set('strictQuery', true);
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 5000,
        maxPoolSize: 10,
      })
      .then((instance) => {
        cached.conn = instance;
        console.log(
          `[db] shared MongoDB connection established (${instance.connection.host}/${instance.connection.name})`
        );
      })
      .catch((error) => {
        cached.promise = null;
        cached.conn = null;
        throw error;
      });
  }

  await cached.promise;
  return cached.conn;
}

async function startServer(): Promise<void> {
  const dev = process.env.NODE_ENV !== 'production';
  const hostname = process.env.HOSTNAME?.trim() || DEFAULT_HOSTNAME;
  const parsedPort = Number.parseInt(process.env.PORT ?? '', 10);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : DEFAULT_PORT;

  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();

  await app.prepare();

  const httpServer = http.createServer((req, res) => {
    void handle(req, res);
  });

  const socketRuntime = createSocketIoServer(httpServer, {
    corsOrigins: parseCorsOrigins(process.env.CORS_ALLOWED_ORIGINS),
  });

  let authDeps = createFailClosedSocketAuthDeps(process.env);
  const mongoAdapterDisabled = process.env.SOCKET_IO_DISABLE_MONGO_ADAPTER === '1';
  try {
    const mongooseInstance = await ensureSharedMongooseConnection();
    if (mongooseInstance) {
      authDeps = createMongoSocketAuthDeps(mongooseInstance, process.env);
      const db = mongooseInstance.connection.db;
      if (!mongoAdapterDisabled && db) {
        const adapterHandle = await attachMongoAdapter(socketRuntime.io, db, {
          collectionName: process.env.SOCKET_IO_MONGO_COLLECTION?.trim() || undefined,
        });
        socketRuntime.setAdapterHandle(adapterHandle);
        console.log(
          `[realtime:socketio] MongoDB adapter attached (collection=${adapterHandle.collectionName})`
        );
      } else if (mongoAdapterDisabled) {
        console.log('[realtime:socketio] MongoDB adapter disabled via SOCKET_IO_DISABLE_MONGO_ADAPTER=1');
      }
    }
  } catch (error) {
    console.warn(
      `[realtime:socketio] MongoDB initialization warning; using fail-closed auth & single-instance mode (${scrubStartupError(
        error
      )})`
    );
  }

  attachSocketAuth(socketRuntime.io, authDeps);

  let shuttingDown = false;

  const gracefulShutdown = async (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] received ${signal}; starting graceful shutdown...`);

    const forceExitTimer = setTimeout(() => {
      console.error('[server] graceful shutdown timed out; forcing exit.');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExitTimer.unref();

    try {
      await socketRuntime.shutdown();

      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });

      const cached = globalThis.__lumenMongooseCache;
      if (cached?.conn && cached.conn.connection.readyState !== 0) {
        await cached.conn.connection.close();
        cached.conn = null;
        cached.promise = null;
      }

      clearTimeout(forceExitTimer);
      console.log('[server] graceful shutdown complete.');
      process.exit(0);
    } catch (error) {
      clearTimeout(forceExitTimer);
      console.error(`[server] shutdown error: ${scrubStartupError(error)}`);
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => {
    void gracefulShutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void gracefulShutdown('SIGINT');
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, hostname, () => resolve());
  });

  console.log(
    `[server] Lumen Eyewear listening on http://${hostname}:${port} (mode=${
      dev ? 'development' : 'production'
    }, socket.io=/socket.io)`
  );
}

startServer().catch((error) => {
  console.error(`[server] failed to start: ${scrubStartupError(error)}`);
  process.exit(1);
});
