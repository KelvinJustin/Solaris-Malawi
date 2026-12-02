import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type RedisClientType } from 'redis';

@Injectable()
export class MerchantApiRedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MerchantApiRedisService.name);
  private client: RedisClientType | null = null;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const host = this.configService.get<string>('REDIS_HOST')?.trim() || '127.0.0.1';
    const port = Number(this.configService.get<string>('REDIS_PORT') ?? 6379);
    const password = this.configService.get<string>('REDIS_PASSWORD')?.trim();

    const client = createClient({
      socket: {
        host,
        port,
        reconnectStrategy: false,
      },
      password: password || undefined,
    });

    client.on('error', (error: Error) => {
      this.logger.error(`Merchant API Redis connection error: ${error.message}`);
    });

    this.client = client as RedisClientType;

    try {
      await client.connect();
      this.logger.log('Merchant API Redis nonce store connected.');
    } catch (error) {
      this.logger.error(
        `Merchant API Redis nonce store unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client?.isOpen) {
      await this.client.quit();
    }
  }

  async reserveNonce(keyId: string, nonce: string, ttlSeconds: number): Promise<boolean> {
    if (!this.client?.isReady) {
      throw new Error('Merchant API Redis nonce store is unavailable.');
    }

    const result = await this.client.set(
      `solaris:merchant-api:nonce:${keyId}:${nonce}`,
      '1',
      { NX: true, EX: ttlSeconds },
    );
    return result === 'OK';
  }
}
