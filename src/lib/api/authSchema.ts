import { z } from 'zod';
import { EMAIL_REGEX } from '@/models/subschemas';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_MAX_ERROR,
  PASSWORD_MIN_ERROR,
} from '@/lib/api/password';

const emailField = z
  .string({ error: 'Email address is required.' })
  .trim()
  .toLowerCase()
  .regex(EMAIL_REGEX, 'Please enter a valid email address.');

export const registerSchema = z.object({
  firstName: z
    .string({ error: 'First name is required.' })
    .trim()
    .min(1, 'First name is required.')
    .max(80, 'First name is too long.'),
  lastName: z
    .string({ error: 'Last name is required.' })
    .trim()
    .min(1, 'Last name is required.')
    .max(80, 'Last name is too long.'),
  email: emailField,
  phone: z.string().trim().max(40, 'Phone number is too long.').optional().default(''),
  password: z
    .string({ error: PASSWORD_MIN_ERROR })
    .min(MIN_PASSWORD_LENGTH, PASSWORD_MIN_ERROR)
    .max(MAX_PASSWORD_LENGTH, PASSWORD_MAX_ERROR)
    .refine((v) => v.trim().length >= MIN_PASSWORD_LENGTH, PASSWORD_MIN_ERROR),
  guestFavoriteIds: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
});

export const loginSchema = z.object({
  email: emailField,
  password: z
    .string({ error: 'Password is required.' })
    .min(1, 'Password is required.')
    .max(MAX_PASSWORD_LENGTH, 'Invalid credentials.'),
  guestFavoriteIds: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
});

export const profileUpdateSchema = z.object({
  firstName: z
    .string({ error: 'First name is required.' })
    .trim()
    .min(1, 'First name is required.')
    .max(80, 'First name is too long.'),
  lastName: z
    .string({ error: 'Last name is required.' })
    .trim()
    .min(1, 'Last name is required.')
    .max(80, 'Last name is too long.'),
  email: emailField,
  phone: z.string().trim().max(40, 'Phone number is too long.').optional().default(''),
  preferredPd: z
    .string()
    .trim()
    .max(40, 'Preferred PD note is too long.')
    .optional(),
});

export const addressInputSchema = z.object({
  label: z
    .string({ error: 'Address label is required.' })
    .trim()
    .min(1, 'Address label is required.')
    .max(40, 'Address label is too long.'),
  recipientName: z
    .string({ error: 'Recipient name is required.' })
    .trim()
    .min(1, 'Recipient name is required.')
    .max(100, 'Recipient name is too long.'),
  phone: z.string().trim().max(40, 'Phone number is too long.').optional().default(''),
  country: z
    .string({ error: 'Country is required.' })
    .trim()
    .min(1, 'Country is required.')
    .max(80, 'Country name is too long.'),
  street: z
    .string({ error: 'Street address is required.' })
    .trim()
    .min(1, 'Street address is required.')
    .max(160, 'Street address is too long.'),
  apartment: z
    .string()
    .trim()
    .max(80, 'Apartment/suite is too long.')
    .optional()
    .default(''),
  city: z
    .string({ error: 'City is required.' })
    .trim()
    .min(1, 'City is required.')
    .max(80, 'City name is too long.'),
  state: z
    .string({ error: 'State or region is required.' })
    .trim()
    .min(1, 'State or region is required.')
    .max(80, 'State or region is too long.'),
  zipCode: z
    .string({ error: 'Postal or ZIP code is required.' })
    .trim()
    .min(3, 'Postal or ZIP code must be at least 3 characters.')
    .max(20, 'Postal or ZIP code is too long.'),
  isDefault: z.boolean().optional().default(false),
});

export const settingsUpdateSchema = z
  .object({
    communication: z
      .object({
        marketingEmails: z.boolean(),
        orderUpdates: z.boolean(),
        promotionalNotifications: z.boolean(),
      })
      .optional(),
    preferences: z
      .object({
        currency: z.enum(['USD', 'CAD', 'EUR', 'GBP']),
        language: z.enum(['English (US)', 'English (UK)', 'French', 'Spanish']),
      })
      .optional(),
  })
  .refine((data) => Boolean(data.communication || data.preferences), {
    message: 'Provide communication or preference settings to update.',
  });

export const passwordChangeSchema = z
  .object({
    currentPassword: z
      .string({ error: 'Current password is required.' })
      .min(1, 'Current password is required.')
      .max(MAX_PASSWORD_LENGTH, 'Current password is invalid.'),
    newPassword: z
      .string({ error: PASSWORD_MIN_ERROR })
      .min(MIN_PASSWORD_LENGTH, PASSWORD_MIN_ERROR)
      .max(MAX_PASSWORD_LENGTH, PASSWORD_MAX_ERROR)
      .refine((v) => v.trim().length >= MIN_PASSWORD_LENGTH, PASSWORD_MIN_ERROR),
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'New password must differ from current password.',
    path: ['newPassword'],
  });
