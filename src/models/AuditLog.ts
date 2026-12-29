import { Schema, Types } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';

export const AUDIT_ACTION_ENUM = [
  'product.create',
  'product.update',
  'product.delete',
  'product.status',
  'product.restock',
  'product.media.upload',
  'product.media.reorder',
  'product.media.delete',
  'product.model3d.save',
  'product.model3d.update',
  'product.model3d.delete',
  'product.model3d.reference.add',
  'product.model3d.reference.remove',
  'inventory.adjust',
  'inventory.threshold',
  'order.status',
  'customization.create',
  'customization.update',
  'customization.status',
  'customization.reorder',
  'promotion.create',
  'promotion.update',
  'promotion.status',
  'promotion.archive',
  'campaign.create',
  'campaign.update',
  'campaign.status',
  'campaign.archive',
  'campaign.reorder',
  'campaign.media.upload',
] as const;
export type AuditAction = (typeof AUDIT_ACTION_ENUM)[number];

export const AUDIT_TARGET_TYPE_ENUM = [
  'product',
  'order',
  'user',
  'customization',
  'promotion',
  'campaign',
] as const;
export type AuditTargetType = (typeof AUDIT_TARGET_TYPE_ENUM)[number];

export interface IAuditLog {
  actorId: Types.ObjectId;
  actorEmail: string;
  actorName: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    actorEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 200,
      immutable: true,
    },
    actorName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 160,
      immutable: true,
    },
    action: {
      type: String,
      required: true,
      enum: AUDIT_ACTION_ENUM,
      immutable: true,
    },
    targetType: {
      type: String,
      required: true,
      enum: AUDIT_TARGET_TYPE_ENUM,
      immutable: true,
    },
    targetId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
      immutable: true,
    },
    before: {
      type: Schema.Types.Mixed,
      default: null,
      immutable: true,
    },
    after: {
      type: Schema.Types.Mixed,
      default: null,
      immutable: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: null,
      immutable: true,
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

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export const AuditLogModel = getOrCreateModel<IAuditLog>('AuditLog', auditLogSchema);
export { auditLogSchema };
