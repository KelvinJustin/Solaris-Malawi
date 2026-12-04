import {
  Logger,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';
import type { Request } from 'express';
import { DatabaseService } from '../database/database.service.js';
import {
  AccountStatus,
  MerchantApiKeyEnvironment,
  MerchantApiKeyStatus,
} from '../generated/prisma/enums.js';
import type { AuthenticatedMerchantApi } from './interfaces/authenticated-merchant-api.interface.js';
import { MerchantApiCryptoService } from './merchant-api-crypto.service.js';
import { MerchantApiRedisService } from './redis/merchant-api-redis.service.js';

const TIMESTAMP_TOLERANCE_SECONDS = 300;
const NONCE_TTL_SECONDS = 300;

@Injectable()
export class MerchantApiAuthService {
  private readonly logger = new Logger(MerchantApiAuthService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly crypto: MerchantApiCryptoService,
    private readonly redis: MerchantApiRedisService,
  ) {}

  async authenticate(request: Request): Promise<AuthenticatedMerchantApi> {
    const headers = request.headers;
    const authorization = this.header(headers.authorization);
    if (authorization?.startsWith('Bearer ')) {
      return this.authenticateBearer(authorization.slice('Bearer '.length).trim());
    }

    const keyId = this.header(headers['x-solaris-key-id']);
    const timestampText = this.header(headers['x-solaris-timestamp']);
    const nonce = this.header(headers['x-solaris-nonce']);
    const signature = this.header(headers['x-solaris-signature']);

    if (!keyId || !timestampText || !nonce || !signature) {
      this.logger.warn('Merchant API authentication rejected: missing authentication header.');
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }

    if (!/^sk_(test|live)_[a-f0-9]{24}$/.test(keyId)) {
      this.logger.warn('Merchant API authentication rejected: malformed key ID.');
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }
    if (!/^\d{10}$/.test(timestampText)) {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: malformed timestamp.');
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: malformed nonce.');
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }
    if (!/^[a-f0-9]{64}$/i.test(signature)) {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: malformed signature.');
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }

    const timestampSeconds = Number(timestampText);
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (
      !Number.isSafeInteger(timestampSeconds) ||
      Math.abs(nowSeconds - timestampSeconds) > TIMESTAMP_TOLERANCE_SECONDS
    ) {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: timestamp outside tolerance.');
      throw new UnauthorizedException('Merchant API authentication timestamp is invalid.');
    }

    const credential = await this.database.merchantApiKey.findUnique({
      where: { keyId },
      include: {
        merchant: {
          include: {
            profile: { select: { accountStatus: true } },
          },
        },
      },
    });

    if (
      !credential ||
      credential.status !== MerchantApiKeyStatus.ACTIVE ||
      (credential.expiresAt && credential.expiresAt <= new Date()) ||
      credential.merchant.deletedAt
    ) {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: inactive, expired, unknown, or deleted credential.');
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }

    if (
      credential.merchant.profile?.accountStatus === AccountStatus.SUSPENDED ||
      credential.merchant.profile?.accountStatus === AccountStatus.REJECTED
    ) {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: merchant is not usable.');
      throw new UnauthorizedException('Merchant API authentication is unavailable.');
    }

    const prefixEnvironment =
      keyId.startsWith('sk_live_')
        ? MerchantApiKeyEnvironment.LIVE
        : MerchantApiKeyEnvironment.TEST;
    if (credential.environment !== prefixEnvironment) {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: key environment mismatch.');
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }
    if (
      credential.environment === MerchantApiKeyEnvironment.LIVE &&
      credential.merchant.profile?.accountStatus !== AccountStatus.APPROVED
    ) {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: LIVE credential without approved merchant.');
      throw new UnauthorizedException('Live merchant API authentication is unavailable.');
    }

    let secret: string;
    try {
      secret = this.crypto.decrypt(
        credential.secretCiphertext,
        credential.secretIv,
        credential.secretAuthTag,
      );
    } catch {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: secret decryption failed.');
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }

    const rawBody =
      (request as Request & { rawBody?: Buffer }).rawBody ??
      Buffer.alloc(0);
    const bodyHash = createHash('sha256').update(rawBody).digest('hex');
    const method = request.method.toUpperCase();
    const pathAndQuery = request.originalUrl;
    const canonical = [
      timestampText,
      nonce,
      method,
      pathAndQuery,
      bodyHash,
    ].join('\n');
    const hmac = createHmac('sha256', secret)
      .update(canonical)
      .digest('hex');

    if (!this.crypto.verifyHmac(hmac, signature)) {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: HMAC signature mismatch.');
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }

    let reserved: boolean;
    try {
      reserved = await this.redis.reserveNonce(
        keyId,
        nonce,
        NONCE_TTL_SECONDS,
      );
    } catch {
      this.logger.warn({ keyId }, 'Merchant API replay protection unavailable.');
      throw new ServiceUnavailableException(
        'Merchant API replay protection is unavailable.',
      );
    }
    if (!reserved) {
      this.logger.warn({ keyId }, 'Merchant API authentication rejected: nonce already used.');
      throw new UnauthorizedException('Merchant API nonce has already been used.');
    }

    void this.database.merchantApiKey
      .update({
        where: { id: credential.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => undefined);

    return {
      merchantId: credential.merchantId,
      apiKeyId: keyId,
      apiKeyInternalId: credential.id,
      environment: credential.environment,
    };
  }

  private async authenticateBearer(
    apiKey: string,
  ): Promise<AuthenticatedMerchantApi> {
    const separatorIndex = apiKey.indexOf('.');
    if (separatorIndex <= 0) {
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }

    const keyId = apiKey.slice(0, separatorIndex);
    const secret = apiKey.slice(separatorIndex + 1);
    if (
      !/^sk_(test|live)_[a-f0-9]{24}$/.test(keyId) ||
      !/^[A-Za-z0-9_-]{43}$/.test(secret)
    ) {
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }

    const credential = await this.database.merchantApiKey.findUnique({
      where: { keyId },
      include: {
        merchant: {
          include: {
            profile: { select: { accountStatus: true } },
          },
        },
      },
    });

    if (
      !credential ||
      credential.status !== MerchantApiKeyStatus.ACTIVE ||
      (credential.expiresAt && credential.expiresAt <= new Date()) ||
      credential.merchant.deletedAt
    ) {
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }
    if (
      credential.merchant.profile?.accountStatus === AccountStatus.SUSPENDED ||
      credential.merchant.profile?.accountStatus === AccountStatus.REJECTED
    ) {
      throw new UnauthorizedException(
        'Merchant API authentication is unavailable.',
      );
    }

    const prefixEnvironment =
      keyId.startsWith('sk_live_')
        ? MerchantApiKeyEnvironment.LIVE
        : MerchantApiKeyEnvironment.TEST;
    if (credential.environment !== prefixEnvironment) {
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }
    if (
      credential.environment === MerchantApiKeyEnvironment.LIVE &&
      credential.merchant.profile?.accountStatus !== AccountStatus.APPROVED
    ) {
      throw new UnauthorizedException(
        'Live merchant API authentication is unavailable.',
      );
    }

    let storedSecret: string;
    try {
      storedSecret = this.crypto.decrypt(
        credential.secretCiphertext,
        credential.secretIv,
        credential.secretAuthTag,
      );
    } catch {
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }

    if (
      storedSecret !== secret ||
      !this.crypto.verifyFingerprint(
        credential.secretFingerprint,
        this.crypto.fingerprint(apiKey),
      )
    ) {
      throw new UnauthorizedException('Invalid merchant API authentication.');
    }

    void this.database.merchantApiKey
      .update({
        where: { id: credential.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => undefined);

    return {
      merchantId: credential.merchantId,
      apiKeyId: keyId,
      apiKeyInternalId: credential.id,
      environment: credential.environment,
    };
  }

  private header(value: string | string[] | undefined): string | undefined {
    if (typeof value !== 'string') return undefined;
    return value.trim();
  }
}
