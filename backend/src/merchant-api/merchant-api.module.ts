import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module.js';
import { AuthModule } from '../auth/merchant-auth/auth.module.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { MerchantApiKeysController } from './merchant-api-keys.controller.js';
import { MerchantApiController } from './merchant-api.controller.js';
import { MerchantApiKeysService } from './merchant-api-keys.service.js';
import { MerchantApiCryptoService } from './merchant-api-crypto.service.js';
import { MerchantApiAuthService } from './merchant-api-auth.service.js';
import { MerchantApiAuthGuard } from './merchant-api-auth.guard.js';
import { MerchantApiRedisService } from './redis/merchant-api-redis.service.js';
import { PaymentIntentsController } from './payment-intents.controller.js';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    AuthModule,
    TransactionsModule,
  ],
  controllers: [
    MerchantApiKeysController,
    MerchantApiController,
    PaymentIntentsController,
  ],
  providers: [
    MerchantApiKeysService,
    MerchantApiCryptoService,
    MerchantApiAuthService,
    MerchantApiAuthGuard,
    MerchantApiRedisService,
  ],
  exports: [MerchantApiKeysService, MerchantApiAuthService],
})
export class MerchantApiModule {}
