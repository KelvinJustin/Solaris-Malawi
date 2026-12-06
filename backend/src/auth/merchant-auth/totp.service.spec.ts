import { ConfigService } from '@nestjs/config';
import { generate } from 'otplib';
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { TotpService } from './totp.service.js';

describe('TotpService', () => {
  it('encrypts enrollment secrets and rejects reuse of an accepted time step', async () => {
    const key = randomBytes(32).toString('base64');
    const service = new TotpService({
      get: () => key,
    } as ConfigService);
    const setup = await service.createSetup('merchant@example.com');

    expect(setup.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(
      service.decryptSecret(
        setup.encryptedSecret.secretCiphertext,
        setup.encryptedSecret.secretIv,
        setup.encryptedSecret.secretAuthTag,
      ),
    ).toBe(setup.secret);

    const code = await generate({ secret: setup.secret });
    const acceptedStep = await service.verifyCode(code, setup.secret);

    expect(acceptedStep).not.toBeNull();
    expect(
      await service.verifyCode(code, setup.secret, acceptedStep ?? undefined),
    ).toBeNull();
  });
});
