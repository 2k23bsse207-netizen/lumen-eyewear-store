import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { ApiError } from '@/lib/api/response';

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

export const PASSWORD_MIN_ERROR = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
export const PASSWORD_MAX_ERROR = `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

function deriveKey(
  password: string,
  salt: string,
  n: number,
  r: number,
  p: number,
  keylen: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password.normalize('NFKC'),
      salt,
      keylen,
      { N: n, r, p, maxmem: 64 * 1024 * 1024 },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      }
    );
  });
}

export async function hashPassword(plaintext: string): Promise<string> {
  if (typeof plaintext !== 'string' || plaintext.length < MIN_PASSWORD_LENGTH) {
    throw new ApiError(PASSWORD_MIN_ERROR, 400);
  }
  if (plaintext.length > MAX_PASSWORD_LENGTH) {
    throw new ApiError(PASSWORD_MAX_ERROR, 400);
  }

  const salt = randomBytes(SALT_BYTES).toString('base64url');
  const derived = await deriveKey(plaintext, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P, KEY_LENGTH);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('base64url')}`;
}

export async function verifyPassword(
  plaintext: string,
  storedHash: string
): Promise<boolean> {
  if (
    typeof plaintext !== 'string' ||
    plaintext.length === 0 ||
    plaintext.length > MAX_PASSWORD_LENGTH ||
    typeof storedHash !== 'string'
  ) {
    return false;
  }

  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }

  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedB64 = parts[5];

  if (
    !Number.isInteger(n) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    n < 1024 ||
    r < 1 ||
    p < 1 ||
    !salt ||
    !expectedB64
  ) {
    return false;
  }

  let expected: Buffer;
  try {
    expected = Buffer.from(expectedB64, 'base64url');
  } catch {
    return false;
  }
  if (expected.length === 0) return false;

  try {
    const derived = await deriveKey(plaintext, salt, n, r, p, expected.length);
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
