import { Schema } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';
import {
  ADMIN_NOTIFICATION_SEVERITY_ENUM,
  ADMIN_NOTIFICATION_TARGET_TAB_ENUM,
  ADMIN_NOTIFICATION_TYPE_ENUM,
  type AdminNotificationSeverity,
  type AdminNotificationTargetTab,
  type AdminNotificationType,
} from '@/lib/adminNotificationsShared';

export interface IAdminNotification {
  type: AdminNotificationType;
  severity: AdminNotificationSeverity;
  title: string;
  description: string;
  targetTab: AdminNotificationTargetTab;
  relatedId: string;
  href: string;
  dedupeKey: string;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
}

const adminNotificationSchema = new Schema<IAdminNotification>(
  {
    type: {
      type: String,
      required: true,
      enum: ADMIN_NOTIFICATION_TYPE_ENUM,
      immutable: true,
    },
    severity: {
      type: String,
      required: true,
      enum: ADMIN_NOTIFICATION_SEVERITY_ENUM,
      default: 'info',
      immutable: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
      immutable: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 280,
      immutable: true,
    },
    targetTab: {
      type: String,
      required: true,
      enum: ADMIN_NOTIFICATION_TARGET_TAB_ENUM,
      immutable: true,
    },
    relatedId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      immutable: true,
    },
    href: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
      immutable: true,
    },
    dedupeKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 220,
      immutable: true,
    },
    isRead: {
      type: Boolean,
      required: true,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },
  },
  {
    versionKey: false,
  }
);

// Unique deduplication key prevents duplicate alerts from retries/replays.
adminNotificationSchema.index({ dedupeKey: 1 }, { unique: true });
// Fast reverse-chronological feed pagination.
adminNotificationSchema.index({ createdAt: -1, _id: -1 });
// Fast unread count and unread queries.
adminNotificationSchema.index({ isRead: 1, createdAt: -1 });
// Efficient filtering/maintenance by event type.
adminNotificationSchema.index({ type: 1, createdAt: -1 });

export const AdminNotificationModel = getOrCreateModel<IAdminNotification>(
  'AdminNotification',
  adminNotificationSchema
);

export { adminNotificationSchema };
