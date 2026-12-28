import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import type { Collection, Db } from 'mongodb';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import {
  attachMongoAdapterWithCollection,
  DEFAULT_SOCKET_IO_CAPPED_SIZE_BYTES,
  DEFAULT_SOCKET_IO_COLLECTION,
  ensureCappedCollection,
} from '@/lib/realtime/mongoAdapter';
import {
  clearSharedSocketIo,
  createSocketIoPublisherBridge,
  getSharedRealtimeBridgeState,
  getSharedSocketIoPublisher,
  getSharedSocketIoServer,
} from '@/lib/realtime/socketBridge';
import { createSocketIoServer } from '@/lib/realtime/socketServer';

interface ChangeStreamLike extends EventEmitter {
  closed: boolean;
  resumeToken: { _id: number };
  close(): Promise<void>;
}

/**
 * Isolated in-memory MongoDB collection + Change Stream broker exercising the
 * real `@socket.io/mongo-adapter` serialization, `uid` filtering, heartbeat, and
 * cross-instance broadcast pipeline without touching production MongoDB Atlas.
 */
function createIsolatedMongoBroker() {
  let seq = 0;
  const streams = new Set<{ stream: ChangeStreamLike; excludeUid?: string }>();
  const insertedDocs: unknown[] = [];

  const collection = {
    async insertOne(doc: Record<string, unknown>) {
      seq += 1;
      const cloned: Record<string, unknown> = structuredClone({ ...doc, _id: seq });
      insertedDocs.push(cloned);
      const changeEvent = {
        operationType: 'insert',
        fullDocument: cloned,
      };
      for (const entry of streams) {
        if (entry.stream.closed) continue;
        if (entry.excludeUid && cloned.uid === entry.excludeUid) continue;
        entry.stream.resumeToken = { _id: seq };
        // Deliver asynchronously like a real MongoDB Atlas change stream.
        setImmediate(() => {
          if (!entry.stream.closed) {
            entry.stream.emit('change', changeEvent);
          }
        });
      }
      return { acknowledged: true, insertedId: seq };
    },
    watch(pipeline?: Array<{ $match?: { 'fullDocument.uid'?: { $ne?: string } } }>) {
      const stream = new EventEmitter() as ChangeStreamLike;
      stream.closed = false;
      stream.resumeToken = { _id: seq };
      stream.close = async () => {
        stream.closed = true;
        streams.delete(entry);
      };
      const excludeUid = pipeline?.[0]?.$match?.['fullDocument.uid']?.$ne;
      const entry = { stream, excludeUid };
      streams.add(entry);
      return stream;
    },
  } as unknown as Collection;

  return {
    collection,
    insertedDocs,
    getOpenStreamCount: () => streams.size,
  };
}

function listenHttpServer(server: http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve(addr.port);
    });
  });
}

function closeHttpServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

function waitForConnect(socket: ClientSocket): Promise<void> {
  if (socket.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 5000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function waitForDisconnect(socket: ClientSocket): Promise<string> {
  if (!socket.connected) return Promise.resolve('already-disconnected');
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket disconnect timeout')), 5000);
    socket.once('disconnect', (reason) => {
      clearTimeout(timer);
      resolve(reason);
    });
  });
}

describe('Step 1 — Socket.IO server foundation & shared bridge', () => {
  it('coexists with HTTP routes, accepts connections, tracks active count, and shuts down cleanly', async () => {
    clearSharedSocketIo();
    const httpServer = http.createServer((req, res) => {
      if (req.url === '/healthz') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const runtime = createSocketIoServer(httpServer, { quiet: true });
    const port = await listenHttpServer(httpServer);
    const client = createClient(`http://127.0.0.1:${port}`, {
      path: '/socket.io',
      transports: ['websocket'],
      reconnection: false,
    });

    try {
      // Existing HTTP route continues to respond on the same port.
      const httpRes = await fetch(`http://127.0.0.1:${port}/healthz`);
      assert.equal(httpRes.status, 200);
      assert.deepEqual(await httpRes.json(), { ok: true });

      // Shared globalThis bridge exposes the exact same server and publisher.
      assert.equal(getSharedSocketIoServer(), runtime.io);
      const publisher = getSharedSocketIoPublisher();
      assert.ok(publisher);
      assert.equal(publisher.providerName, 'socketio');
      assert.equal(publisher.isConfigured, true);

      // Client connects and disconnects cleanly.
      await waitForConnect(client);
      assert.equal(runtime.getActiveSocketCount(), 1);

      // Graceful shutdown disconnects clients, clears bridge, and is idempotent.
      const disconnected = waitForDisconnect(client);
      await runtime.shutdown();
      await runtime.shutdown();
      await disconnected;

      assert.equal(runtime.getActiveSocketCount(), 0);
      assert.equal(getSharedSocketIoServer(), null);
      assert.equal(getSharedSocketIoPublisher(), null);
      assert.equal(publisher.isConfigured, false);

      // Publishing after shutdown safely skips without throwing.
      const skipped = await publisher.publish('inventory-updates', 'inventory.updated', {
        productId: 'prod-1',
      });
      assert.equal(skipped.ok, false);
      assert.equal(skipped.skipped, true);
    } finally {
      client.close();
      await runtime.shutdown();
      await closeHttpServer(httpServer);
      clearSharedSocketIo();
    }
  });

  it('validates channel/event names in Socket.IO RealtimePublisher bridge', async () => {
    const httpServer = http.createServer();
    const runtime = createSocketIoServer(httpServer, {
      quiet: true,
      skipGlobalRegistration: true,
    });
    const publisher = createSocketIoPublisherBridge(runtime.io);

    try {
      const badChannel = await publisher.publish('bad channel!', 'order.status_updated', {});
      assert.equal(badChannel.ok, false);
      const badEvent = await publisher.publish('inventory-updates', 'bad event name!', {});
      assert.equal(badEvent.ok, false);
      assert.throws(() => publisher.authorizeChannel('1.2', 'private-admin-ops'));
    } finally {
      await runtime.shutdown();
      await closeHttpServer(httpServer);
    }
  });

  it('creates capped collection when missing and handles NamespaceExists idempotently', async () => {
    const calls: Array<{ name: string; options: unknown }> = [];
    const fakeCollection = { name: DEFAULT_SOCKET_IO_COLLECTION } as unknown as Collection;

    const creatingDb = {
      async createCollection(name: string, options: unknown) {
        calls.push({ name, options });
        return fakeCollection;
      },
      collection() {
        throw new Error('Should not fall back when create succeeds');
      },
    } as unknown as Pick<Db, 'createCollection' | 'collection'>;

    const created = await ensureCappedCollection(creatingDb);
    assert.equal(created, fakeCollection);
    assert.deepEqual(calls, [
      {
        name: DEFAULT_SOCKET_IO_COLLECTION,
        options: { capped: true, size: DEFAULT_SOCKET_IO_CAPPED_SIZE_BYTES },
      },
    ]);

    const existingDb = {
      async createCollection() {
        const err = Object.assign(new Error('already exists'), { code: 48 });
        throw err;
      },
      collection(name: string) {
        assert.equal(name, DEFAULT_SOCKET_IO_COLLECTION);
        return fakeCollection;
      },
    } as unknown as Pick<Db, 'createCollection' | 'collection'>;

    const reused = await ensureCappedCollection(existingDb);
    assert.equal(reused, fakeCollection);
  });

  it('delivers room broadcasts across two separate Socket.IO instances via @socket.io/mongo-adapter', async () => {
    clearSharedSocketIo();
    const broker = createIsolatedMongoBroker();

    const serverA = http.createServer();
    const serverB = http.createServer();
    const runtimeA = createSocketIoServer(serverA, {
      quiet: true,
      skipGlobalRegistration: true,
    });
    const runtimeB = createSocketIoServer(serverB, {
      quiet: true,
      skipGlobalRegistration: true,
    });

    const adapterA = attachMongoAdapterWithCollection(runtimeA.io, broker.collection, {
      collectionName: DEFAULT_SOCKET_IO_COLLECTION,
      adapterOptions: { uid: 'instance-a', heartbeatInterval: 60_000, heartbeatTimeout: 120_000 },
    });
    const adapterB = attachMongoAdapterWithCollection(runtimeB.io, broker.collection, {
      collectionName: DEFAULT_SOCKET_IO_COLLECTION,
      adapterOptions: { uid: 'instance-b', heartbeatInterval: 60_000, heartbeatTimeout: 120_000 },
    });
    runtimeA.setAdapterHandle(adapterA);
    runtimeB.setAdapterHandle(adapterB);

    const portA = await listenHttpServer(serverA);
    const portB = await listenHttpServer(serverB);

    const clientA = createClient(`http://127.0.0.1:${portA}`, {
      path: '/socket.io',
      transports: ['websocket'],
      reconnection: false,
    });
    const clientB = createClient(`http://127.0.0.1:${portB}`, {
      path: '/socket.io',
      transports: ['websocket'],
      reconnection: false,
    });

    const receivedOnB = new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Cross-instance event not received on instance B')),
        5000
      );
      clientB.once('inventory.updated', (payload: Record<string, unknown>) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });

    try {
      assert.equal(broker.getOpenStreamCount(), 2);

      // Join test room on instance B server-side (room-join auth arrives in Step 2).
      const joinedOnB = new Promise<void>((resolve) => {
        runtimeB.io.once('connection', (socket) => {
          void socket.join('inventory-updates');
          resolve();
        });
      });

      await Promise.all([waitForConnect(clientA), waitForConnect(clientB), joinedOnB]);

      // Publish via the RealtimePublisher bridge on instance A.
      const publisherA = createSocketIoPublisherBridge(runtimeA.io);
      const publishResult = await publisherA.publish('inventory-updates', 'inventory.updated', {
        productId: 'prod-alpha',
        availableStock: 4,
        totalStock: 7,
      });
      assert.equal(publishResult.ok, true);

      const delivered = await receivedOnB;
      assert.deepEqual(delivered, {
        productId: 'prod-alpha',
        availableStock: 4,
        totalStock: 7,
      });

      // Verify Mongo adapter cleanly tears down both change streams on shutdown.
      await Promise.all([runtimeA.shutdown(), runtimeB.shutdown()]);
      assert.equal(broker.getOpenStreamCount(), 0);
      assert.equal(getSharedRealtimeBridgeState().io, null);
    } finally {
      clientA.close();
      clientB.close();
      await Promise.all([runtimeA.shutdown(), runtimeB.shutdown()]);
      await Promise.all([closeHttpServer(serverA), closeHttpServer(serverB)]);
    }
  });
});
