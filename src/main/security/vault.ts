import { createCipheriv, createDecipheriv, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import type { PasswordGenerationOptions } from '../../shared/contracts';

export interface EncryptedPayload {
  version: 1;
  salt: string;
  iv: string;
  authTag: string;
  ciphertext: string;
}

export interface MasterPasswordRecord {
  salt: string;
  keyHash: string;
}

const KEY_LENGTH = 32;
const IV_LENGTH = 12;
const SALT_LENGTH = 16;

// Derive a 256-bit AES key from master key and per-record salt
function deriveAesKey(masterKey: string, saltHex: string): Buffer {
  return scryptSync(masterKey, Buffer.from(saltHex, 'hex'), KEY_LENGTH);
}

export function createMasterKeyRecord(masterKey: string): MasterPasswordRecord {
  if (!masterKey || masterKey.length < 6) {
    throw new Error('MASTER_KEY_TOO_SHORT');
  }

  const salt = randomBytes(SALT_LENGTH).toString('hex');
  const keyHash = deriveAesKey(masterKey, salt).toString('hex');

  return { salt, keyHash };
}

export function verifyMasterKey(masterKey: string, record: MasterPasswordRecord): boolean {
  const derived = deriveAesKey(masterKey, record.salt);
  const expected = Buffer.from(record.keyHash, 'hex');

  if (derived.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(derived, expected);
}

export function encryptSecret(plainSecret: string, masterKey: string): EncryptedPayload {
  if (!plainSecret) {
    throw new Error('EMPTY_SECRET');
  }

  const salt = randomBytes(SALT_LENGTH).toString('hex');
  const iv = randomBytes(IV_LENGTH);
  const key = deriveAesKey(masterKey, salt);

  // GCM provides confidentiality and integrity via authTag.
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    version: 1,
    salt,
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    ciphertext: encrypted.toString('hex'),
  };
}

export function decryptSecret(payload: EncryptedPayload, masterKey: string): string {
  const key = deriveAesKey(masterKey, payload.salt);
  const iv = Buffer.from(payload.iv, 'hex');
  const authTag = Buffer.from(payload.authTag, 'hex');
  const ciphertext = Buffer.from(payload.ciphertext, 'hex');

  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

// A constant hint avoids leaking any password characters or its length.
export function formatPasswordHint(_plainSecret: string): string {
  return '********';
}
export function generateStrongPassword(input: number | PasswordGenerationOptions = 16): string {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lower = 'abcdefghijklmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*+-=';
  const options = typeof input === 'number'
    ? { length: input, uppercase: true, lowercase: true, numbers: true, symbols: true }
    : input;
  const groups = [
    ...(options.uppercase ? [upper] : []),
    ...(options.lowercase ? [lower] : []),
    ...(options.numbers ? [digits] : []),
    ...(options.symbols ? [symbols] : []),
  ];
  if (!Number.isInteger(options.length) || options.length < 8 || options.length > 64
    || groups.length === 0 || groups.length > options.length) {
    throw new Error('INVALID_PASSWORD_OPTIONS');
  }
  const all = groups.join('');

  const pick = (pool: string): string => pool.charAt(randomInt(pool.length));

  const chars = groups.map(pick);
  while (chars.length < options.length) {
    chars.push(pick(all));
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const left = chars[i] ?? '';
    const right = chars[j] ?? '';
    chars[i] = right;
    chars[j] = left;
  }

  return chars.join('');
}