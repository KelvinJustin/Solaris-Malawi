import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaymentProvider } from '../../../generated/prisma/enums.js';
import { OneKhusaApiClient } from './onekhusa-api.client.js';
import { OneKhusaPaymentProviderAdapter } from './onekhusa-payment-provider.adapter.js';

afterEach(() => {
  vi.restoreAllMocks();
});

const initiationInput = {
  provider: PaymentProvider.AIRTEL_MONEY,
  transactionReference: 'sp_payment_123',
  attemptReference: 'attempt-uuid',
  providerRequestReference: '0123456789abcdef01234567',
  amountTambala: 12345,
  currency: 'MWK' as const,
  phoneNumber: '+265991234567',
  description: 'Invoice 42',
};

function createAdapter(
  provider:
    | typeof PaymentProvider.AIRTEL_MONEY
    | typeof PaymentProvider.TN_MPAMBA = PaymentProvider.AIRTEL_MONEY,
  configOverrides: Record<string, string | number | undefined> = {},
) {
  const configValues: Record<string, string | number | undefined> = {
    'onekhusa.airtelConnectorId': 550044,
    'onekhusa.tnmConnectorId': 550045,
    'onekhusa.apiKey': 'sandbox-key',
    'onekhusa.apiSecret': 'sandbox-secret',
    'onekhusa.organisationId': 'sandbox-organisation',
    'onekhusa.merchantAccountNumber': 12345678,
    'onekhusa.capturedBy': 'payments@example.test',
    ...configOverrides,
  };
  const configService = {
    get: vi.fn((key: string) => configValues[key]),
  } as unknown as ConfigService;
  const client = {
    initiateDirectPush: vi.fn().mockResolvedValue({
      merchantAccountNumber: 12345678,
      sourceReferenceNumber: initiationInput.providerRequestReference,
      responseCode: 'I100',
      feeRuleCode: 'CC',
      transactionAmount: '123.45',
      totalCharges: '0',
      amountToPay: '123.45',
    }),
  } as unknown as OneKhusaApiClient;

  return {
    adapter: new OneKhusaPaymentProviderAdapter(client, configService, provider),
    client,
  };
}

describe('OneKhusaPaymentProviderAdapter', () => {
  it('maps Airtel initiation to the configured connector and MWK payload', async () => {
    const { adapter, client } = createAdapter();

    await expect(adapter.initiatePayment(initiationInput)).resolves.toEqual({
      outcome: 'ACCEPTED',
      providerReference: initiationInput.providerRequestReference,
    });

    expect(client.initiateDirectPush).toHaveBeenCalledWith(
      {
        connectorId: 550044,
        payerAccountNumber: '0991234567',
        sourceReferenceNumber: initiationInput.providerRequestReference,
        transactionDescription: 'Invoice 42',
        transactionAmount: '123.45',
      },
      'attempt-uuid',
    );
  });

  it('uses the TNM connector while keeping the transaction rail as TNM Mpamba', async () => {
    const { adapter, client } = createAdapter(PaymentProvider.TN_MPAMBA);

    await expect(
      adapter.initiatePayment({
        ...initiationInput,
        provider: PaymentProvider.TN_MPAMBA,
      }),
    ).resolves.toMatchObject({ outcome: 'ACCEPTED' });

    expect(client.initiateDirectPush).toHaveBeenCalledWith(
      expect.objectContaining({ connectorId: 550045 }),
      'attempt-uuid',
    );
  });

  it('rejects non-I100 initiation acknowledgements without claiming payment success', async () => {
    const { adapter, client } = createAdapter();
    vi.mocked(client.initiateDirectPush).mockResolvedValueOnce({
      merchantAccountNumber: 12345678,
      sourceReferenceNumber: initiationInput.providerRequestReference,
      responseCode: 'E307',
      feeRuleCode: 'CC',
      transactionAmount: '123.45',
      totalCharges: '0',
      amountToPay: '123.45',
    });

    await expect(adapter.initiatePayment(initiationInput)).resolves.toEqual({
      outcome: 'REJECTED',
      failureCode: 'ONEKHUSA_E307',
      failureMessage: 'OneKhusa rejected the payment prompt.',
    });
  });

  it('rejects missing connector configuration before making an API request', async () => {
    const { adapter, client } = createAdapter(
      PaymentProvider.AIRTEL_MONEY,
      { 'onekhusa.airtelConnectorId': undefined },
    );

    await expect(adapter.initiatePayment(initiationInput)).resolves.toMatchObject({
      outcome: 'REJECTED',
      failureCode: 'ONEKHUSA_CONNECTOR_NOT_CONFIGURED',
    });
    expect(client.initiateDirectPush).not.toHaveBeenCalled();
  });

  it('rejects invalid phone numbers before making an API request', async () => {
    const { adapter, client } = createAdapter();

    await expect(
      adapter.initiatePayment({
        ...initiationInput,
        phoneNumber: 'not-a-number',
      }),
    ).resolves.toMatchObject({
      outcome: 'REJECTED',
      failureCode: 'ONEKHUSA_INVALID_PAYER_NUMBER',
    });
    expect(client.initiateDirectPush).not.toHaveBeenCalled();
  });

  it('marks transport errors as unknown because dispatch may have occurred', async () => {
    const { adapter, client } = createAdapter();
    vi.mocked(client.initiateDirectPush).mockRejectedValueOnce(
      new Error('network timeout'),
    );

    await expect(adapter.initiatePayment(initiationInput)).resolves.toEqual({
      outcome: 'UNKNOWN',
      failureCode: 'ONEKHUSA_INITIATION_UNCONFIRMED',
      failureMessage:
        'OneKhusa did not return a definitive initiation result; payment requires reconciliation.',
    });
  });
});
