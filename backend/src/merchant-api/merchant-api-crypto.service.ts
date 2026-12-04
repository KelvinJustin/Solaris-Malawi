import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

@Injectable()
export class MerchantApiCryptoService {
  constructor(private readonly configService: ConfigService) {}

  private getEncryptionKey(): Buffer {
    const encoded = this.configService
      .get<string>('MERCHANT_API_SECRET_ENCRYPTION_KEY')
      ?.trim();
    if (!encoded) {
      throw new InternalServerErrorException(
        'Merchant API secret encryption is not configured.',
      );
    }

    let key: Buffer;
    try {
      key = Buffer.from(encoded, 'base64');
    } catch {
      throw new InternalServerErrorException(
        'Merchant API secret encryption key is invalid.',
      );
    }
    if (key.length !== 32 || key.toString('base64') !== encoded) {
      throw new InternalServerErrorException(
        'Merchant API secret encryption key must be exactly 32 bytes encoded in Base64.',
      );
    }
    return key;
  }

  generateSecret(): string {
    return randomBytes(32).toString('base64url');
  }

  fingerprint(secret: string): string {
    return createHash('sha256').update(secret).digest('hex');
  }

  verifyFingerprint(expectedHex: string, receivedHex: string): boolean {
    try {
      const expected = Buffer.from(expectedHex, 'hex');
      const received = Buffer.from(receivedHex, 'hex');
      return (
        expected.length === received.length &&
        timingSafeEqual(expected, received)
      );
    } catch {
      return false;
    }
  }

  encrypt(secret: string): {
    ciphertext: string;
    iv: string;
    authTag: string;
  } {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.getEncryptionKey(), iv);
    const ciphertext = Buffer.concat([
      cipher.update(secret, 'utf8'),
      cipher.final(),
    ]);
    return {
      ciphertext: ciphertext.toString('base64'),
      iv: iv.toString('base64'),
      authTag: cipher.getAuthTag().toString('base64'),
    };
  }

  decrypt(ciphertext: string, iv: string, authTag: string): string {
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.getEncryptionKey(),
        Buffer.from(iv, 'base64'),
      );
      decipher.setAuthTag(Buffer.from(authTag, 'base64'));
      const plain = Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64')),
        decipher.final(),
      ]);
      return plain.toString('utf8');
    } catch {
      throw new InternalServerErrorException(
        'Merchant API secret could not be decrypted.',
      );
    }
  }

  verifyHmac(expectedHex: string, receivedHex: string): boolean {
    try {
      const expected = Buffer.from(expectedHex, 'hex');
      const received = Buffer.from(receivedHex, 'hex');
      return (
        expected.length === received.length &&
        timingSafeEqual(expected, received)
      );
    } catch {
      return false;
    }
  }
}
