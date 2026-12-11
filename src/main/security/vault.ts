import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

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

// Fixed mask length avoids leaking actual password length before unlock.
export function formatPasswordHint(plainSecret: string): string {
  if (!plainSecret) {
    return '_____';
  }
  if (plainSecret.length === 1) {
    return `${plainSecret}_____`;
  }

  const first = plainSecret[0];
  const last = plainSecret[plainSecret.length - 1];
  return `${first}_____${last}`;
}
export function generateStrongPassword(length = 16): string {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lower = 'abcdefghijklmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*+-=';
  const all = `${upper}${lower}${digits}${symbols}`;

  const pick = (pool: string): string => {
    const idx = randomBytes(4).readUInt32BE(0) % pool.length;
    return pool.charAt(idx);
  };

  const chars: string[] = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBytes(4).readUInt32BE(0) % (i + 1);
    const left = chars[i] ?? '';
    const right = chars[j] ?? '';
    chars[i] = right;
    chars[j] = left;
  }

  return chars.join('');
}