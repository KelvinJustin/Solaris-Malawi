import { describe, expect, it, vi } from 'vitest';
import {
  MerchantApiKeyEnvironment,
  PaymentProvider,
  PaymentType,
} from '../generated/prisma/enums.js';
import { PaymentIntentsController } from './payment-intents.controller.js';

describe('PaymentIntentsController', () => {
  it('returns MWK amounts in tambala without changing their meaning', async () => {
    const transactions = {
      create: vi.fn().mockResolvedValue({
        publicReference: 'sp_mwk_1',
        status: 'CREATED',
        amountTambala: 2500000,
        currency: 'MWK',
        checkout_url: 'https://checkout.example.test/checkout/token',
        expires_at: new Date('2026-12-04T01:00:00.000Z'),
      }),
    };
    const controller = new PaymentIntentsController(transactions as never);

    await expect(
      controller.create(
        {
          merchantId: 'merchant-1',
          apiKeyId: 'key-1',
          apiKeyInternalId: 'key-internal-1',
          environment: MerchantApiKeyEnvironment.TEST,
        },
        'order-1',
        { amountTambala: 2500000 },
      ),
    ).resolves.toEqual({
      id: 'sp_mwk_1',
      status: 'CREATED',
      amountTambala: 2500000,
      currency: 'MWK',
      checkout_url: 'https://checkout.example.test/checkout/token',
      expires_at: new Date('2026-12-04T01:00:00.000Z'),
    });
  });

  it('preserves crypto denomination fields in the response', async () => {
    const transactions = {
      create: vi.fn().mockResolvedValue({
        publicReference: 'sp_crypto_1',
        status: 'CREATED',
        paymentType: 'CRYPTO',
        provider: 'NOWPAYMENTS',
        asset: 'USDT',
        network: 'TRC20',
        amount: '25.75',
        checkout_url: 'https://checkout.example.test/checkout/token',
        expires_at: new Date('2026-12-04T01:00:00.000Z'),
      }),
    };
    const controller = new PaymentIntentsController(transactions as never);

    await expect(
      controller.create(
        {
          merchantId: 'merchant-1',
          apiKeyId: 'key-1',
          apiKeyInternalId: 'key-internal-1',
          environment: 'TEST' as never,
        },
        'order-2',
        {
          paymentType: PaymentType.CRYPTO,
          amount: '25.75',
          asset: 'USDT',
          provider: PaymentProvider.NOWPAYMENTS,
        },
      ),
    ).resolves.toMatchObject({
      id: 'sp_crypto_1',
      paymentType: 'CRYPTO',
      provider: 'NOWPAYMENTS',
      asset: 'USDT',
      network: 'TRC20',
      amount: '25.75',
      checkout_url: 'https://checkout.example.test/checkout/token',
    });
  });
});
