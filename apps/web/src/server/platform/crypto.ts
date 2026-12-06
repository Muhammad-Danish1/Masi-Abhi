import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

/**
 * Field-level encryption for CNICs and other identity numbers.
 *
 * - `encrypt` → `v1.<iv>.<tag>.<ciphertext>` (AES-256-GCM, base64url parts).
 *   The version prefix lets keys rotate: add a key, encrypt with the newest,
 *   decrypt with whichever version the value names.
 * - `hash` → keyed HMAC-SHA256, stable for equal inputs, used for uniqueness
 *   and blacklist checks without decrypting.
 */
export interface DataCrypto {
  encrypt(plain: string): string;
  decrypt(sealed: string): string;
  hash(value: string): string;
  /** URL-safe random token (invites, check-in codes are separate). */
  randomToken(bytes?: number): string;
  /** One-way hash for tokens we only need to compare (invite links). */
  hashToken(token: string): string;
}

export interface CryptoKeys {
  /** Version → 32-byte key. The highest version encrypts. */
  encryptionKeys: Record<number, Buffer>;
  hashKey: Buffer;
}

const ALGORITHM = 'aes-256-gcm';
const b64 = (buf: Buffer) => buf.toString('base64url');

export function createDataCrypto({ encryptionKeys, hashKey }: CryptoKeys): DataCrypto {
  const versions = Object.keys(encryptionKeys).map(Number);
  if (versions.length === 0) throw new Error('At least one encryption key is required');
  const current = Math.max(...versions);
  for (const [version, key] of Object.entries(encryptionKeys)) {
    if (key.length !== 32) throw new Error(`Encryption key v${version} must be 32 bytes`);
  }

  return {
    encrypt(plain) {
      const iv = randomBytes(12);
      const cipher = createCipheriv(ALGORITHM, encryptionKeys[current] as Buffer, iv);
      const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      return `v${current}.${b64(iv)}.${b64(cipher.getAuthTag())}.${b64(ciphertext)}`;
    },
    decrypt(sealed) {
      const [versionPart, iv, tag, ciphertext] = sealed.split('.');
      const key = encryptionKeys[Number(versionPart?.slice(1))];
      if (!key || !iv || !tag || ciphertext === undefined)
        throw new Error('Malformed sealed value');
      const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    },
    hash(value) {
      return createHmac('sha256', hashKey).update(value).digest('hex');
    },
    randomToken(bytes = 32) {
      return b64(randomBytes(bytes));
    },
    hashToken(token) {
      return createHash('sha256').update(token).digest('hex');
    },
  };
}

/** Fixed keys for local development and tests. Never used when deployed. */
export const DEVELOPMENT_KEYS: CryptoKeys = {
  encryptionKeys: { 1: Buffer.alloc(32, 7) },
  hashKey: Buffer.alloc(32, 9),
};
