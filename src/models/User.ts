import { Schema, Types } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';
import { EMAIL_REGEX } from '@/models/subschemas';
import type { CustomerAccountSettings } from '@/types/eyewear';

export type UserRole = 'customer' | 'admin';
export type UserAccountStatus = 'active' | 'inactive' | 'suspended';

export interface IUserAddress {
  _id?: Types.ObjectId;
  label: string;
  recipientName: string;
  phone: string;
  country: string;
  street: string;
  apartment: string;
  city: string;
  state: string;
  zipCode: string;
  isDefault: boolean;
}

export interface IUserSettings {
  communication: CustomerAccountSettings['communication'];
  preferences: CustomerAccountSettings['preferences'];
  passwordUpdatedAt?: Date;
}

export interface IUser {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  phone: string;
  preferredPd?: string;
  role: UserRole;
  status: UserAccountStatus;
  addresses: IUserAddress[];
  settings: IUserSettings;
  wishlistProductIds: Types.ObjectId[];
  createdAt?: Date;
  updatedAt?: Date;
}

const UserAddressSchema = new Schema<IUserAddress>({
  label: { type: String, required: true, trim: true, default: 'Home' },
  recipientName: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, default: '' },
  country: { type: String, required: true, trim: true, default: 'United States' },
  street: { type: String, required: true, trim: true },
  apartment: { type: String, trim: true, default: '' },
  city: { type: String, required: true, trim: true },
  state: { type: String, required: true, trim: true },
  zipCode: { type: String, required: true, trim: true, minlength: 3 },
  isDefault: { type: Boolean, required: true, default: false },
});

const UserSettingsSchema = new Schema<IUserSettings>(
  {
    communication: {
      marketingEmails: { type: Boolean, default: true },
      orderUpdates: { type: Boolean, default: true },
      promotionalNotifications: { type: Boolean, default: false },
    },
    preferences: {
      currency: {
        type: String,
        enum: ['USD', 'CAD', 'EUR', 'GBP'],
        default: 'USD',
      },
      language: {
        type: String,
        enum: ['English (US)', 'English (UK)', 'French', 'Spanish'],
        default: 'English (US)',
      },
    },
    passwordUpdatedAt: { type: Date },
  },
  { _id: false }
);

const userSchema = new Schema<IUser>(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [EMAIL_REGEX, 'Please enter a valid email address.'],
    },
    passwordHash: {
      type: String,
      required: true,
      minlength: [10, 'passwordHash must contain a valid hashed password.'],
      select: false,
    },
    phone: { type: String, trim: true, default: '' },
    preferredPd: { type: String, trim: true },
    role: {
      type: String,
      required: true,
      enum: ['customer', 'admin'],
      default: 'customer',
    },
    status: {
      type: String,
      required: true,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
    },
    addresses: {
      type: [UserAddressSchema],
      default: [],
      validate: {
        validator: (addresses: IUserAddress[]) =>
          addresses.filter((a) => a.isDefault).length <= 1,
        message: 'At most one saved address may be marked as default.',
      },
    },
    settings: {
      type: UserSettingsSchema,
      default: () => ({
        communication: {
          marketingEmails: true,
          orderUpdates: true,
          promotionalNotifications: false,
        },
        preferences: {
          currency: 'USD',
          language: 'English (US)',
        },
      }),
    },
    wishlistProductIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1, status: 1, createdAt: -1 });

export const UserModel = getOrCreateModel<IUser>('User', userSchema);
export { userSchema };
