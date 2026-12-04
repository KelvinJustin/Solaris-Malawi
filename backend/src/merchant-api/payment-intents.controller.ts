import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CreateTransactionDto } from '../transactions/dto/create-transaction.dto.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { MerchantApiAuthGuard } from './merchant-api-auth.guard.js';
import { CurrentMerchantApi } from './current-merchant-api.decorator.js';
import type { AuthenticatedMerchantApi } from './interfaces/authenticated-merchant-api.interface.js';

@UseGuards(MerchantApiAuthGuard)
@Controller('payment-intents')
export class PaymentIntentsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Post()
  async create(
    @CurrentMerchantApi() merchant: AuthenticatedMerchantApi,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() dto: CreateTransactionDto,
  ) {
    const payment = await this.transactionsService.create(
      merchant.merchantId,
      idempotencyKey,
      dto,
    );
    const {
      publicReference,
      checkout_url,
      expires_at,
      ...paymentDetails
    } = payment;

    return {
      id: publicReference,
      ...paymentDetails,
      checkout_url,
      expires_at,
    };
  }

  @Get(':id')
  findOne(
    @CurrentMerchantApi() merchant: AuthenticatedMerchantApi,
    @Param('id') id: string,
  ) {
    return this.transactionsService.findOneForMerchantApi(
      merchant.merchantId,
      id,
    );
  }
}
