import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OneKhusaApiClient } from './onekhusa-api.client.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function createConfigService(): ConfigService {
  const configValues: Record<string, string | number> = {
    'onekhusa.baseUrl': 'https://sandbox.example.test/v1',
    'onekhusa.apiKey': 'test-api-key',
    'onekhusa.apiSecret': 'test-api-secret',
    'onekhusa.organisationId': 'test-organisation',
    'onekhusa.merchantAccountNumber': 12345678,
    'onekhusa.capturedBy': 'payments@example.test',
  };
  return {
    get: vi.fn((key: string) => configValues[key]),
  } as unknown as ConfigService;
}

function accessTokenResponse(expiresOn = new Date(Date.now() + 300_000)) {
  return new Response(
    JSON.stringify({
      accessToken: 'test-access-token',
      expiresOn: expiresOn.toISOString(),
      expiryInMinutes: 5,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function directPushResponse(sourceReferenceNumber: string) {
  return new Response(
    JSON.stringify({
      merchantAccountNumber: 12345678,
      sourceReferenceNumber,
      responseCode: 'I100',
      feeRuleCode: 'CC',
      transactionAmount: 100,
      totalCharges: 2.5,
      amountToPay: 102.5,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('OneKhusaApiClient', () => {
  it('authenticates and initiates a Direct Push with a stable idempotency key', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(accessTokenResponse())
      .mockResolvedValueOnce(directPushResponse('SOLARIS-REF-01'));
    vi.stubGlobal('fetch', fetchMock);
    const client = new OneKhusaApiClient(createConfigService());

    await expect(
      client.initiateDirectPush(
        {
          connectorId: 550044,
          payerAccountNumber: '0999000000',
          sourceReferenceNumber: 'SOLARIS-REF-01',
          transactionDescription: 'Solaris payment',
          transactionAmount: '100.00',
        },
        'attempt-idempotency-key',
      ),
    ).resolves.toEqual({
      merchantAccountNumber: 12345678,
      sourceReferenceNumber: 'SOLARIS-REF-01',
      responseCode: 'I100',
      feeRuleCode: 'CC',
      transactionAmount: '100',
      totalCharges: '2.5',
      amountToPay: '102.5',
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://sandbox.example.test/v1/account/getAccessToken',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          apiKey: 'test-api-key',
          apiSecret: 'test-api-secret',
          organisationId: 'test-organisation',
          merchantAccountNumber: 12345678,
        }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://sandbox.example.test/v1/collections/push/direct/initiate',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-access-token',
          'X-Idempotency-Key': 'attempt-idempotency-key',
        }),
        body: '{"merchantAccountNumber":12345678,"connectorId":550044,"payerAccountNumber":"0999000000","sourceReferenceNumber":"SOLARIS-REF-01","transactionDescription":"Solaris payment","transactionAmount":100.00,"capturedBy":"payments@example.test"}',
      }),
    );
  });

  it('shares concurrent token requests and caches the access token', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(accessTokenResponse())
      .mockResolvedValueOnce(directPushResponse('SOLARIS-REF-01'))
      .mockResolvedValueOnce(directPushResponse('SOLARIS-REF-02'));
    vi.stubGlobal('fetch', fetchMock);
    const client = new OneKhusaApiClient(createConfigService());

    await Promise.all([
      client.initiateDirectPush({
        connectorId: 1,
        payerAccountNumber: '0999000000',
        sourceReferenceNumber: 'SOLARIS-REF-01',
        transactionDescription: 'Payment one',
        transactionAmount: '10',
      }),
      client.initiateDirectPush({
        connectorId: 1,
        payerAccountNumber: '0999000000',
        sourceReferenceNumber: 'SOLARIS-REF-02',
        transactionDescription: 'Payment two',
        transactionAmount: '20',
      }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://sandbox.example.test/v1/account/getAccessToken',
    );
  });

  it('refreshes a token inside the expiry safety buffer', async () => {
    const now = 1_800_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        accessTokenResponse(new Date(now + 300_000)),
      )
      .mockResolvedValueOnce(directPushResponse('SOLARIS-REF-01'))
      .mockResolvedValueOnce(accessTokenResponse(new Date(now + 600_000)))
      .mockResolvedValueOnce(directPushResponse('SOLARIS-REF-02'));
    vi.stubGlobal('fetch', fetchMock);
    const client = new OneKhusaApiClient(createConfigService());

    const params = {
      connectorId: 1,
      payerAccountNumber: '0999000000',
      transactionDescription: 'Payment',
      transactionAmount: '10',
    };
    await client.initiateDirectPush({
      ...params,
      sourceReferenceNumber: 'SOLARIS-REF-01',
    });

    vi.spyOn(Date, 'now').mockReturnValue(now + 270_001);
    await client.initiateDirectPush({
      ...params,
      sourceReferenceNumber: 'SOLARIS-REF-02',
    });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[2][0]).toBe(
      'https://sandbox.example.test/v1/account/getAccessToken',
    );
  });

  it('rejects invalid source references before making provider requests', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const client = new OneKhusaApiClient(createConfigService());

    await expect(
      client.initiateDirectPush({
        connectorId: 1,
        payerAccountNumber: '0999000000',
        sourceReferenceNumber: 'tiny',
        transactionDescription: 'Payment',
        transactionAmount: '10',
      }),
    ).rejects.toThrow(
      'OneKhusa source reference must be 5 to 25 characters.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logs only safe response field names when OneKhusa rejects a request', async () => {
    const warning = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(accessTokenResponse())
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              errorCode: 'INVALID_CONNECTOR',
              errors: {
                connectorId: ['Invalid connector for account 12345678'],
                payerAccountNumber: ['Invalid payer 0999000000'],
              },
              apiSecret: 'must-not-be-logged',
            }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
    );
    const client = new OneKhusaApiClient(createConfigService());

    await expect(
      client.initiateDirectPush({
        connectorId: 550044,
        payerAccountNumber: '0999000000',
        sourceReferenceNumber: 'SOLARIS-REF-01',
        transactionDescription: 'Payment',
        transactionAmount: '10',
      }),
    ).rejects.toThrow('OneKhusa rejected the request (400).');

    const warningMessage = String(warning.mock.calls[0][0]);
    expect(warningMessage).toContain('error code: INVALID_CONNECTOR');
    expect(warningMessage).toContain(
      'validation fields: connectorId, payerAccountNumber',
    );
    expect(warningMessage).not.toContain('12345678');
    expect(warningMessage).not.toContain('0999000000');
    expect(warningMessage).not.toContain('must-not-be-logged');
  });

  it('rejects malformed token responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('{"accessToken":"token"}', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const client = new OneKhusaApiClient(createConfigService());

    await expect(
      client.initiateDirectPush({
        connectorId: 1,
        payerAccountNumber: '0999000000',
        sourceReferenceNumber: 'SOLARIS-REF-01',
        transactionDescription: 'Payment',
        transactionAmount: '10',
      }),
    ).rejects.toThrow(
      'OneKhusa returned an invalid access token response.',
    );
  });

  it('rejects an initiation acknowledgement for a different payment', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(accessTokenResponse())
        .mockResolvedValueOnce(directPushResponse('DIFFERENT-REF-01')),
    );
    const client = new OneKhusaApiClient(createConfigService());

    await expect(
      client.initiateDirectPush({
        connectorId: 1,
        payerAccountNumber: '0999000000',
        sourceReferenceNumber: 'SOLARIS-REF-01',
        transactionDescription: 'Payment',
        transactionAmount: '10',
      }),
    ).rejects.toThrow(
      'OneKhusa returned a Direct Push response for a different payment.',
    );
  });
});
