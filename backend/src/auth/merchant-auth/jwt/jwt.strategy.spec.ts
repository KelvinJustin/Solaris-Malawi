import { describe, expect, it, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DatabaseService } from '../../../database/database.service.js';
import { JwtStrategy } from './jwt.strategy.js';

describe('Merchant JWT strategy', () => {
  it('rejects malformed UUID claims before querying Prisma', async () => {
    const database = {
      revokedToken: { findUnique: vi.fn() },
      merchant: { findUnique: vi.fn() },
    };
    const config = {
      getOrThrow: vi.fn().mockReturnValue('test-secret'),
    };
    const strategy = new JwtStrategy(
      config as unknown as ConfigService,
      database as unknown as DatabaseService,
    );

    await expect(
      strategy.validate({
        sub: 'not-a-uuid',
        email: 'merchant@example.com',
        jti: 'local-smoke-jti',
        exp: Math.floor(Date.now() / 1000) + 300,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(database.revokedToken.findUnique).not.toHaveBeenCalled();
    expect(database.merchant.findUnique).not.toHaveBeenCalled();
  });
});
