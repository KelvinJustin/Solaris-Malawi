import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CreateTransactionDto } from '../transactions/dto/create-transaction.dto.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { MerchantApiAuthGuard } from './merchant-api-auth.guard.js';
import { CurrentMerchantApi } from './current-merchant-api.decorator.js';
import type { AuthenticatedMerchantApi } from './interfaces/authenticated-merchant-api.interface.js';
import { ListMerchantTransactionsDto } from './dto/list-merchant-transactions.dto.js';

@UseGuards(MerchantApiAuthGuard)
@Controller('merchant-api')
export class MerchantApiController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Post('checkout/sessions')
  createCheckoutSession(
    @CurrentMerchantApi() merchant: AuthenticatedMerchantApi,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() dto: CreateTransactionDto,
  ) {
    return this.transactionsService.create(
      merchant.merchantId,
      idempotencyKey,
      dto,
    );
  }

  @Get('transactions')
  listTransactions(
    @CurrentMerchantApi() merchant: AuthenticatedMerchantApi,
    @Query() query: ListMerchantTransactionsDto,
  ) {
    return this.transactionsService.listForMerchantApi(
      merchant.merchantId,
      {
        status: query.status,
        paymentMethod: query.paymentMethod,
        reference: query.reference,
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
        cursor: query.cursor,
        limit: query.limit ?? 20,
      },
    );
  }

  @Get('checkout/sessions/:id')
  getCheckoutSession(
    @CurrentMerchantApi() merchant: AuthenticatedMerchantApi,
    @Param('id') id: string,
  ) {
    return this.transactionsService.findOneForMerchantApi(
      merchant.merchantId,
      id,
    );
  }

  @Get('transactions/:transactionId')
  getTransaction(
    @CurrentMerchantApi() merchant: AuthenticatedMerchantApi,
    @Param('transactionId') transactionId: string,
  ) {
    return this.transactionsService.findOneForMerchantApi(
      merchant.merchantId,
      transactionId,
    );
  }
}
