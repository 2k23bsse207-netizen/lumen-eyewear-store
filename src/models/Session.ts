import { Schema, Types } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';

export interface ISession {
  sessionId: string;
  userId: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
  expiresAt: Date;
  revokedAt?: Date | null;
}

const sessionSchema = new Schema<ISession>(
  {
    // Opaque random id (never derived from user data) stored only in the
    // httpOnly session cookie — D3.
    sessionId: { type: String, required: true, trim: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  }
);

sessionSchema.index({ sessionId: 1 }, { unique: true });
// TTL cleans up expired sessions; `resolveSession` still checks expiry on read
// because TTL deletion runs asynchronously.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel = getOrCreateModel<ISession>('Session', sessionSchema);
export { sessionSchema };
