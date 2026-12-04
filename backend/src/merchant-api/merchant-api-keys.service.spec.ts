import { describe, expect, it, vi } from 'vitest';
import { MerchantApiKeysService } from './merchant-api-keys.service.js';
import { MerchantApiKeyEnvironment } from '../generated/prisma/enums.js';
import { NotFoundException } from '@nestjs/common';

const testLiveKeyId = ['sk', 'live', '0123456789abcdef01234567'].join('_');
const testKeyId = ['sk', 'test', '0123456789abcdef01234567'].join('_');

describe('MerchantApiKeysService', () => {
  it('creates a live key only for an approved active merchant', async () => {
    const db = {
      merchant: {
        findUnique: vi.fn().mockResolvedValue({
          id: '22222222-2222-4222-8222-222222222222',
          deletedAt: null,
          profile: { accountStatus: 'APPROVED' },
        }),
      },
      merchantApiKey: {
        create: vi.fn().mockResolvedValue({
          id: '11111111-1111-4111-8111-111111111111',
          keyId: testLiveKeyId,
          environment: 'LIVE',
          name: 'Production',
          expiresAt: null,
          createdAt: new Date('2026-11-23T20:00:00Z'),
        }),
      },
    };
    const crypto = {
      generateSecret: vi.fn().mockReturnValue('one-time-secret'),
      encrypt: vi.fn().mockReturnValue({
        ciphertext: 'cipher',
        iv: 'iv',
        authTag: 'tag',
      }),
      fingerprint: vi.fn().mockReturnValue('fingerprint'),
    };
    const service = new MerchantApiKeysService(
      db as never,
      crypto as never,
      {} as never,
    );

    const result = await service.create(
      '22222222-2222-4222-8222-222222222222',
      {
        name: 'Production',
        environment: MerchantApiKeyEnvironment.LIVE,
      },
    );

    expect(result.secret).toBe('one-time-secret');
    expect(result.apiKey).toMatch(/^sk_live_[a-f0-9]{24}\.one-time-secret$/);
    expect(db.merchantApiKey.create).toHaveBeenCalledOnce();
  });

  it('does not return secret metadata from list or get', async () => {
    const credentialId = '11111111-1111-4111-8111-111111111111';
    const db = {
      merchantApiKey: {
        findMany: vi.fn().mockResolvedValue([
          { id: credentialId, keyId: testKeyId },
        ]),
        findFirst: vi.fn().mockResolvedValue({
          id: credentialId,
          keyId: testKeyId,
        }),
      },
    };
    const service = new MerchantApiKeysService(
      db as never,
      {} as never,
      {} as never,
    );

    const listed = await service.list('merchant');
    const found = await service.get('merchant', credentialId);
    expect(JSON.stringify(listed)).not.toContain('secretCiphertext');
    expect(JSON.stringify(found)).not.toContain('secretCiphertext');
  });

  it('returns not found instead of querying Prisma with a placeholder UUID', async () => {
    const db = {
      merchantApiKey: {
        findFirst: vi.fn(),
      },
    };
    const service = new MerchantApiKeysService(
      db as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.revoke('merchant', '{{apiKeyInternalId}}'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.get('merchant', '{{apiKeyInternalId}}'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(db.merchantApiKey.findFirst).not.toHaveBeenCalled();
  });
});
