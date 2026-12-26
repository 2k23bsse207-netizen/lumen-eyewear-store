import mongoose, { type Model, type Mongoose, type Schema } from 'mongoose';
import { assertServerRuntime, getServerEnv } from '@/config/serverEnv';

interface MongooseCache {
  conn: Mongoose | null;
  promise: Promise<void> | null;
}

declare global {
  var __lumenMongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = globalThis.__lumenMongooseCache ?? {
  conn: null,
  promise: null,
};

globalThis.__lumenMongooseCache = cached;

export class DatabaseConnectionError extends Error {
  constructor(message = 'Unable to connect to MongoDB database.') {
    super(message);
    this.name = 'DatabaseConnectionError';
  }
}

/**
 * Establishes or reuses a cached Mongoose connection across Next.js
 * hot reloads and route handler invocations.
 *
 * Intentionally resolves to `void` (including the cached promise itself) so
 * awaiting it inside Server Components cannot serialize Mongoose internals or
 * connection strings into Next.js dev-mode Flight debug streams.
 */
export async function connectToDatabase(): Promise<void> {
  assertServerRuntime();

  if (cached.conn && cached.conn.connection.readyState === 1) {
    return;
  }

  const { MONGODB_URI } = getServerEnv();

  if (!cached.promise) {
    mongoose.set('strictQuery', true);

    cached.promise = mongoose
      .connect(MONGODB_URI, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 5000,
        maxPoolSize: 10,
      })
      .then((instance) => {
        cached.conn = instance;
        console.log(
          `[db] MongoDB connected successfully to ${instance.connection.host}/${instance.connection.name}`
        );
      })
      .catch((error) => {
        console.error(
          '[db] MongoDB connection failed:',
          error instanceof Error ? error.message : error
        );
        cached.promise = null;
        cached.conn = null;
        throw new DatabaseConnectionError(
          'Failed to establish a connection to MongoDB.'
        );
      });
  }

  try {
    await cached.promise;
  } catch (error) {
    cached.promise = null;
    cached.conn = null;
    if (error instanceof DatabaseConnectionError) {
      throw error;
    }
    throw new DatabaseConnectionError(
      'Failed to establish a connection to MongoDB.'
    );
  }
}

export async function pingDatabase(): Promise<boolean> {
  assertServerRuntime();
  const conn = cached.conn;
  if (!conn || conn.connection.readyState !== 1) return false;
  if (conn.connection.db) {
    await conn.connection.db.admin().ping();
  }
  return true;
}

export function getMongooseReadyState(): number {
  assertServerRuntime();
  return cached.conn?.connection.readyState ?? mongoose.connection.readyState;
}

/**
 * Reuses an already-compiled Mongoose model during Next.js hot reloads
 * so OverwriteModelError cannot occur.
 */
export function getOrCreateModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T> | undefined) ?? mongoose.model<T>(name, schema);
}

export { mongoose };

