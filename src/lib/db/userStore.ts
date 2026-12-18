import { Types } from 'mongoose';
import { ApiError } from '@/lib/api/response';
import { formatOrderDate } from '@/lib/api/dto/format';
import {
  toAddressDto,
  toSettingsDto,
  toUserDto,
  type AddressRecord,
  type UserRecord,
} from '@/lib/api/dto/user';
import { connectToDatabase } from '@/lib/db/mongoose';
import {
  UserModel,
  type IUserAddress,
  type UserAccountStatus,
  type UserRole,
} from '@/models/User';
import type {
  CustomerAccountSettings,
  DemoUser,
  SavedAddress,
} from '@/types/eyewear';

export const DEFAULT_ACCOUNT_SETTINGS: CustomerAccountSettings = {
  communication: {
    marketingEmails: true,
    orderUpdates: true,
    promotionalNotifications: false,
  },
  preferences: {
    currency: 'USD',
    language: 'English (US)',
  },
};

export interface AccountRecord {
  user: DemoUser;
  role: UserRole;
  status: UserAccountStatus;
  addresses: SavedAddress[];
  settings: CustomerAccountSettings;
  passwordUpdatedAt?: string;
}

export interface AuthCredentialsRecord extends AccountRecord {
  passwordHash: string;
}

export interface CreateUserInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  passwordHash: string;
}

export interface UpdateProfileInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  preferredPd?: string;
}

export type AddressInput = Omit<SavedAddress, 'id'>;

export interface UpdateSettingsInput {
  communication?: CustomerAccountSettings['communication'];
  preferences?: CustomerAccountSettings['preferences'];
}

export interface AccountUserStore {
  createUser(input: CreateUserInput): Promise<AccountRecord>;
  findByEmailForAuth(email: string): Promise<AuthCredentialsRecord | null>;
  findByIdForAuth(userId: string): Promise<AuthCredentialsRecord | null>;
  findById(userId: string): Promise<AccountRecord | null>;
  updateProfile(userId: string, input: UpdateProfileInput): Promise<DemoUser | null>;
  listAddresses(userId: string): Promise<SavedAddress[] | null>;
  addAddress(userId: string, input: AddressInput): Promise<SavedAddress[] | null>;
  updateAddress(
    userId: string,
    addressId: string,
    input: AddressInput
  ): Promise<SavedAddress[] | null>;
  deleteAddress(userId: string, addressId: string): Promise<SavedAddress[] | null>;
  setDefaultAddress(userId: string, addressId: string): Promise<SavedAddress[] | null>;
  updateSettings(
    userId: string,
    input: UpdateSettingsInput
  ): Promise<{ settings: CustomerAccountSettings; passwordUpdatedAt?: string } | null>;
  updatePassword(
    userId: string,
    passwordHash: string,
    updatedAt: Date
  ): Promise<{ passwordUpdatedAt: string } | null>;
}

/**
 * Pure single-default address invariants (shared by store & unit tests).
 * At most one address is marked default, and when non-empty there is always one default.
 */
export function applyAddAddress<T extends Omit<SavedAddress, 'id'> & { id: string }>(
  existing: T[],
  created: T
): T[] {
  const shouldBeDefault = created.isDefault || existing.length === 0;
  const nextCreated = { ...created, isDefault: shouldBeDefault };
  const base = shouldBeDefault
    ? existing.map((addr) => ({ ...addr, isDefault: false }))
    : existing.map((addr) => ({ ...addr }));
  return [nextCreated, ...base];
}

export function applyUpdateAddress<T extends AddressInput & { id: string }>(
  existing: T[],
  addressId: string,
  input: AddressInput
): T[] | null {
  const targetIdx = existing.findIndex((addr) => addr.id === addressId);
  if (targetIdx === -1) return null;

  const updated = existing.map((addr) => {
    if (addr.id === addressId) {
      return { ...addr, ...input, id: addr.id };
    }
    return input.isDefault ? { ...addr, isDefault: false } : { ...addr };
  });

  if (updated.length > 0 && !updated.some((addr) => addr.isDefault)) {
    updated[0] = { ...updated[0], isDefault: true };
  }
  return updated;
}

export function applyDeleteAddress<T extends { id: string; isDefault: boolean }>(
  existing: T[],
  addressId: string
): T[] | null {
  const exists = existing.some((addr) => addr.id === addressId);
  if (!exists) return null;

  const remaining = existing
    .filter((addr) => addr.id !== addressId)
    .map((addr) => ({ ...addr }));
  if (remaining.length > 0 && !remaining.some((addr) => addr.isDefault)) {
    remaining[0] = { ...remaining[0], isDefault: true };
  }
  return remaining;
}

export function applySetDefaultAddress<T extends { id: string; isDefault: boolean }>(
  existing: T[],
  addressId: string
): T[] | null {
  const exists = existing.some((addr) => addr.id === addressId);
  if (!exists) return null;

  return existing.map((addr) => ({
    ...addr,
    isDefault: addr.id === addressId,
  }));
}

function toAccountRecord(doc: UserRecord): AccountRecord {
  const rawSettings = doc.settings ?? { ...DEFAULT_ACCOUNT_SETTINGS };
  return {
    user: toUserDto(doc),
    role: doc.role,
    status: doc.status,
    addresses: (doc.addresses ?? []).map((addr) => toAddressDto(addr as AddressRecord)),
    settings: toSettingsDto(rawSettings),
    ...(rawSettings.passwordUpdatedAt
      ? { passwordUpdatedAt: formatOrderDate(rawSettings.passwordUpdatedAt) }
      : {}),
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

type StoredAddress = IUserAddress & { _id?: Types.ObjectId; id: string };

function extractStoredAddresses(addresses: IUserAddress[]): StoredAddress[] {
  return addresses.map((addr) => ({
    _id: addr._id,
    id: String(addr._id ?? ''),
    label: addr.label,
    recipientName: addr.recipientName,
    phone: addr.phone ?? '',
    country: addr.country,
    street: addr.street,
    apartment: addr.apartment ?? '',
    city: addr.city,
    state: addr.state,
    zipCode: addr.zipCode,
    isDefault: Boolean(addr.isDefault),
  }));
}

function toSubdocumentAddresses(next: StoredAddress[]): IUserAddress[] {
  return next.map(({ _id, id, ...rest }) => ({
    ...rest,
    _id: _id ?? new Types.ObjectId(id),
  }));
}

export const mongoUserStore: AccountUserStore = {
  async createUser(input) {
    await connectToDatabase();
    const email = input.email.trim().toLowerCase();
    const existing = await UserModel.findOne({ email }).select('_id').lean();
    if (existing) {
      throw new ApiError('An account with this email address already exists.', 409);
    }

    try {
      const created = await UserModel.create({
        firstName: input.firstName,
        lastName: input.lastName,
        email,
        phone: input.phone,
        passwordHash: input.passwordHash,
        role: 'customer',
        status: 'active',
      });
      return toAccountRecord(created.toObject() as unknown as UserRecord);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError('An account with this email address already exists.', 409);
      }
      throw error;
    }
  },

  async findByEmailForAuth(email) {
    await connectToDatabase();
    const normalized = email.trim().toLowerCase();
    const doc = await UserModel.findOne({ email: normalized })
      .select('+passwordHash')
      .lean();
    if (!doc) return null;
    const record = toAccountRecord(doc as unknown as UserRecord);
    return {
      ...record,
      passwordHash: (doc as unknown as { passwordHash: string }).passwordHash,
    };
  },

  async findByIdForAuth(userId) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId)) return null;
    const doc = await UserModel.findById(userId).select('+passwordHash').lean();
    if (!doc) return null;
    const record = toAccountRecord(doc as unknown as UserRecord);
    return {
      ...record,
      passwordHash: (doc as unknown as { passwordHash: string }).passwordHash,
    };
  },

  async findById(userId) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId)) return null;
    const doc = await UserModel.findById(userId).lean();
    if (!doc) return null;
    return toAccountRecord(doc as unknown as UserRecord);
  },

  async updateProfile(userId, input) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId)) return null;
    const email = input.email.trim().toLowerCase();

    const duplicate = await UserModel.findOne({
      email,
      _id: { $ne: new Types.ObjectId(userId) },
    })
      .select('_id')
      .lean();
    if (duplicate) {
      throw new ApiError('An account with this email address already exists.', 409);
    }

    try {
      const user = await UserModel.findById(userId);
      if (!user) return null;
      user.firstName = input.firstName;
      user.lastName = input.lastName;
      user.email = email;
      user.phone = input.phone;
      if (input.preferredPd !== undefined) {
        user.preferredPd = input.preferredPd || undefined;
      }
      await user.save();
      return toUserDto(user.toObject() as unknown as UserRecord);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError('An account with this email address already exists.', 409);
      }
      throw error;
    }
  },

  async listAddresses(userId) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId)) return null;
    const doc = await UserModel.findById(userId).select('addresses').lean();
    if (!doc) return null;
    return (doc.addresses ?? []).map((addr) => toAddressDto(addr as AddressRecord));
  },

  async addAddress(userId, input) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId)) return null;
    const user = await UserModel.findById(userId);
    if (!user) return null;

    const current = extractStoredAddresses(user.addresses);
    const newId = new Types.ObjectId();
    const next = applyAddAddress(current, {
      id: String(newId),
      _id: newId,
      ...input,
    });

    user.addresses = toSubdocumentAddresses(next);
    await user.save();
    return user.addresses.map((addr) => toAddressDto(addr as AddressRecord));
  },

  async updateAddress(userId, addressId, input) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(addressId)) {
      return null;
    }
    const user = await UserModel.findById(userId);
    if (!user) return null;

    const current = extractStoredAddresses(user.addresses);
    const next = applyUpdateAddress(current, addressId, input);
    if (!next) return null;

    user.addresses = toSubdocumentAddresses(next);
    await user.save();
    return user.addresses.map((addr) => toAddressDto(addr as AddressRecord));
  },

  async deleteAddress(userId, addressId) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(addressId)) {
      return null;
    }
    const user = await UserModel.findById(userId);
    if (!user) return null;

    const current = extractStoredAddresses(user.addresses);
    const next = applyDeleteAddress(current, addressId);
    if (!next) return null;

    user.addresses = toSubdocumentAddresses(next);
    await user.save();
    return user.addresses.map((addr) => toAddressDto(addr as AddressRecord));
  },

  async setDefaultAddress(userId, addressId) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(addressId)) {
      return null;
    }
    const user = await UserModel.findById(userId);
    if (!user) return null;

    const current = extractStoredAddresses(user.addresses);
    const next = applySetDefaultAddress(current, addressId);
    if (!next) return null;

    user.addresses = toSubdocumentAddresses(next);
    await user.save();
    return user.addresses.map((addr) => toAddressDto(addr as AddressRecord));
  },

  async updateSettings(userId, input) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId)) return null;
    const user = await UserModel.findById(userId);
    if (!user) return null;

    const currentSettings = user.settings ?? {
      communication: { ...DEFAULT_ACCOUNT_SETTINGS.communication },
      preferences: { ...DEFAULT_ACCOUNT_SETTINGS.preferences },
    };
    user.settings = {
      communication: input.communication
        ? { ...input.communication }
        : { ...currentSettings.communication },
      preferences: input.preferences
        ? { ...input.preferences }
        : { ...currentSettings.preferences },
      passwordUpdatedAt: currentSettings.passwordUpdatedAt,
    };
    await user.save();

    return {
      settings: toSettingsDto(user.settings),
      ...(user.settings.passwordUpdatedAt
        ? { passwordUpdatedAt: formatOrderDate(user.settings.passwordUpdatedAt) }
        : {}),
    };
  },

  async updatePassword(userId, passwordHash, updatedAt) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId)) return null;
    const user = await UserModel.findById(userId);
    if (!user) return null;

    user.passwordHash = passwordHash;
    if (!user.settings) {
      user.settings = {
        communication: { ...DEFAULT_ACCOUNT_SETTINGS.communication },
        preferences: { ...DEFAULT_ACCOUNT_SETTINGS.preferences },
        passwordUpdatedAt: updatedAt,
      };
    } else {
      user.settings.passwordUpdatedAt = updatedAt;
    }
    await user.save();

    return { passwordUpdatedAt: formatOrderDate(updatedAt) };
  },
};
