import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { AuditLogModel, type IAuditLog } from '@/models/AuditLog';
import { UserModel } from '@/models/User';
import {
  sanitizeAuditSnapshot,
  type AuditActor,
  type AuditLogListInput,
  type AuditLogStore,
  type AuditLogWriteInput,
} from '@/lib/api/auditLog';
import type { AdminAuditLogEntry } from '@/lib/adminOpsShared';

function toAuditLogEntry(doc: IAuditLog & { _id: Types.ObjectId }): AdminAuditLogEntry {
  return {
    id: String(doc._id),
    actorId: String(doc.actorId),
    actorEmail: doc.actorEmail,
    actorName: doc.actorName,
    action: doc.action,
    targetType: doc.targetType,
    targetId: doc.targetId,
    before: (doc.before as Record<string, unknown> | null) ?? null,
    after: (doc.after as Record<string, unknown> | null) ?? null,
    metadata: (doc.metadata as Record<string, unknown> | null) ?? null,
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

export const mongoAuditLogStore: AuditLogStore = {
  async record(entry: AuditLogWriteInput): Promise<void> {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(entry.actor.id)) return;

    await AuditLogModel.create({
      actorId: new Types.ObjectId(entry.actor.id),
      actorEmail: entry.actor.email.trim().toLowerCase(),
      actorName: entry.actor.name.trim(),
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId.trim(),
      before: sanitizeAuditSnapshot(entry.before),
      after: sanitizeAuditSnapshot(entry.after),
      metadata: sanitizeAuditSnapshot(entry.metadata),
      createdAt: entry.at ?? new Date(),
    });
  },

  async list(input: AuditLogListInput) {
    await connectToDatabase();
    const filter: Record<string, unknown> = {};
    if (input.action) filter.action = input.action;
    if (input.targetType) filter.targetType = input.targetType;
    if (input.targetId) filter.targetId = input.targetId;

    const [docs, total] = await Promise.all([
      AuditLogModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(input.skip)
        .limit(input.limit)
        .lean(),
      AuditLogModel.countDocuments(filter),
    ]);

    return {
      items: (docs as Array<IAuditLog & { _id: Types.ObjectId }>).map(toAuditLogEntry),
      total,
    };
  },
};

export async function mongoFindAuditActor(userId: string): Promise<AuditActor | null> {
  await connectToDatabase();
  if (!Types.ObjectId.isValid(userId)) return null;
  const user = await UserModel.findById(userId)
    .select('_id email firstName lastName')
    .lean();
  if (!user) return null;
  return {
    id: String(user._id),
    email: user.email,
    name: `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.email,
  };
}

