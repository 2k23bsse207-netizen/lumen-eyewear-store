import { Schema, Types } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';

export const STOCK_MOVEMENT_TYPE_ENUM = [
  'add',
  'remove',
  'set',
  'order_deduction',
  'order_rollback',
] as const;

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPE_ENUM)[number];

export interface IStockMovement {
  productId: Types.ObjectId;
  productPublicId: string;
  productName: string;
  sku: string;
  /** Present when the movement targeted one colour of a variant-tracked product. */
  swatchId?: string;
  swatchName?: string;
  type: StockMovementType;
  delta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  note?: string;
  orderNumber?: string;
  actorId?: Types.ObjectId | null;
  actorEmail?: string;
  actorName?: string;
  createdAt: Date;
}

const stockMovementSchema = new Schema<IStockMovement>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      immutable: true,
    },
    productPublicId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      immutable: true,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
      immutable: true,
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      immutable: true,
    },
    swatchId: {
      type: String,
      trim: true,
      maxlength: 100,
      immutable: true,
    },
    swatchName: {
      type: String,
      trim: true,
      maxlength: 100,
      immutable: true,
    },
    type: {
      type: String,
      required: true,
      enum: STOCK_MOVEMENT_TYPE_ENUM,
      immutable: true,
    },
    delta: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isInteger,
        message: 'Stock movement delta must be a whole integer.',
      },
      immutable: true,
    },
    previousStock: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
    },
    newStock: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
      immutable: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 400,
      immutable: true,
    },
    orderNumber: {
      type: String,
      trim: true,
      maxlength: 64,
      immutable: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      immutable: true,
    },
    actorEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 200,
      immutable: true,
    },
    actorName: {
      type: String,
      trim: true,
      maxlength: 160,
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

stockMovementSchema.index({ createdAt: -1 });
stockMovementSchema.index({ productId: 1, createdAt: -1 });
stockMovementSchema.index({ type: 1, createdAt: -1 });

export const StockMovementModel = getOrCreateModel<IStockMovement>(
  'StockMovement',
  stockMovementSchema
);
export { stockMovementSchema };
