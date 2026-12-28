import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import {
  sanitizeAdminNotificationHref,
  type AdminNotificationDto,
  type AdminNotificationSeverity,
  type AdminNotificationTargetTab,
  type AdminNotificationType,
} from '@/lib/adminNotificationsShared';
import {
  AdminNotificationModel,
  type IAdminNotification,
} from '@/models/AdminNotification';

export interface CreateAdminNotificationInput {
  type: AdminNotificationType;
  severity: AdminNotificationSeverity;
  title: string;
  description: string;
  targetTab: AdminNotificationTargetTab;
  relatedId: string;
  href?: string;
  dedupeKey: string;
  createdAt?: Date;
}

export interface CreateAdminNotificationResult {
  notification: AdminNotificationDto | null;
  created: boolean;
}

export interface AdminNotificationStore {
  createNotification(
    input: CreateAdminNotificationInput
  ): Promise<CreateAdminNotificationResult>;
  listNotifications(input: { skip: number; limit: number }): Promise<{
    items: AdminNotificationDto[];
    total: number;
    unreadCount: number;
  }>;
  markAsRead(
    id: string,
    now?: Date
  ): Promise<{ notification: AdminNotificationDto; unreadCount: number } | null>;
  markAllAsRead(now?: Date): Promise<{ modifiedCount: number; unreadCount: number }>;
}

function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: unknown; cause?: { code?: unknown } };
  return err.code === 11000 || err.cause?.code === 11000;
}

function toNotificationDto(
  doc: IAdminNotification & { _id: Types.ObjectId | string }
): AdminNotificationDto {
  return {
    id: String(doc._id),
    type: doc.type,
    severity: doc.severity,
    title: doc.title,
    description: doc.description,
    targetTab: doc.targetTab,
    relatedId: doc.relatedId,
    href: sanitizeAdminNotificationHref(doc.href, doc.targetTab),
    isRead: Boolean(doc.isRead),
    readAt: doc.readAt ? new Date(doc.readAt).toISOString() : null,
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

export const mongoAdminNotificationStore: AdminNotificationStore = {
  async createNotification(input) {
    await connectToDatabase();
    const safeHref = sanitizeAdminNotificationHref(input.href, input.targetTab);
    const title = input.title.trim().slice(0, 140);
    const description = input.description.trim().slice(0, 280);
    const relatedId = input.relatedId.trim().slice(0, 120);
    const dedupeKey = input.dedupeKey.trim().slice(0, 220);

    try {
      const created = await AdminNotificationModel.create({
        type: input.type,
        severity: input.severity,
        title,
        description,
        targetTab: input.targetTab,
        relatedId,
        href: safeHref,
        dedupeKey,
        isRead: false,
        readAt: null,
        createdAt: input.createdAt ?? new Date(),
      });
      const plain = created.toObject() as unknown as IAdminNotification & {
        _id: Types.ObjectId;
      };
      return {
        notification: toNotificationDto(plain),
        created: true,
      };
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const existing = await AdminNotificationModel.findOne({ dedupeKey }).lean();
        return {
          notification: existing
            ? toNotificationDto(
                existing as unknown as IAdminNotification & { _id: Types.ObjectId }
              )
            : null,
          created: false,
        };
      }
      throw error;
    }
  },

  async listNotifications(input) {
    await connectToDatabase();
    const [docs, total, unreadCount] = await Promise.all([
      AdminNotificationModel.find({})
        .sort({ createdAt: -1, _id: -1 })
        .skip(input.skip)
        .limit(input.limit)
        .lean(),
      AdminNotificationModel.countDocuments({}),
      AdminNotificationModel.countDocuments({ isRead: false }),
    ]);

    return {
      items: (docs as unknown as Array<IAdminNotification & { _id: Types.ObjectId }>).map(
        toNotificationDto
      ),
      total,
      unreadCount,
    };
  },

  async markAsRead(id, now = new Date()) {
    if (!Types.ObjectId.isValid(id)) return null;
    await connectToDatabase();

    const objectId = new Types.ObjectId(id);
    const updated = await AdminNotificationModel.findOneAndUpdate(
      { _id: objectId, isRead: false },
      { $set: { isRead: true, readAt: now } },
      { new: true }
    ).lean();

    const doc = updated ?? (await AdminNotificationModel.findById(objectId).lean());
    if (!doc) return null;

    const unreadCount = await AdminNotificationModel.countDocuments({ isRead: false });
    return {
      notification: toNotificationDto(
        doc as unknown as IAdminNotification & { _id: Types.ObjectId }
      ),
      unreadCount,
    };
  },

  async markAllAsRead(now = new Date()) {
    await connectToDatabase();
    const result = await AdminNotificationModel.updateMany(
      { isRead: false },
      { $set: { isRead: true, readAt: now } }
    );
    return {
      modifiedCount: result.modifiedCount ?? 0,
      unreadCount: 0,
    };
  },
};
