import { createAdapter, type MongoAdapterOptions } from '@socket.io/mongo-adapter';
import type { Collection, Db } from 'mongodb';
import type { Server as SocketIoServer } from 'socket.io';
import type { SocketIoAdapterKind } from './socketBridge';

export const DEFAULT_SOCKET_IO_COLLECTION = 'socket_io_adapter_events';
export const DEFAULT_SOCKET_IO_CAPPED_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface SocketIoAdapterHandle {
  readonly type: SocketIoAdapterKind;
  readonly collectionName?: string;
  close(): Promise<void>;
}

export interface MongoAdapterAttachOptions {
  collectionName?: string;
  cappedSizeBytes?: number;
  adapterOptions?: Partial<MongoAdapterOptions>;
}

function isNamespaceExistsError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  const codeName = (error as { codeName?: unknown }).codeName;
  return code === 48 || codeName === 'NamespaceExists';
}

/**
 * Ensures a capped MongoDB collection exists for `@socket.io/mongo-adapter`
 * without creating a second MongoDB connection. Safe across concurrent Cloud Run
 * cold starts (ignores `NamespaceExists` races).
 */
export async function ensureCappedCollection(
  db: Pick<Db, 'createCollection' | 'collection'>,
  collectionName: string = DEFAULT_SOCKET_IO_COLLECTION,
  cappedSizeBytes: number = DEFAULT_SOCKET_IO_CAPPED_SIZE_BYTES
): Promise<Collection> {
  try {
    return await db.createCollection(collectionName, {
      capped: true,
      size: cappedSizeBytes,
    });
  } catch (error) {
    if (isNamespaceExistsError(error)) {
      return db.collection(collectionName);
    }
    throw error;
  }
}

/**
 * Attaches `@socket.io/mongo-adapter` to a Socket.IO server using an existing
 * MongoDB `Db` handle (e.g., `mongoose.connection.db`). Kept behind the
 * replaceable `SocketIoAdapterHandle` boundary so Redis can be substituted
 * later if change-stream throughput ever becomes a bottleneck.
 */
export async function attachMongoAdapter(
  io: SocketIoServer,
  db: Pick<Db, 'createCollection' | 'collection'>,
  options: MongoAdapterAttachOptions = {}
): Promise<SocketIoAdapterHandle> {
  const collectionName = options.collectionName?.trim() || DEFAULT_SOCKET_IO_COLLECTION;
  const cappedSizeBytes = options.cappedSizeBytes ?? DEFAULT_SOCKET_IO_CAPPED_SIZE_BYTES;

  const collection = await ensureCappedCollection(db, collectionName, cappedSizeBytes);
  return attachMongoAdapterWithCollection(io, collection, {
    collectionName,
    adapterOptions: options.adapterOptions,
  });
}

/**
 * Lower-level attachment helper useful for tests or pre-resolved collections.
 */
export function attachMongoAdapterWithCollection(
  io: SocketIoServer,
  collection: Collection,
  options: {
    collectionName?: string;
    adapterOptions?: Partial<MongoAdapterOptions>;
  } = {}
): SocketIoAdapterHandle {
  const adapterFactory = createAdapter(collection, {
    addCreatedAtField: true,
    ...options.adapterOptions,
  });

  io.adapter(adapterFactory);

  let closed = false;
  return {
    type: 'mongo',
    collectionName: options.collectionName,
    async close() {
      if (closed) return;
      closed = true;
      const rootAdapter = io.of('/').adapter as { close?: () => Promise<void> | void } | undefined;
      if (rootAdapter && typeof rootAdapter.close === 'function') {
        await rootAdapter.close();
      }
    },
  };
}
