import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import { MerchantApiAuthService } from './merchant-api-auth.service.js';

const testKeyId = ['sk', 'test', '0123456789abcdef01234567'].join('_');

function credential(overrides: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    keyId: testKeyId,
    merchantId: '22222222-2222-4222-8222-222222222222',
    environment: 'TEST',
    status: 'ACTIVE',
    expiresAt: null,
    secretCiphertext: 'ciphertext',
    secretIv: 'iv',
    secretAuthTag: 'tag',
    merchant: {
      deletedAt: null,
      profile: { accountStatus: 'APPROVED' },
    },
    ...overrides,
  };
}

function requestWithSignature(secret: string, body: unknown = {}) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = 'nonce-0123456789-ABC';
  const method = 'POST';
  const originalUrl = '/v1/merchant-api/checkout/sessions';
  const rawBody = Buffer.from(JSON.stringify(body));
  const bodyHash = createHash('sha256').update(rawBody).digest('hex');
  const canonical = [timestamp, nonce, method, originalUrl, bodyHash].join('\n');
  const signature = createHmac('sha256', secret).update(canonical).digest('hex');
  return {
    method,
    originalUrl,
    rawBody,
    headers: {
      'x-solaris-key-id': testKeyId,
      'x-solaris-timestamp': timestamp,
      'x-solaris-nonce': nonce,
      'x-solaris-signature': signature,
    },
  } as unknown as Request;
}

describe('MerchantApiAuthService', () => {
  it('authenticates a standard Bearer credential', async () => {
    const secret = 'A'.repeat(43);
    const apiKey = `${testKeyId}.${secret}`;
    const db = {
      merchantApiKey: {
        findUnique: vi.fn().mockResolvedValue(
          credential({
            secretFingerprint: 'fingerprint',
          }),
        ),
        update: vi.fn().mockResolvedValue({}),
      },
    };
    const crypto = {
      decrypt: vi.fn().mockReturnValue(
        apiKey.slice(apiKey.indexOf('.') + 1),
      ),
      fingerprint: vi.fn().mockReturnValue('computed-fingerprint'),
      verifyFingerprint: vi.fn().mockReturnValue(true),
    };
    const service = new MerchantApiAuthService(
      db as never,
      crypto as never,
      {} as never,
    );
    const request = {
      headers: { authorization: `Bearer ${apiKey}` },
    } as unknown as Request;

    await expect(service.authenticate(request)).resolves.toMatchObject({
      merchantId: '22222222-2222-4222-8222-222222222222',
      environment: 'TEST',
    });
  });

  it('authenticates a valid signature and reserves the nonce', async () => {
    const db = {
      merchantApiKey: {
        findUnique: vi.fn().mockResolvedValue(credential()),
        update: vi.fn().mockResolvedValue({}),
      },
    };
    const crypto = {
      decrypt: vi.fn().mockReturnValue('merchant-secret'),
      verifyHmac: vi.fn().mockReturnValue(true),
    };
    const redis = {
      reserveNonce: vi.fn().mockResolvedValue(true),
    };
    const service = new MerchantApiAuthService(
      db as never,
      crypto as never,
      redis as never,
    );

    const context = await service.authenticate(
      requestWithSignature('merchant-secret'),
    );

    expect(context.merchantId).toBe('22222222-2222-4222-8222-222222222222');
    expect(redis.reserveNonce).toHaveBeenCalledOnce();
  });

  it('rejects a signature for modified body bytes', async () => {
    const db = {
      merchantApiKey: {
        findUnique: vi.fn().mockResolvedValue(credential()),
        update: vi.fn(),
      },
    };
    const crypto = {
      decrypt: vi.fn().mockReturnValue('merchant-secret'),
      verifyHmac: vi.fn().mockReturnValue(false),
    };
    const redis = {
      reserveNonce: vi.fn().mockResolvedValue(true),
    };
    const service = new MerchantApiAuthService(
      db as never,
      crypto as never,
      redis as never,
    );

    await expect(
      service.authenticate(requestWithSignature('wrong-secret')),
    ).rejects.toThrow();
    expect(redis.reserveNonce).not.toHaveBeenCalled();
  });

  it('rejects nonce reuse', async () => {
    const db = {
      merchantApiKey: {
        findUnique: vi.fn().mockResolvedValue(credential()),
        update: vi.fn(),
      },
    };
    const crypto = {
      decrypt: vi.fn().mockReturnValue('merchant-secret'),
      verifyHmac: vi.fn().mockReturnValue(true),
    };
    const redis = {
      reserveNonce: vi.fn().mockResolvedValue(false),
    };
    const service = new MerchantApiAuthService(
      db as never,
      crypto as never,
      redis as never,
    );

    await expect(
      service.authenticate(requestWithSignature('merchant-secret')),
    ).rejects.toThrow(/nonce/i);
  });
});
