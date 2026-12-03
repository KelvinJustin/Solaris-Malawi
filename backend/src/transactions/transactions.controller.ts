import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  UseGuards,
  Param,
} from '@nestjs/common';

import { TransactionsService } from './transactions.service.js';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { JwtAuthGuard } from '../auth/merchant-auth/jwt-auth.guard.js';
import { CurrentUser } from '../auth/merchant-auth/current-user.decorator.js';
import { ArcjetGuard } from '../arcjet/arcjet.guard.js';
import { ListMerchantTransactionsDto } from '../merchant-api/dto/list-merchant-transactions.dto.js';
import { listNowPaymentsAssets } from '../ledger/crypto-asset.util.js';

@UseGuards(ArcjetGuard, JwtAuthGuard)
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  /**
   * Creates a payment transaction for the currently authenticated merchant.
   *
   * The session identity is authoritative; the request body carries only the
   * payment details. The idempotency key prevents accidental duplicate
   * submissions when a client retries the exact same request.
   */
  @Post()
  create(
    @CurrentUser('userId') merchantId: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() createTransactionDto: CreateTransactionDto,
  ) {
    return this.transactionsService.create(
      merchantId,
      idempotencyKey,
      createTransactionDto,
    );
  }

  @Get()
  list(
    @CurrentUser('userId') merchantId: string,
    @Query() query: ListMerchantTransactionsDto,
  ) {
    return this.transactionsService.listForMerchantApi(merchantId, {
      status: query.status,
      paymentMethod: query.paymentMethod,
      reference: query.reference,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      cursor: query.cursor,
      limit: query.limit ?? 20,
    });
  }

  @Get('overview')
  getOverview(@CurrentUser('userId') merchantId: string) {
    return this.transactionsService.getOverviewForMerchant(merchantId);
  }

  @Get('payment-options')
  getPaymentOptions() {
    return { crypto: listNowPaymentsAssets() };
  }

  /**
   * Retrieves a transaction by its public reference for the authenticated
   * merchant.
   */
  @Get(':reference')
  findOne(
    @CurrentUser('userId') merchantId: string,
    @Param('reference') reference: string,
  ) {
    return this.transactionsService.findOne(merchantId, reference);
  }
}
