import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';

import { TransactionsController } from './transactions.controller.js';
import { TransactionsService } from './transactions.service.js';
import { PaymentStatus } from '../generated/prisma/enums.js';
import type { ListMerchantTransactionsDto } from '../merchant-api/dto/list-merchant-transactions.dto.js';

describe('TransactionsController', () => {
  let controller: TransactionsController;

  const transactionsService = {
    create: vi.fn(),
    getOverviewForMerchant: vi.fn(),
    findOne: vi.fn(),
    listForMerchantApi: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TransactionsController],
      providers: [
        {
          provide: TransactionsService,
          useValue: transactionsService,
        },
      ],
    }).compile();

    controller = module.get<TransactionsController>(TransactionsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('creates a payment for the authenticated merchant', async () => {
    const dto = {
      amountTambala: 2500,
      description: 'Coffee order',
    };
    const result = {
      publicReference: 'sp_123',
      status: 'CREATED',
      amountTambala: 2500,
      currency: 'MWK',
      checkout_url: 'https://checkout.example.com/checkout/token',
      expires_at: new Date('2025-01-01T00:00:00.000Z'),
    };

    transactionsService.create.mockResolvedValue(result);

    await expect(
      controller.create('merchant-123', 'idem-key', dto as any),
    ).resolves.toEqual(result);

    expect(transactionsService.create).toHaveBeenCalledWith(
      'merchant-123',
      'idem-key',
      dto,
    );
  });

  it('looks up a transaction by public reference for the authenticated merchant', async () => {
    const result = {
      id: 'txn-1',
      publicReference: 'sp_123',
      merchantId: 'merchant-123',
      status: 'CREATED',
    };

    transactionsService.findOne.mockResolvedValue(result);

    await expect(controller.findOne('merchant-123', 'sp_123')).resolves.toEqual(result);
    expect(transactionsService.findOne).toHaveBeenCalledWith('merchant-123', 'sp_123');
  });

  it('returns overview metrics for the authenticated merchant', async () => {
    const result = {
      totalPayments: 100,
      pendingPayments: 10,
      fiatBalances: [{ currency: 'MWK', amountMinorUnits: '500000' }],
      cryptoBalances: [],
    };
    transactionsService.getOverviewForMerchant.mockResolvedValue(result);

    await expect(controller.getOverview('merchant-123')).resolves.toEqual(result);
    expect(transactionsService.getOverviewForMerchant).toHaveBeenCalledWith(
      'merchant-123',
    );
  });

  it('returns the crypto payment options supported by the backend', async () => {
    await expect(controller.getPaymentOptions()).resolves.toEqual({
      crypto: expect.arrayContaining([
        { currency: 'usdttrc20', asset: 'USDT', network: 'TRC20' },
        { currency: 'btc', asset: 'BTC', network: null },
      ]),
    });
  });

  it('lists payments for the authenticated merchant', async () => {
    const query: ListMerchantTransactionsDto = {
      status: PaymentStatus.SUCCEEDED,
      limit: 10,
    };
    const result = { data: [], nextCursor: null };
    transactionsService.listForMerchantApi.mockResolvedValue(result);

    await expect(controller.list('merchant-123', query)).resolves.toEqual(
      result,
    );
    expect(transactionsService.listForMerchantApi).toHaveBeenCalledWith(
      'merchant-123',
      {
        status: 'SUCCEEDED',
        paymentMethod: undefined,
        reference: undefined,
        from: undefined,
        to: undefined,
        cursor: undefined,
        limit: 10,
      },
    );
  });
});