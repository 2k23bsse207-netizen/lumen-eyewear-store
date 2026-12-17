import type { Types } from 'mongoose';
import type { IUser, IUserAddress, IUserSettings } from '@/models/User';
import type {
  CustomerAccountSettings,
  DemoUser,
  SavedAddress,
} from '@/types/eyewear';
import { formatMemberSince } from '@/lib/api/dto/format';

export type UserRecord = IUser & {
  _id: Types.ObjectId | string;
  createdAt: Date;
};

export type AddressRecord = IUserAddress & { _id: Types.ObjectId | string };

/**
 * User model -> `DemoUser`. Never exposes `passwordHash`, `role`, `status`,
 * wishlist, or addresses (those come from their own mappers).
 */
export function toUserDto(user: UserRecord): DemoUser {
  return {
    id: String(user._id),
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phone: user.phone,
    ...(user.preferredPd ? { preferredPd: user.preferredPd } : {}),
    memberSince: formatMemberSince(user.createdAt),
  };
}

export function toAddressDto(address: AddressRecord): SavedAddress {
  return {
    id: String(address._id),
    label: address.label,
    recipientName: address.recipientName,
    phone: address.phone,
    country: address.country,
    street: address.street,
    apartment: address.apartment,
    city: address.city,
    state: address.state,
    zipCode: address.zipCode,
    isDefault: address.isDefault,
  };
}

export function toSettingsDto(settings: IUserSettings): CustomerAccountSettings {
  return {
    communication: { ...settings.communication },
    preferences: { ...settings.preferences },
  };
}
