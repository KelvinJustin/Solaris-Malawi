import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import {
  AccountStatus,
  MerchantApiKeyEnvironment,
  MerchantApiKeyStatus,
} from '../generated/prisma/enums.js';
import { MerchantApiCryptoService } from './merchant-api-crypto.service.js';

@Injectable()
export class MerchantApiKeysService {
  constructor(
    private readonly database: DatabaseService,
    private readonly crypto: MerchantApiCryptoService,
    private readonly configService: ConfigService,
  ) {}

  private assertUuid(id: string): void {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      throw new NotFoundException('Merchant API credential not found.');
    }
  }

  async create(
    merchantId: string,
    input: {
      name?: string;
      environment: MerchantApiKeyEnvironment;
      expiresAt?: string;
    },
  ) {
    const merchant = await this.database.merchant.findUnique({
      where: { id: merchantId },
      include: { profile: { select: { accountStatus: true } } },
    });
    if (!merchant || merchant.deletedAt) {
      throw new ForbiddenException('Merchant account is not active.');
    }
    if (merchant.profile?.accountStatus === AccountStatus.SUSPENDED) {
      throw new ForbiddenException('Merchant account is suspended.');
    }
    if (
      input.environment === MerchantApiKeyEnvironment.LIVE &&
      merchant.profile?.accountStatus !== AccountStatus.APPROVED
    ) {
      throw new ForbiddenException(
        'Live merchant API credentials require an approved merchant account.',
      );
    }

    let expiresAt: Date | null = null;
    if (input.expiresAt) {
      expiresAt = new Date(input.expiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
        throw new BadRequestException(
          'Credential expiration must be a future date.',
        );
      }
    }

    const prefix =
      input.environment === MerchantApiKeyEnvironment.LIVE ? 'live' : 'test';
    const keyId = `sk_${prefix}_${randomBytes(12).toString('hex')}`;
    const secret = this.crypto.generateSecret();
    const encrypted = this.crypto.encrypt(secret);
    const apiKey = `${keyId}.${secret}`;

    const credential = await this.database.merchantApiKey.create({
      data: {
        merchantId,
        keyId,
        secretCiphertext: encrypted.ciphertext,
        secretIv: encrypted.iv,
        secretAuthTag: encrypted.authTag,
        secretFingerprint: this.crypto.fingerprint(apiKey),
        environment: input.environment,
        name: input.name?.trim() || null,
        expiresAt,
        secretKeyVersion: 1,
      },
    });

    return {
      id: credential.id,
      keyId: credential.keyId,
      secret,
      apiKey,
      environment: credential.environment,
      name: credential.name,
      expiresAt: credential.expiresAt,
      createdAt: credential.createdAt,
    };
  }

  async list(merchantId: string) {
    const credentials = await this.database.merchantApiKey.findMany({
      where: { merchantId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        keyId: true,
        name: true,
        environment: true,
        status: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });
    return credentials;
  }

  async get(merchantId: string, id: string) {
    this.assertUuid(id);
    const credential = await this.database.merchantApiKey.findFirst({
      where: { id, merchantId },
      select: {
        id: true,
        keyId: true,
        name: true,
        environment: true,
        status: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });
    if (!credential) {
      throw new NotFoundException('Merchant API credential not found.');
    }
    return credential;
  }

  async revoke(merchantId: string, id: string) {
    this.assertUuid(id);
    const credential = await this.database.merchantApiKey.findFirst({
      where: { id, merchantId },
      select: { id: true, status: true },
    });
    if (!credential) {
      throw new NotFoundException('Merchant API credential not found.');
    }
    if (credential.status === MerchantApiKeyStatus.REVOKED) {
      return { id: credential.id, revoked: true };
    }
    await this.database.merchantApiKey.update({
      where: { id: credential.id },
      data: {
        status: MerchantApiKeyStatus.REVOKED,
        revokedAt: new Date(),
      },
    });
    return { id: credential.id, revoked: true };
  }
}
