import { describe, expect, it } from 'vitest';
import { createDataCrypto, DEVELOPMENT_KEYS } from './crypto';

describe('data crypto', () => {
  const crypto = createDataCrypto(DEVELOPMENT_KEYS);

  it('round-trips and uses a fresh IV each time', () => {
    const a = crypto.encrypt('3520212345678');
    const b = crypto.encrypt('3520212345678');
    expect(a).not.toBe(b);
    expect(a.startsWith('v1.')).toBe(true);
    expect(crypto.decrypt(a)).toBe('3520212345678');
  });

  it('decrypts values sealed with an older key after rotation', () => {
    const old = crypto.encrypt('3520212345678');
    const rotated = createDataCrypto({
      ...DEVELOPMENT_KEYS,
      encryptionKeys: { ...DEVELOPMENT_KEYS.encryptionKeys, 2: Buffer.alloc(32, 3) },
    });
    expect(rotated.decrypt(old)).toBe('3520212345678');
    expect(rotated.encrypt('x').startsWith('v2.')).toBe(true);
  });

  it('rejects tampered ciphertext', () => {
    const sealed = crypto.encrypt('secret');
    const tampered = sealed.slice(0, -2) + (sealed.endsWith('A') ? 'BB' : 'AA');
    expect(() => crypto.decrypt(tampered)).toThrow();
  });

  it('hashes deterministically with the key', () => {
    expect(crypto.hash('3520212345678')).toBe(crypto.hash('3520212345678'));
    const other = createDataCrypto({ ...DEVELOPMENT_KEYS, hashKey: Buffer.alloc(32, 1) });
    expect(other.hash('3520212345678')).not.toBe(crypto.hash('3520212345678'));
  });
});
