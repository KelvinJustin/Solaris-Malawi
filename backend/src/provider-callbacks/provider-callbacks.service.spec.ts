import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';

import {
  PaymentAttemptStatus,
  PaymentProvider,
  PaymentStatus,
  PaymentType,
} from '../generated/prisma/enums.js';
import { DatabaseService } from '../database/database.service.js';
import { CryptoLedgerPostingService } from '../ledger/crypto-ledger-posting.service.js';
import { LedgerPostingService } from '../ledger/ledger-posting.service.js';
import { ProviderCallbackStatus } from './dto/provider-callback.dto.js';
import { ProviderCallbacksService } from './provider-callbacks.service.js';

describe('ProviderCallbacksService', () => {
  let service: ProviderCallbacksService;

  const databaseService = {
    $transaction: vi.fn(),
    oneKhusaWebhookEvent: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    cryptoPaymentDetail: {
      findUnique: vi.fn(),
    },
    cryptoPaymentIpnEvent: {
      create: vi.fn(),
    },
  };

  const ledgerPostingService = {
    postSuccessfulPayment: vi.fn(),
    reverseSuccessfulPayment: vi.fn(),
  };

  const cryptoLedgerPostingService = {
    postSuccessfulCryptoPayment: vi.fn(),
  };

  const configService = {
    get: vi.fn((key: string) => {
      const values: Record<string, unknown> = {
        'onekhusa.webhookSuccessSecret': 'success-secret',
        'onekhusa.webhookFailedSecret': 'failed-secret',
        'onekhusa.webhookReversedSecret': 'reversed-secret',
        'onekhusa.merchantAccountNumber': 54625678,
        'onekhusa.airtelConnectorId': 550044,
        'onekhusa.tnmConnectorId': 550045,
      };
      return values[key];
    }),
    getOrThrow: vi.fn((key: string) =>
      key === 'nowpayments.cryptoFeeBps' ? 250 : undefined,
    ),
  };

  const transactionClient = {
    cryptoPaymentDetail: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    paymentAttempt: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    paymentTransaction: {
      updateMany: vi.fn(),
    },
    oneKhusaWebhookEvent: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  };

  const makeSignedCallback = (body: Record<string, unknown>, timestamp = String(Date.now())) => {
    const rawBody = Buffer.from(JSON.stringify(body));
    const signature = createHmac('sha256', 'local-development-secret')
      .update(`${timestamp}.${rawBody.toString('utf8')}`)
      .digest('hex');

    return { rawBody, timestamp, signature };
  };

  const makeSignedOneKhusaCallback = (
    event:
      | 'pushpayment.success'
      | 'pushpayment.failed'
      | 'pushpayment.reversed',
    payload: Record<string, unknown>,
  ) => {
    const rawBody = Buffer.from(JSON.stringify(payload));
    const secret =
      event === 'pushpayment.success'
        ? 'success-secret'
        : event === 'pushpayment.failed'
          ? 'failed-secret'
          : 'reversed-secret';
    const signature = createHmac('sha512', secret)
      .update(rawBody)
      .digest('hex');
    return {
      event,
      signature,
      merchantAccountNumber: '54625678',
      rawBody,
      payload,
    };
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    ledgerPostingService.postSuccessfulPayment.mockResolvedValue({});
    ledgerPostingService.reverseSuccessfulPayment.mockResolvedValue({});
    process.env.SIGNING_SECRET = 'local-development-secret';
    process.env.NODE_ENV = 'test';

    databaseService.$transaction.mockImplementation(async (callback) => callback(transactionClient));
    transactionClient.oneKhusaWebhookEvent.findUnique.mockResolvedValue(null);
    transactionClient.oneKhusaWebhookEvent.create.mockResolvedValue({
      id: 'onekhusa-event-1',
    });
    transactionClient.oneKhusaWebhookEvent.update.mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProviderCallbacksService,
        {
          provide: LedgerPostingService,
          useValue: ledgerPostingService,
        },
        {
          provide: DatabaseService,
          useValue: databaseService,
        },
        {
          provide: CryptoLedgerPostingService,
          useValue: cryptoLedgerPostingService,
        },
        {
          provide: ConfigService,
          useValue: configService,
        },
      ],
    }).compile();

    service = module.get<ProviderCallbacksService>(ProviderCallbacksService);
  });

  it('accepts a valid successful callback and finalizes the payment attempt', async () => {
    const body = {
      event: 'payment.updated',
      providerReference: 'provider-ref-1',
      transactionReference: 'txn-123',
      attemptReference: 'attempt-123',
      amount: 25,
      currency: 'MWK',
      provider: PaymentProvider.TEST,
      status: ProviderCallbackStatus.SUCCESSFUL,
      occurredAt: '2025-01-01T00:00:00.000Z',
    };

    const { rawBody, timestamp, signature } = makeSignedCallback(body);

    transactionClient.paymentAttempt.findUnique.mockResolvedValue({
      id: 'attempt-123',
      status: PaymentAttemptStatus.PROCESSING,
      provider: PaymentProvider.TEST,
      providerReference: null,
      transaction: {
        id: 'txn-123',
        merchantId: 'merchant-123',
        publicReference: 'txn-123',
        provider: PaymentProvider.TEST,
        providerReference: null,
        paymentType: PaymentType.MWK,
        mwkDetail: {
          amountTambala: 2500,
          feeTambala: 0n,
          merchantNetTambala: 2500n,
          currency: 'MWK',
        },
        status: PaymentStatus.PROCESSING,
      },
    });
    transactionClient.paymentAttempt.updateMany.mockResolvedValue({ count: 1 });
    transactionClient.paymentTransaction.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      service.handleCallback({
        body: body as any,
        rawBody,
        timestamp,
        signature,
      }),
    ).resolves.toEqual({ received: true, duplicate: false });

    expect(transactionClient.paymentAttempt.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'attempt-123' }),
        data: expect.objectContaining({
          status: PaymentAttemptStatus.SUCCEEDED,
          providerReference: 'provider-ref-1',
        }),
      }),
    );

    expect(transactionClient.paymentTransaction.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'txn-123' }),
        data: expect.objectContaining({
          status: PaymentStatus.SUCCEEDED,
          providerReference: 'provider-ref-1',
        }),
      }),
    );
    expect(ledgerPostingService.postSuccessfulPayment).toHaveBeenCalledWith(
      transactionClient,
      expect.objectContaining({
        paymentId: 'txn-123',
        merchantId: 'merchant-123',
        provider: PaymentProvider.TEST,
        amountTambala: 2500n,
        feeTambala: 0n,
        merchantNetTambala: 2500n,
        source: 'CALLBACK',
      }),
    );
  });

  it('propagates ledger failures so payment and attempt updates roll back together', async () => {
    const body = {
      event: 'payment.updated',
      providerReference: 'provider-ref-1',
      transactionReference: 'txn-123',
      attemptReference: 'attempt-123',
      amount: 25,
      currency: 'MWK',
      provider: PaymentProvider.TEST,
      status: ProviderCallbackStatus.SUCCESSFUL,
      occurredAt: '2025-01-01T00:00:00.000Z',
    };
    const { rawBody, timestamp, signature } = makeSignedCallback(body);
    let rolledBack = false;
    databaseService.$transaction.mockImplementation(async (callback) => {
      try {
        return await callback(transactionClient);
      } catch (error) {
        rolledBack = true;
        throw error;
      }
    });
    transactionClient.paymentAttempt.findUnique.mockResolvedValue({
      id: 'attempt-123',
      status: PaymentAttemptStatus.PROCESSING,
      provider: PaymentProvider.TEST,
      providerReference: null,
      transaction: {
        id: 'txn-123',
        merchantId: 'merchant-123',
        publicReference: 'txn-123',
        provider: PaymentProvider.TEST,
        providerReference: null,
        paymentType: PaymentType.MWK,
        mwkDetail: {
          amountTambala: 2500,
          feeTambala: 0n,
          merchantNetTambala: 2500n,
          currency: 'MWK',
        },
        status: PaymentStatus.PROCESSING,
      },
    });
    transactionClient.paymentAttempt.updateMany.mockResolvedValue({ count: 1 });
    transactionClient.paymentTransaction.updateMany.mockResolvedValue({ count: 1 });
    ledgerPostingService.postSuccessfulPayment.mockRejectedValue(new Error('ledger unavailable'));

    await expect(service.handleCallback({ body: body as any, rawBody, timestamp, signature }))
      .rejects.toThrow('ledger unavailable');

    expect(transactionClient.paymentAttempt.updateMany).toHaveBeenCalled();
    expect(transactionClient.paymentTransaction.updateMany).toHaveBeenCalled();
    expect(rolledBack).toBe(true);
  });

  it('returns duplicate=true for a repeated callback with the same final state', async () => {
    const body = {
      event: 'payment.updated',
      providerReference: 'provider-ref-1',
      transactionReference: 'txn-123',
      attemptReference: 'attempt-123',
      amount: 25,
      currency: 'MWK',
      provider: PaymentProvider.TEST,
      status: ProviderCallbackStatus.SUCCESSFUL,
      occurredAt: '2025-01-01T00:00:00.000Z',
    };

    const { rawBody, timestamp, signature } = makeSignedCallback(body);

    transactionClient.paymentAttempt.findUnique.mockResolvedValue({
      id: 'attempt-123',
      status: PaymentAttemptStatus.SUCCEEDED,
      provider: PaymentProvider.TEST,
      providerReference: 'provider-ref-1',
      transaction: {
        id: 'txn-123',
        publicReference: 'txn-123',
        provider: PaymentProvider.TEST,
        providerReference: 'provider-ref-1',
        paymentType: PaymentType.MWK,
        mwkDetail: { amountTambala: 2500, currency: 'MWK' },
        status: PaymentStatus.SUCCEEDED,
      },
    });

    await expect(
      service.handleCallback({
        body: body as any,
        rawBody,
        timestamp,
        signature,
      }),
    ).resolves.toEqual({ received: true, duplicate: true });

    expect(transactionClient.paymentAttempt.updateMany).not.toHaveBeenCalled();
    expect(transactionClient.paymentTransaction.updateMany).not.toHaveBeenCalled();
    expect(ledgerPostingService.postSuccessfulPayment).not.toHaveBeenCalled();
  });

  it('posts only once for concurrent duplicate success callbacks', async () => {
    const body = {
      event: 'payment.updated',
      providerReference: 'provider-ref-1',
      transactionReference: 'txn-123',
      attemptReference: 'attempt-123',
      amount: 25,
      currency: 'MWK',
      provider: PaymentProvider.TEST,
      status: ProviderCallbackStatus.SUCCESSFUL,
      occurredAt: '2025-01-01T00:00:00.000Z',
    };
    const { rawBody, timestamp, signature } = makeSignedCallback(body);
    const processingRecord = {
      id: 'attempt-123',
      status: PaymentAttemptStatus.PROCESSING,
      provider: PaymentProvider.TEST,
      providerReference: null,
      transaction: {
        id: 'txn-123',
        merchantId: 'merchant-123',
        publicReference: 'txn-123',
        provider: PaymentProvider.TEST,
        providerReference: null,
        paymentType: PaymentType.MWK,
        mwkDetail: {
          amountTambala: 2500,
          feeTambala: 0n,
          merchantNetTambala: 2500n,
          currency: 'MWK',
        },
        status: PaymentStatus.PROCESSING,
      },
    };
    const succeededRecord = {
      ...processingRecord,
      status: PaymentAttemptStatus.SUCCEEDED,
      providerReference: 'provider-ref-1',
      transaction: {
        ...processingRecord.transaction,
        status: PaymentStatus.SUCCEEDED,
        providerReference: 'provider-ref-1',
      },
    };
    let lookupCount = 0;
    let attemptFinalized = false;
    let releaseTerminalRead!: () => void;
    const terminalReadReady = new Promise<void>((resolve) => {
      releaseTerminalRead = resolve;
    });
    transactionClient.paymentAttempt.findUnique.mockImplementation(async () => {
      lookupCount += 1;
      if (lookupCount <= 2) return processingRecord;
      await terminalReadReady;
      return succeededRecord;
    });
    transactionClient.paymentAttempt.updateMany.mockImplementation(async () => {
      if (attemptFinalized) return { count: 0 };
      attemptFinalized = true;
      return { count: 1 };
    });
    transactionClient.paymentTransaction.updateMany.mockImplementation(async () => {
      releaseTerminalRead();
      return { count: 1 };
    });

    const results = await Promise.all([
      service.handleCallback({ body: body as any, rawBody, timestamp, signature }),
      service.handleCallback({ body: body as any, rawBody, timestamp, signature }),
    ]);

    expect(results.map((result) => result.duplicate).sort((a, b) => Number(a) - Number(b))).toEqual([false, true]);
    expect(ledgerPostingService.postSuccessfulPayment).toHaveBeenCalledTimes(1);
  });

  it('does not post successful-payment entries for a failed outcome', async () => {
    const body = {
      event: 'payment.updated',
      providerReference: 'provider-ref-1',
      transactionReference: 'txn-123',
      attemptReference: 'attempt-123',
      amount: 25,
      currency: 'MWK',
      provider: PaymentProvider.TEST,
      status: ProviderCallbackStatus.FAILED,
      occurredAt: '2025-01-01T00:00:00.000Z',
      failureCode: 'DECLINED',
    };
    const { rawBody, timestamp, signature } = makeSignedCallback(body);
    transactionClient.paymentAttempt.findUnique.mockResolvedValue({
      id: 'attempt-123',
      status: PaymentAttemptStatus.PROCESSING,
      provider: PaymentProvider.TEST,
      providerReference: null,
      transaction: {
        id: 'txn-123',
        publicReference: 'txn-123',
        provider: PaymentProvider.TEST,
        providerReference: null,
        paymentType: PaymentType.MWK,
        mwkDetail: { amountTambala: 2500, currency: 'MWK' },
        status: PaymentStatus.PROCESSING,
      },
    });
    transactionClient.paymentAttempt.updateMany.mockResolvedValue({ count: 1 });
    transactionClient.paymentTransaction.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.handleCallback({ body: body as any, rawBody, timestamp, signature }))
      .resolves.toEqual({ received: true, duplicate: false });

    expect(ledgerPostingService.postSuccessfulPayment).not.toHaveBeenCalled();
  });

  it('rejects an unknown outcome without posting', async () => {
    const body = {
      event: 'payment.updated',
      providerReference: 'provider-ref-1',
      transactionReference: 'txn-123',
      attemptReference: 'attempt-123',
      amount: 25,
      currency: 'MWK',
      provider: PaymentProvider.TEST,
      status: 'UNKNOWN',
      occurredAt: '2025-01-01T00:00:00.000Z',
    };
    const { rawBody, timestamp, signature } = makeSignedCallback(body);

    await expect(service.handleCallback({ body: body as any, rawBody, timestamp, signature }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(databaseService.$transaction).not.toHaveBeenCalled();
    expect(ledgerPostingService.postSuccessfulPayment).not.toHaveBeenCalled();
  });

  it('rejects unsupported callback events before touching the database', async () => {
    const body = {
      event: 'payment.created',
      providerReference: 'provider-ref-1',
      transactionReference: 'txn-123',
      attemptReference: 'attempt-123',
      amount: 25,
      currency: 'MWK',
      provider: PaymentProvider.TEST,
      status: ProviderCallbackStatus.SUCCESSFUL,
      occurredAt: '2025-01-01T00:00:00.000Z',
    };

    const { rawBody, timestamp, signature } = makeSignedCallback(body);

    await expect(
      service.handleCallback({
        body: body as any,
        rawBody,
        timestamp,
        signature,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(transactionClient.paymentAttempt.findUnique).not.toHaveBeenCalled();
  });

  it('rejects stale or malformed callback timestamps', async () => {
    const body = {
      event: 'payment.updated',
      providerReference: 'provider-ref-1',
      transactionReference: 'txn-123',
      attemptReference: 'attempt-123',
      amount: 25,
      currency: 'MWK',
      provider: PaymentProvider.TEST,
      status: ProviderCallbackStatus.SUCCESSFUL,
      occurredAt: '2025-01-01T00:00:00.000Z',
    };

    const { rawBody } = makeSignedCallback(body, String(Date.now() - 10 * 60 * 1000));

    await expect(
      service.handleCallback({
        body: body as any,
        rawBody,
        timestamp: String(Date.now() - 10 * 60 * 1000),
        signature: 'deadbeef',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects invalid callback amounts that cannot be represented as tambala', async () => {
    const body = {
      event: 'payment.updated',
      providerReference: 'provider-ref-1',
      transactionReference: 'txn-123',
      attemptReference: 'attempt-123',
      amount: 25.123,
      currency: 'MWK',
      provider: PaymentProvider.TEST,
      status: ProviderCallbackStatus.SUCCESSFUL,
      occurredAt: '2025-01-01T00:00:00.000Z',
    };

    const { rawBody, timestamp, signature } = makeSignedCallback(body);

    await expect(
      service.handleCallback({
        body: body as any,
        rawBody,
        timestamp,
        signature,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(transactionClient.paymentAttempt.findUnique).not.toHaveBeenCalled();
  });

  it('rejects callbacks whose transaction or provider metadata do not match the stored records', async () => {
    const body = {
      event: 'payment.updated',
      providerReference: 'provider-ref-1',
      transactionReference: 'txn-123',
      attemptReference: 'attempt-123',
      amount: 25,
      currency: 'MWK',
      provider: PaymentProvider.TEST,
      status: ProviderCallbackStatus.SUCCESSFUL,
      occurredAt: '2025-01-01T00:00:00.000Z',
    };

    const { rawBody, timestamp, signature } = makeSignedCallback(body);

    transactionClient.paymentAttempt.findUnique.mockResolvedValue({
      id: 'attempt-123',
      status: PaymentAttemptStatus.PROCESSING,
      provider: PaymentProvider.AIRTEL_MONEY,
      providerReference: null,
      transaction: {
        id: 'txn-123',
        publicReference: 'txn-123',
        provider: PaymentProvider.TEST,
        providerReference: null,
        paymentType: PaymentType.MWK,
        mwkDetail: { amountTambala: 2500, currency: 'MWK' },
        status: PaymentStatus.PROCESSING,
      },
    });

    await expect(
      service.handleCallback({
        body: body as any,
        rawBody,
        timestamp,
        signature,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('finalizes a correlated OneKhusa success and posts the MWK ledger capture', async () => {
    const sourceReferenceNumber = 'd90c2a15e6324022a1807db7';
    const providerReference = '260921VK4NEG9V';
    const payload = {
      connectorId: 550044,
      sourceReferenceNumber,
      transactionReferenceNumber: providerReference,
      transactionAmount: 25,
      transactionStatusCode: 'S',
      responseCode: 'S100',
    };
    transactionClient.paymentAttempt.findMany.mockResolvedValue([
      {
        id: 'attempt-123',
        status: PaymentAttemptStatus.PROCESSING,
        provider: PaymentProvider.AIRTEL_MONEY,
        providerRequestReference: sourceReferenceNumber,
        providerReference: sourceReferenceNumber,
        transaction: {
          id: 'txn-123',
          publicReference: 'sp_payment-123',
          merchantId: 'merchant-123',
          provider: PaymentProvider.AIRTEL_MONEY,
          providerReference: sourceReferenceNumber,
          paymentType: PaymentType.MWK,
          status: PaymentStatus.PROCESSING,
          mwkDetail: {
            amountTambala: 2500,
            feeTambala: 0n,
            merchantNetTambala: 2500n,
            currency: 'MWK',
          },
        },
      },
    ]);
    transactionClient.paymentAttempt.updateMany.mockResolvedValue({ count: 1 });
    transactionClient.paymentTransaction.updateMany.mockResolvedValue({
      count: 1,
    });

    await expect(
      service.handleOneKhusaCallback(
        makeSignedOneKhusaCallback('pushpayment.success', payload),
      ),
    ).resolves.toEqual({
      received: true,
      duplicate: false,
      pendingReconciliation: false,
    });

    expect(ledgerPostingService.postSuccessfulPayment).toHaveBeenCalledWith(
      transactionClient,
      expect.objectContaining({
        paymentId: 'txn-123',
        provider: PaymentProvider.AIRTEL_MONEY,
        amountTambala: 2500n,
      }),
    );
    expect(transactionClient.oneKhusaWebhookEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          processingStatus: 'PROCESSED',
          paymentTransactionId: 'txn-123',
        }),
      }),
    );
  });

  it('records failed OneKhusa events without a source reference for reconciliation', async () => {
    const payload = {
      connectorId: 550044,
      merchantReferenceNumber: 'RAE-ABK-44728',
      transactionAmount: 25,
      transactionStatusCode: 'F',
      responseCode: 'E307',
      errorMessages: ['Transaction Not Found'],
    };

    await expect(
      service.handleOneKhusaCallback(
        makeSignedOneKhusaCallback('pushpayment.failed', payload),
      ),
    ).resolves.toEqual({
      received: true,
      duplicate: false,
      pendingReconciliation: true,
    });

    expect(transactionClient.paymentAttempt.findMany).not.toHaveBeenCalled();
    expect(transactionClient.oneKhusaWebhookEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          processingStatus: 'PENDING_RECONCILIATION',
        }),
      }),
    );
    expect(transactionClient.paymentTransaction.updateMany).not.toHaveBeenCalled();
  });

  it('reverses a successful OneKhusa payment and writes a compensating ledger posting', async () => {
    const sourceReferenceNumber = 'd90c2a15e6324022a1807db7';
    const providerReference = '260921VK4NEG9V';
    const payload = {
      connectorId: 550044,
      sourceReferenceNumber,
      transactionReferenceNumber: providerReference,
      transactionAmount: 25,
      transactionStatusCode: 'R',
      responseCode: 'S100',
    };
    transactionClient.paymentAttempt.findMany.mockResolvedValue([
      {
        id: 'attempt-123',
        status: PaymentAttemptStatus.SUCCEEDED,
        provider: PaymentProvider.AIRTEL_MONEY,
        providerRequestReference: sourceReferenceNumber,
        providerReference,
        transaction: {
          id: 'txn-123',
          publicReference: 'sp_payment-123',
          merchantId: 'merchant-123',
          provider: PaymentProvider.AIRTEL_MONEY,
          providerReference,
          paymentType: PaymentType.MWK,
          status: PaymentStatus.SUCCEEDED,
          mwkDetail: {
            amountTambala: 2500,
            feeTambala: 0n,
            merchantNetTambala: 2500n,
            currency: 'MWK',
          },
        },
      },
    ]);
    transactionClient.paymentAttempt.updateMany.mockResolvedValue({ count: 1 });
    transactionClient.paymentTransaction.updateMany.mockResolvedValue({
      count: 1,
    });

    await expect(
      service.handleOneKhusaCallback(
        makeSignedOneKhusaCallback('pushpayment.reversed', payload),
      ),
    ).resolves.toEqual({
      received: true,
      duplicate: false,
      pendingReconciliation: false,
    });

    expect(ledgerPostingService.reverseSuccessfulPayment).toHaveBeenCalledWith(
      transactionClient,
      {
        paymentId: 'txn-123',
        publicReference: 'sp_payment-123',
      },
    );
    expect(transactionClient.paymentTransaction.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: PaymentStatus.REVERSED }),
      }),
    );
  });

  it('rejects a OneKhusa callback with an invalid event signature before database access', async () => {
    const callback = makeSignedOneKhusaCallback('pushpayment.success', {
      connectorId: 550044,
      sourceReferenceNumber: 'd90c2a15e6324022a1807db7',
      transactionReferenceNumber: '260921VK4NEG9V',
      transactionAmount: 25,
      transactionStatusCode: 'S',
      responseCode: 'S100',
    });

    await expect(
      service.handleOneKhusaCallback({
        ...callback,
        signature: 'invalid',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(databaseService.$transaction).not.toHaveBeenCalled();
  });

  it('uses the configured NOWPayments fee and records the actual paid amount', async () => {
    const detail = {
      id: 'crypto-detail-1',
      transactionId: 'crypto-transaction-1',
      asset: 'BTC',
      network: null,
      providerCurrency: 'btc',
      actuallyPaidAmount: null,
      attempt: {
        id: 'crypto-attempt-1',
        status: PaymentAttemptStatus.PROCESSING,
        providerReference: 'np-payment-1',
      },
      transaction: {
        id: 'crypto-transaction-1',
        publicReference: 'crypto-ref-1',
        merchantId: 'merchant-1',
        provider: PaymentProvider.NOWPAYMENTS,
        paymentType: PaymentType.CRYPTO,
        status: PaymentStatus.PROCESSING,
      },
    };
    const payload = {
      payment_id: 'np-payment-1',
      payment_status: 'finished' as const,
      actually_paid: '0.00012',
    };
    databaseService.cryptoPaymentDetail.findUnique.mockResolvedValue(detail);
    databaseService.cryptoPaymentIpnEvent.create.mockResolvedValue({});
    transactionClient.cryptoPaymentDetail.findUnique.mockResolvedValue(detail);
    transactionClient.cryptoPaymentDetail.update.mockResolvedValue({});
    transactionClient.paymentAttempt.updateMany.mockResolvedValue({ count: 1 });
    transactionClient.paymentTransaction.updateMany.mockResolvedValue({ count: 1 });
    cryptoLedgerPostingService.postSuccessfulCryptoPayment.mockResolvedValue({
      feeAmount: '0.000003',
      merchantNetAmount: '0.000117',
    });

    await expect(service.handleNowPaymentsCallback(payload)).resolves.toEqual({
      received: true,
      duplicate: false,
    });

    expect(cryptoLedgerPostingService.postSuccessfulCryptoPayment).toHaveBeenCalledWith(
      transactionClient,
      expect.objectContaining({
        paymentId: 'crypto-transaction-1',
        asset: 'BTC',
        network: null,
        actuallyPaidAmount: '0.00012',
        feeBps: 250,
      }),
    );
    expect(transactionClient.cryptoPaymentDetail.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lastReportedStatus: 'finished',
          actuallyPaidAmount: '0.00012',
        }),
      }),
    );
    expect(transactionClient.cryptoPaymentDetail.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: {
          actuallyPaidAmount: '0.00012',
          feeAmount: '0.000003',
          merchantNetAmount: '0.000117',
        },
      }),
    );
  });
});
