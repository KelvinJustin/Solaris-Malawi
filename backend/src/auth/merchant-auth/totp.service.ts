import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generateSecret, generateURI, verify } from 'otplib';
import QRCode from 'qrcode';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';

@Injectable()
export class TotpService {
  constructor(private readonly configService: ConfigService) {}

  async createSetup(email: string) {
    const secret = generateSecret();
    const uri = generateURI({
      issuer: 'Solaris Malawi',
      label: email,
      secret,
    });
    const qrCodeDataUrl = await QRCode.toDataURL(uri, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 256,
    });

    return {
      secret,
      qrCodeDataUrl,
      encryptedSecret: this.encryptSecret(secret),
    };
  }

  async verifyCode(
    code: string,
    secret: string,
    afterTimeStep?: number,
  ): Promise<number | null> {
    if (!/^\d{6}$/.test(code)) {
      return null;
    }

    const result = await verify({
      secret,
      token: code,
      epochTolerance: [30, 30],
      ...(afterTimeStep !== undefined ? { afterTimeStep } : {}),
    });
    return result.valid && 'timeStep' in result ? result.timeStep : null;
  }

  decryptSecret(ciphertext: string, iv: string, authTag: string): string {
    const key = this.getEncryptionKey();

    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(iv, 'base64'),
      );
      decipher.setAuthTag(Buffer.from(authTag, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new InternalServerErrorException(
        'The authenticator secret could not be decrypted.',
      );
    }
  }

  private encryptSecret(secret: string): {
    secretCiphertext: string;
    secretIv: string;
    secretAuthTag: string;
  } {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.getEncryptionKey(), iv);
    const ciphertext = Buffer.concat([
      cipher.update(secret, 'utf8'),
      cipher.final(),
    ]);

    return {
      secretCiphertext: ciphertext.toString('base64'),
      secretIv: iv.toString('base64'),
      secretAuthTag: cipher.getAuthTag().toString('base64'),
    };
  }

  private getEncryptionKey(): Buffer {
    const encoded = this.configService.get<string>('TOTP_ENCRYPTION_KEY')?.trim();
    if (!encoded) {
      throw new InternalServerErrorException(
        'TOTP_ENCRYPTION_KEY is not configured.',
      );
    }

    const key = Buffer.from(encoded, 'base64');
    if (key.length !== 32 || key.toString('base64') !== encoded) {
      throw new InternalServerErrorException(
        'TOTP_ENCRYPTION_KEY must be a Base64-encoded 32-byte key.',
      );
    }

    return key;
  }
}
