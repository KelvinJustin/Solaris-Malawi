import { describe, expect, it } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { MerchantApiCryptoService } from './merchant-api-crypto.service.js';

function service() {
  const key = Buffer.alloc(32, 7).toString('base64');
  return new MerchantApiCryptoService({
    get: (name: string) =>
      name === 'MERCHANT_API_SECRET_ENCRYPTION_KEY' ? key : undefined,
  } as unknown as ConfigService);
}

describe('MerchantApiCryptoService', () => {
  it('encrypts and decrypts a generated secret', () => {
    const cryptoService = service();
    const secret = cryptoService.generateSecret();
    const encrypted = cryptoService.encrypt(secret);

    expect(encrypted.iv).not.toBe('');
    expect(encrypted.authTag).not.toBe('');
    expect(cryptoService.decrypt(
      encrypted.ciphertext,
      encrypted.iv,
      encrypted.authTag,
    )).toBe(secret);
  });

  it('uses a fresh IV and ciphertext for repeated encryption', () => {
    const cryptoService = service();
    const first = cryptoService.encrypt('merchant-secret');
    const second = cryptoService.encrypt('merchant-secret');

    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it('fails authenticated decryption when ciphertext is modified', () => {
    const cryptoService = service();
    const encrypted = cryptoService.encrypt('merchant-secret');
    const changed = `${encrypted.ciphertext.slice(0, -2)}AA`;

    expect(() =>
      cryptoService.decrypt(changed, encrypted.iv, encrypted.authTag),
    ).toThrow();
  });

  it('compares HMAC values with constant-time length checks', () => {
    const cryptoService = service();
    const value = 'a'.repeat(64);
    expect(cryptoService.verifyHmac(value, value)).toBe(true);
    expect(cryptoService.verifyHmac(value, 'b'.repeat(64))).toBe(false);
  });
});
