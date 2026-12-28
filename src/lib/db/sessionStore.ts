import { Types } from 'mongoose';
import { SessionModel } from '@/models/Session';
import { connectToDatabase } from '@/lib/db/mongoose';
import type { SessionRecord, SessionStore } from '@/lib/api/session';
import {
  disconnectSocketsForSession,
  disconnectSocketsForUser,
} from '@/lib/realtime/socketBridge';

/**
 * MongoDB-backed SessionStore (D3). Used by routes via `defaultSessionDeps`.
 * Every operation opens the cached connection first: the session route can be
 * the first code to touch MongoDB in a request, and model ops issued before
 * `connectToDatabase()` only buffer until they time out.
 */
export const mongoSessionStore: SessionStore = {
  async create(record: SessionRecord): Promise<void> {
    await connectToDatabase();
    await SessionModel.create({
      sessionId: record.sessionId,
      userId: new Types.ObjectId(record.userId),
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      revokedAt: record.revokedAt ?? null,
    });
  },

  async find(sessionId: string): Promise<SessionRecord | null> {
    await connectToDatabase();
    const doc = await SessionModel.findOne({ sessionId }).lean();
    if (!doc) return null;
    return {
      sessionId: doc.sessionId,
      userId: String(doc.userId),
      createdAt: doc.createdAt as Date,
      expiresAt: doc.expiresAt,
      revokedAt: doc.revokedAt ?? null,
    };
  },

  async revoke(sessionId: string, at: Date): Promise<void> {
    await connectToDatabase();
    await SessionModel.updateOne({ sessionId }, { $set: { revokedAt: at } });
    disconnectSocketsForSession(sessionId);
  },

  async revokeAllForUser(userId: string, at: Date): Promise<void> {
    // Reject malformed ids up front: a cast error would otherwise surface as 500.
    if (!/^[0-9a-fA-F]{24}$/.test(userId)) return;
    await connectToDatabase();
    await SessionModel.updateMany(
      { userId: new Types.ObjectId(userId), revokedAt: null },
      { $set: { revokedAt: at } }
    );
    disconnectSocketsForUser(userId);
  },
};
