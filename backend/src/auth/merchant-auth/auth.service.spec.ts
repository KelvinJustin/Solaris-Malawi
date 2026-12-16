import { Test, type TestingModule } from '@nestjs/testing';
import {
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import * as bcrypt from 'bcrypt';
import { createHash, createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from './auth.service.js';
import { TotpService } from './totp.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { EmailService } from '../../email/email.service.js';

vi.mock('@simplewebauthn/server', () => ({
  generateAuthenticationOptions: vi.fn(),
  generateRegistrationOptions: vi.fn(),
  verifyAuthenticationResponse: vi.fn(),
  verifyRegistrationResponse: vi.fn(),
}));

const OTP_SECRET = 'test-otp-secret';

function hashOtp(merchantId: string, code: string): string {
  return createHmac('sha256', OTP_SECRET)
    .update(`${merchantId}:${code}`)
    .digest('hex');
}

describe('AuthService', () => {
  let service: AuthService;
  let passwordHash: string;

  let database: {
    merchant: {
      create: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
    };
    merchantProfile: {
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    otpChallenge: {
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
    };
    merchantTwoFactor: {
      findUnique: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    merchantRecoveryCode: {
      findFirst: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      createMany: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    totpLoginChallenge: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    emailVerificationToken: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
    };
    passwordResetToken: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
    };
    merchantPasskey: {
      findUnique: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    webAuthnChallenge: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    revokedToken: {
      create: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  let emailService: {
    sendVerificationLink: ReturnType<typeof vi.fn>;
    sendPasswordResetLink: ReturnType<typeof vi.fn>;
    sendLoginCode: ReturnType<typeof vi.fn>;
    sendLoginAlert: ReturnType<typeof vi.fn>;
  };

  let jwtService: {
    signAsync: ReturnType<typeof vi.fn>;
  };

  let totpService: {
    createSetup: ReturnType<typeof vi.fn>;
    verifyCode: ReturnType<typeof vi.fn>;
    decryptSecret: ReturnType<typeof vi.fn>;
  };

  const password = 'Correct-password-123!';
  const merchantId = 'merchant-uuid-1';
  const email = 'merchant@example.com';
  const phone = '+265991234567';

  const verifiedMerchant = () => ({
    id: merchantId,
    name: 'Test Merchant',
    email,
    phone,
    passwordHash,
    loginAlertsEnabled: true,
    emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
    deletedAt: null,
    profile: {
      accountStatus: 'PENDING_SUBMISSION',
    },
  });

  const makeChallenge = (
    code: string,
    overrides: Record<string, unknown> = {},
  ) => ({
    id: 'otp-challenge-1',
    merchantId,
    purpose: 'LOGIN',
    codeHash: hashOtp(merchantId, code),
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    attempts: 0,
    consumedAt: null,
    createdAt: new Date(),
    ...overrides,
  });

  const makeVerificationToken = (
    overrides: Record<string, unknown> = {},
  ) => ({
    id: 'email-verification-token-1',
    merchantId,
    tokenHash: createHash('sha256').update('verification-token').digest('hex'),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    continueToLogin: false,
    consumedAt: null,
    createdAt: new Date(),
    ...overrides,
  });

  const makeWebAuthnChallenge = (
    overrides: Record<string, unknown> = {},
  ) => ({
    id: 'webauthn-challenge-1',
    challenge: 'authentication-challenge',
    merchantId: null,
    webauthnUserId: null,
    type: 'AUTHENTICATION',
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    consumedAt: null,
    createdAt: new Date(),
    ...overrides,
  });

  beforeEach(async () => {
    vi.clearAllMocks();

    // Use real bcrypt so password checks exercise the actual hash comparison.
    passwordHash = await bcrypt.hash(password, 4);

    database = {
      merchant: {
        create: vi.fn().mockResolvedValue({
          id: merchantId,
          name: 'Test Merchant',
          email,
          phone,
        }),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      merchantProfile: {
        create: vi.fn().mockResolvedValue({}),
        update: vi.fn().mockResolvedValue({}),
      },
      otpChallenge: {
        findFirst: vi.fn(),
        create: vi.fn().mockResolvedValue({
          id: 'otp-challenge-1',
        }),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      merchantTwoFactor: {
        findUnique: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        upsert: vi.fn().mockResolvedValue({}),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      merchantRecoveryCode: {
        findFirst: vi.fn(),
        count: vi.fn().mockResolvedValue(0),
        createMany: vi.fn().mockResolvedValue({ count: 10 }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      totpLoginChallenge: {
        findUnique: vi.fn(),
        create: vi.fn().mockResolvedValue({ id: 'totp-challenge-1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      emailVerificationToken: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn().mockResolvedValue({
          id: 'email-verification-token-1',
        }),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      passwordResetToken: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn().mockResolvedValue({
          id: 'password-reset-token-1',
        }),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      merchantPasskey: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue({ id: 'passkey-row-1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      webAuthnChallenge: {
        findUnique: vi.fn(),
        create: vi.fn().mockResolvedValue({ id: 'webauthn-challenge-1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      revokedToken: {
        create: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn(
        async (callback: (tx: typeof database) => unknown) => callback(database),
      ),
    };

    emailService = {
      sendVerificationLink: vi.fn().mockResolvedValue(undefined),
      sendPasswordResetLink: vi.fn().mockResolvedValue(undefined),
      sendLoginCode: vi.fn().mockResolvedValue(undefined),
      sendLoginAlert: vi.fn().mockResolvedValue(undefined),
    };

    jwtService = {
      signAsync: vi.fn().mockResolvedValue('test-jwt'),
    };

    totpService = {
      createSetup: vi.fn(),
      verifyCode: vi.fn(),
      decryptSecret: vi.fn(),
    };

    vi.mocked(generateAuthenticationOptions).mockResolvedValue({
      challenge: 'generated-authentication-challenge',
      rpId: 'solaris.example',
      userVerification: 'required',
    });
    vi.mocked(generateRegistrationOptions).mockReset();
    vi.mocked(verifyAuthenticationResponse).mockResolvedValue({
      verified: true,
      authenticationInfo: {
        credentialID: 'credential-id',
        newCounter: 1,
        userVerified: true,
        credentialDeviceType: 'multiDevice',
        credentialBackedUp: true,
        origin: 'https://solaris.example',
        rpID: 'solaris.example',
      },
    });
    vi.mocked(verifyRegistrationResponse).mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: DatabaseService,
          useValue: database,
        },
        {
          provide: JwtService,
          useValue: jwtService,
        },
        {
          provide: EmailService,
          useValue: emailService,
        },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: vi.fn((key: string) => {
              if (key === 'OTP_SECRET') return OTP_SECRET;
              if (key === 'FRONTEND_URL') return 'https://solaris.example';
              throw new Error(`Unexpected config key: ${key}`);
            }),
          },
        },
        { provide: TotpService, useValue: totpService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  // ------------------------------------------------------------
  // REGISTRATION
  // ------------------------------------------------------------

  describe('account security settings', () => {
    it('changes the password only after verifying the current password', async () => {
      database.merchant.findUnique.mockResolvedValue({ passwordHash });

      await service.changePassword(merchantId, {
        currentPassword: password,
        newPassword: 'New-secure-password-456!',
      });

      const update = database.merchant.update.mock.calls[0]![0];
      expect(update).toEqual({
        where: { id: merchantId },
        data: { passwordHash: expect.any(String) },
      });
      await expect(
        bcrypt.compare(
          'New-secure-password-456!',
          update.data.passwordHash,
        ),
      ).resolves.toBe(true);
    });

    it('rejects an incorrect current password without updating the account', async () => {
      database.merchant.findUnique.mockResolvedValue({ passwordHash });

      await expect(
        service.changePassword(merchantId, {
          currentPassword: 'incorrect-password',
          newPassword: 'New-secure-password-456!',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(database.merchant.update).not.toHaveBeenCalled();
    });

    it('prevents reusing the current password', async () => {
      database.merchant.findUnique.mockResolvedValue({ passwordHash });

      await expect(
        service.changePassword(merchantId, {
          currentPassword: password,
          newPassword: password,
        }),
      ).rejects.toThrow('New password must be different');

      expect(database.merchant.update).not.toHaveBeenCalled();
    });

    it('reads and persists the login alert preference', async () => {
      database.merchant.findUnique.mockResolvedValue({
        loginAlertsEnabled: true,
      });
      await expect(service.getLoginAlerts(merchantId)).resolves.toEqual({
        enabled: true,
      });

      database.merchant.update.mockResolvedValueOnce({
        loginAlertsEnabled: false,
      });
      await expect(
        service.updateLoginAlerts(merchantId, { enabled: false }),
      ).resolves.toEqual({ enabled: false });
      expect(database.merchant.update).toHaveBeenCalledWith({
        where: { id: merchantId },
        data: { loginAlertsEnabled: false },
        select: { loginAlertsEnabled: true },
      });
    });
  });

  describe('register', () => {
    const registrationDto = {
      name: 'Test Merchant',
      email,
      password,
      phone,
    };

    it('creates the merchant, profile, and hashed email verification link', async () => {
      database.merchant.findFirst.mockResolvedValue(null);

      const result = await service.register(registrationDto);

      expect(result).toEqual({
        message: 'Verification email sent',
        email,
      });

      expect(database.merchant.findFirst).toHaveBeenCalledWith({
        where: {
          OR: [{ email }, { phone }],
        },
      });

      expect(database.$transaction).toHaveBeenCalledOnce();

      expect(emailService.sendVerificationLink).toHaveBeenCalledWith(
        email,
        expect.stringMatching(/^https:\/\/solaris\.example\/verify-email\?token=[\w-]{43}$/),
      );

      const verificationUrl = emailService.sendVerificationLink.mock
        .calls[0]![1] as string;
      const token = new URL(verificationUrl).searchParams.get('token')!;
      expect(database.emailVerificationToken.create).toHaveBeenCalledWith({
        data: {
          merchantId,
          tokenHash: createHash('sha256').update(token).digest('hex'),
          expiresAt: expect.any(Date),
        },
      });
    });

    it('rejects a duplicate email or phone number', async () => {
      database.merchant.findFirst.mockResolvedValue({
        id: merchantId,
      });

      await expect(service.register(registrationDto)).rejects.toThrow(
        ConflictException,
      );

      expect(database.$transaction).not.toHaveBeenCalled();
      expect(emailService.sendVerificationLink).not.toHaveBeenCalled();
    });

    it('reports email delivery failure after creating the account', async () => {
      database.merchant.findFirst.mockResolvedValue(null);

      emailService.sendVerificationLink.mockRejectedValue(
        new Error('SMTP unavailable'),
      );

      await expect(service.register(registrationDto)).rejects.toThrow(
        ServiceUnavailableException,
      );

      // The service intentionally does not roll back registration
      // merely because the external email provider failed.
      expect(database.$transaction).toHaveBeenCalledOnce();
    });
  });

  // ------------------------------------------------------------
  // LOGIN — FIRST FACTOR
  // ------------------------------------------------------------

  describe('login', () => {
    it('rejects an unknown email', async () => {
      database.merchant.findUnique.mockResolvedValue(null);

      await expect(
        service.login({ email: 'unknown@example.com', password }),
      ).rejects.toThrow(UnauthorizedException);

      expect(emailService.sendLoginCode).not.toHaveBeenCalled();
      expect(database.otpChallenge.create).not.toHaveBeenCalled();
    });

    it('rejects an incorrect password', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());

      await expect(
        service.login({ email, password: 'wrong-password' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(emailService.sendLoginCode).not.toHaveBeenCalled();
    });

    it('rejects a deleted merchant', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        deletedAt: new Date(),
      });

      await expect(service.login({ email, password })).rejects.toThrow(
        UnauthorizedException,
      );

      expect(emailService.sendLoginCode).not.toHaveBeenCalled();
    });

    it('rejects a suspended merchant', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        profile: { accountStatus: 'SUSPENDED' },
      });

      await expect(service.login({ email, password })).rejects.toThrow(
        UnauthorizedException,
      );

      expect(emailService.sendLoginCode).not.toHaveBeenCalled();
    });

    it('rejects an unverified email', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        emailVerifiedAt: null,
      });

      await expect(service.login({ email, password })).rejects.toThrow(
        UnauthorizedException,
      );

      expect(emailService.sendLoginCode).not.toHaveBeenCalled();
    });

    it('creates a login challenge and emails the OTP when there is no 2FA or passkey', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());

      const result = await service.login({ email, password });

      expect(result).toEqual({
        method: 'EMAIL_OTP',
        message: 'Login verification code sent',
        email,
      });

      expect(database.otpChallenge.updateMany).toHaveBeenCalledWith({
        where: {
          merchantId,
          purpose: 'LOGIN',
          consumedAt: null,
        },
        data: {
          consumedAt: expect.any(Date),
        },
      });

      expect(database.otpChallenge.create).toHaveBeenCalledWith({
        data: {
          merchantId,
          purpose: 'LOGIN',
          codeHash: expect.any(String),
          expiresAt: expect.any(Date),
        },
      });

      expect(emailService.sendLoginCode).toHaveBeenCalledWith(
        email,
        expect.stringMatching(/^\d{6}$/),
      );
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('issues a session after valid credentials when the merchant has a passkey', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());
      database.merchantPasskey.count.mockResolvedValue(1);

      const result = await service.login(
        { email, password },
        { userAgent: 'Solaris browser' },
      );

      expect(result).toEqual({ accessToken: 'test-jwt' });

      expect(database.otpChallenge.updateMany).toHaveBeenCalledWith({
        where: {
          merchantId,
          purpose: 'LOGIN',
          consumedAt: null,
        },
        data: {
          consumedAt: expect.any(Date),
        },
      });

      expect(database.otpChallenge.create).not.toHaveBeenCalled();
      expect(emailService.sendLoginCode).not.toHaveBeenCalled();
      expect(jwtService.signAsync).toHaveBeenCalledWith({
        sub: merchantId,
        email,
        jti: expect.any(String),
      });
      expect(emailService.sendLoginAlert).toHaveBeenCalledWith(email, {
        signedInAt: expect.any(Date),
        userAgent: 'Solaris browser',
      });
    });

    it('consumes the newly created challenge if email delivery fails', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());

      emailService.sendLoginCode.mockRejectedValue(
        new Error('SMTP unavailable'),
      );

      await expect(service.login({ email, password })).rejects.toThrow(
        ServiceUnavailableException,
      );

      expect(database.otpChallenge.update).toHaveBeenCalledWith({
        where: { id: 'otp-challenge-1' },
        data: { consumedAt: expect.any(Date) },
      });
    });

    it('requires an authenticator challenge instead of email when 2FA is enabled', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());
      database.merchantTwoFactor.findUnique.mockResolvedValue({
        merchantId,
        enabled: true,
        confirmedAt: new Date(),
        secretCiphertext: 'ciphertext',
        secretIv: 'iv',
        secretAuthTag: 'tag',
      });

      const result = await service.login({ email, password });

      expect(result).toMatchObject({
        method: 'TOTP',
        challengeToken: expect.any(String),
      });
      expect(database.totpLoginChallenge.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            merchantId,
            tokenHash: expect.any(String),
            expiresAt: expect.any(Date),
          }),
        }),
      );
      expect(database.otpChallenge.create).not.toHaveBeenCalled();
      expect(emailService.sendLoginCode).not.toHaveBeenCalled();
    });

    it('starts TOTP login without sending an email when 2FA is enabled', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());
      database.merchantTwoFactor.findUnique.mockResolvedValue({
        merchantId,
        enabled: true,
        confirmedAt: new Date(),
        secretCiphertext: 'ciphertext',
        secretIv: 'iv',
        secretAuthTag: 'tag',
      });

      const result = await service.login({ email, password });

      expect(result).toMatchObject({
        method: 'TOTP',
        challengeToken: expect.any(String),
      });
      expect(database.totpLoginChallenge.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            merchantId,
            tokenHash: expect.any(String),
            expiresAt: expect.any(Date),
          }),
        }),
      );
      expect(database.otpChallenge.create).not.toHaveBeenCalled();
      expect(emailService.sendLoginCode).not.toHaveBeenCalled();
    });

    it('skips the login alert email when the merchant has disabled alerts', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        loginAlertsEnabled: false,
      });
      database.merchantPasskey.count.mockResolvedValue(1);

      await service.login({ email, password });

      expect(emailService.sendLoginAlert).not.toHaveBeenCalled();
    });
  });

  // ------------------------------------------------------------
  // LOGIN — EMAIL OTP SECOND FACTOR
  // ------------------------------------------------------------

  describe('verifyLogin', () => {
    it('rejects an unknown merchant', async () => {
      database.merchant.findUnique.mockResolvedValue(null);

      await expect(
        service.verifyLogin({ email, code: '123456' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(database.otpChallenge.findFirst).not.toHaveBeenCalled();
    });

    it('rejects an unverified merchant', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        emailVerifiedAt: null,
      });

      await expect(
        service.verifyLogin({ email, code: '123456' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('does not accept an email OTP after TOTP has been enabled', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());
      database.merchantTwoFactor.findUnique.mockResolvedValue({
        enabled: true,
      });

      await expect(
        service.verifyLogin({ email, code: '123456' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(database.otpChallenge.findFirst).not.toHaveBeenCalled();
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('rejects a missing challenge', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());
      database.otpChallenge.findFirst.mockResolvedValue(null);

      await expect(
        service.verifyLogin({ email, code: '123456' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects an expired challenge', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());
      database.otpChallenge.findFirst.mockResolvedValue(
        makeChallenge('123456', {
          expiresAt: new Date(Date.now() - 1000),
        }),
      );

      await expect(
        service.verifyLogin({ email, code: '123456' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a challenge that has reached the attempt limit', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());
      database.otpChallenge.findFirst.mockResolvedValue(
        makeChallenge('123456', { attempts: 5 }),
      );

      await expect(
        service.verifyLogin({ email, code: '123456' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('increments attempts and rejects an incorrect OTP', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());
      database.otpChallenge.findFirst.mockResolvedValue(
        makeChallenge('654321'),
      );

      await expect(
        service.verifyLogin({ email, code: '123456' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(database.otpChallenge.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'otp-challenge-1',
          consumedAt: null,
          attempts: { lt: 5 },
          expiresAt: { gt: expect.any(Date) },
        },
        data: {
          attempts: { increment: 1 },
        },
      });

      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('consumes a valid OTP and issues a JWT', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());
      database.otpChallenge.findFirst.mockResolvedValue(
        makeChallenge('123456'),
      );

      const result = await service.verifyLogin(
        { email, code: '123456' },
        { userAgent: 'Solaris browser' },
      );

      expect(database.otpChallenge.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'otp-challenge-1',
          codeHash: hashOtp(merchantId, '123456'),
          consumedAt: null,
          attempts: { lt: 5 },
          expiresAt: { gt: expect.any(Date) },
        },
        data: {
          consumedAt: expect.any(Date),
        },
      });

      expect(jwtService.signAsync).toHaveBeenCalledWith({
        sub: merchantId,
        email,
        jti: expect.any(String),
      });

      expect(result).toEqual({ accessToken: 'test-jwt' });
      expect(emailService.sendLoginAlert).toHaveBeenCalledWith(email, {
        signedInAt: expect.any(Date),
        userAgent: 'Solaris browser',
      });
    });

    it('skips login alert email when the merchant has disabled alerts', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        loginAlertsEnabled: false,
      });
      database.otpChallenge.findFirst.mockResolvedValue(
        makeChallenge('123456'),
      );

      await service.verifyLogin({ email, code: '123456' });

      expect(emailService.sendLoginAlert).not.toHaveBeenCalled();
    });

    it('rejects an OTP consumed by another request', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());
      database.otpChallenge.findFirst.mockResolvedValue(
        makeChallenge('123456'),
      );
      database.otpChallenge.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.verifyLogin({ email, code: '123456' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });
  });

  // ------------------------------------------------------------
  // LOGIN — SECOND FACTOR
  // ------------------------------------------------------------

  describe('verifyTotpLogin', () => {
    it('issues a session only after consuming a valid TOTP challenge and time step', async () => {
      database.totpLoginChallenge.findUnique.mockResolvedValue({
        id: 'totp-challenge-1',
        consumedAt: null,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 0,
        merchant: verifiedMerchant(),
      });
      database.merchantTwoFactor.findUnique.mockResolvedValue({
        merchantId,
        enabled: true,
        confirmedAt: new Date(),
        secretCiphertext: 'ciphertext',
        secretIv: 'iv',
        secretAuthTag: 'tag',
        lastUsedStep: null,
        failedAttempts: 0,
        lockedUntil: null,
      });
      totpService.decryptSecret.mockReturnValue('totp-secret');
      totpService.verifyCode.mockResolvedValue(60_000_000);

      const result = await service.verifyTotpLogin({
        challengeToken: 'A'.repeat(43),
        code: '123456',
      });

      expect(result.accessToken).toBe('test-jwt');
      expect(totpService.verifyCode).toHaveBeenCalledWith(
        '123456',
        'totp-secret',
        undefined,
      );
      expect(database.merchantTwoFactor.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            merchantId,
            enabled: true,
            lastUsedStep: null,
          }),
          data: expect.objectContaining({ lastUsedStep: 60_000_000n }),
        }),
      );
      expect(database.totpLoginChallenge.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'totp-challenge-1' }),
          data: { consumedAt: expect.any(Date) },
        }),
      );
      expect(emailService.sendLoginAlert).toHaveBeenCalledWith(
        email,
        expect.objectContaining({ signedInAt: expect.any(Date) }),
      );
    });
  });

  // ------------------------------------------------------------
  // PASSKEY AUTHENTICATION
  // ------------------------------------------------------------

  describe('passkeys', () => {
    const makeAuthenticationResponse = (
      challenge: string,
    ): AuthenticationResponseJSON => ({
      id: 'credential-id',
      rawId: 'credential-id',
      type: 'public-key',
      response: {
        clientDataJSON: Buffer.from(
          JSON.stringify({ challenge, origin: 'https://solaris.example' }),
        ).toString('base64url'),
        authenticatorData: 'authenticator-data',
        signature: 'signature',
        userHandle: 'opaque-user-id',
      },
      clientExtensionResults: {},
    });

    const makeRegistrationResponse = (
      challenge: string,
    ): RegistrationResponseJSON => ({
      id: 'new-credential-id',
      rawId: 'new-credential-id',
      type: 'public-key',
      response: {
        clientDataJSON: Buffer.from(
          JSON.stringify({ challenge, origin: 'https://solaris.example' }),
        ).toString('base64url'),
        attestationObject: 'attestation-object',
      },
      clientExtensionResults: {},
    });

    it('creates a short-lived usernameless authentication challenge', async () => {
      const options = await service.generatePasskeyAuthenticationOptions();

      expect(options).toEqual(
        expect.objectContaining({
          challenge: 'generated-authentication-challenge',
          userVerification: 'required',
        }),
      );
      expect(generateAuthenticationOptions).toHaveBeenCalledWith({
        rpID: 'solaris.example',
        userVerification: 'required',
      });
      expect(database.webAuthnChallenge.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          challenge: 'generated-authentication-challenge',
          type: 'AUTHENTICATION',
          expiresAt: expect.any(Date),
        }),
      });
    });

    it('verifies a discoverable credential, updates its counter, and issues a JWT', async () => {
      database.webAuthnChallenge.findUnique.mockResolvedValue(
        makeWebAuthnChallenge(),
      );
      database.merchantPasskey.findUnique.mockResolvedValue({
        id: 'passkey-row-1',
        credentialId: 'credential-id',
        webauthnUserId: 'opaque-user-id',
        publicKey: new Uint8Array([1, 2, 3]),
        counter: 0n,
        merchant: {
          ...verifiedMerchant(),
          profile: { accountStatus: 'PENDING_SUBMISSION' },
        },
      });

      const result = await service.verifyPasskeyAuthentication({
        response: makeAuthenticationResponse('authentication-challenge'),
      });

      expect(verifyAuthenticationResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedChallenge: 'authentication-challenge',
          expectedOrigin: 'https://solaris.example',
          expectedRPID: 'solaris.example',
          requireUserVerification: true,
        }),
      );
      expect(database.merchantPasskey.updateMany).toHaveBeenCalledWith({
        where: { id: 'passkey-row-1', counter: { lte: 1n } },
        data: expect.objectContaining({
          counter: 1n,
          lastUsedAt: expect.any(Date),
        }),
      });
      expect(jwtService.signAsync).toHaveBeenCalledWith({
        sub: merchantId,
        email,
        jti: expect.any(String),
      });
      expect(result).toEqual({ accessToken: 'test-jwt' });
      expect(emailService.sendLoginAlert).toHaveBeenCalledWith(
        email,
        expect.objectContaining({ signedInAt: expect.any(Date) }),
      );
    });

    it('rejects expired challenges before looking up or verifying a credential', async () => {
      database.webAuthnChallenge.findUnique.mockResolvedValue(
        makeWebAuthnChallenge({
          expiresAt: new Date(Date.now() - 1000),
        }),
      );

      await expect(
        service.verifyPasskeyAuthentication({
          response: makeAuthenticationResponse('authentication-challenge'),
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(database.merchantPasskey.findUnique).not.toHaveBeenCalled();
      expect(verifyAuthenticationResponse).not.toHaveBeenCalled();
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('requires password re-entry before issuing registration options', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());

      await expect(
        service.generatePasskeyRegistrationOptions(merchantId, {
          password: 'incorrect-password',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(generateRegistrationOptions).not.toHaveBeenCalled();
    });

    it('saves a verified passkey against its single-use registration challenge', async () => {
      database.webAuthnChallenge.findUnique.mockResolvedValue(
        makeWebAuthnChallenge({
          challenge: 'registration-challenge',
          type: 'REGISTRATION',
          merchantId,
          webauthnUserId: 'opaque-user-id',
        }),
      );
      vi.mocked(verifyRegistrationResponse).mockResolvedValue({
        verified: true,
        registrationInfo: {
          fmt: 'none',
          aaguid: '00000000-0000-0000-0000-000000000000',
          credential: {
            id: 'new-credential-id',
            publicKey: new Uint8Array([4, 5, 6]),
            counter: 0,
            transports: ['internal'],
          },
          credentialType: 'public-key',
          attestationObject: new Uint8Array(),
          userVerified: true,
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
          origin: 'https://solaris.example',
          rpID: 'solaris.example',
        },
      });

      await service.verifyPasskeyRegistration(merchantId, {
        response: makeRegistrationResponse('registration-challenge'),
        name: 'Work laptop',
      });

      expect(verifyRegistrationResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedChallenge: 'registration-challenge',
          expectedOrigin: 'https://solaris.example',
          expectedRPID: 'solaris.example',
          requireUserVerification: true,
        }),
      );
      expect(database.merchantPasskey.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          merchantId,
          credentialId: 'new-credential-id',
          webauthnUserId: 'opaque-user-id',
          name: 'Work laptop',
          deviceType: 'multiDevice',
          backedUp: true,
        }),
        select: expect.any(Object),
      });
    });
  });

  // ------------------------------------------------------------
  // EMAIL VERIFICATION
  // ------------------------------------------------------------

  describe('verifyEmail', () => {
    it('rejects an unknown or expired token', async () => {
      database.emailVerificationToken.findUnique.mockResolvedValue(null);

      await expect(
        service.verifyEmail({ token: 'verification-token' }),
      ).rejects.toThrow(UnauthorizedException);

      database.emailVerificationToken.findUnique.mockResolvedValue(
        makeVerificationToken({ expiresAt: new Date(Date.now() - 1000) }),
      );
      await expect(
        service.verifyEmail({ token: 'verification-token' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(database.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an already verified merchant', async () => {
      database.emailVerificationToken.findUnique.mockResolvedValue(
        makeVerificationToken(),
      );
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());

      await expect(
        service.verifyEmail({ token: 'verification-token' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(database.$transaction).not.toHaveBeenCalled();
    });

    it('consumes a valid link, verifies the email and issues a JWT (auto-login)', async () => {
      database.emailVerificationToken.findUnique.mockResolvedValue(
        makeVerificationToken(),
      );
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        emailVerifiedAt: null,
      });

      const result = await service.verifyEmail({ token: 'verification-token' });

      expect(database.emailVerificationToken.updateMany).toHaveBeenNthCalledWith(1, {
        where: {
          id: 'email-verification-token-1',
          consumedAt: null,
          expiresAt: { gt: expect.any(Date) },
        },
        data: {
          consumedAt: expect.any(Date),
        },
      });
      expect(database.merchant.updateMany).toHaveBeenCalledWith({
        where: { id: merchantId, emailVerifiedAt: null, deletedAt: null },
        data: { emailVerifiedAt: expect.any(Date) },
      });
      expect(database.emailVerificationToken.updateMany).toHaveBeenNthCalledWith(2, {
        where: { merchantId, consumedAt: null },
        data: { consumedAt: expect.any(Date) },
      });
      expect(jwtService.signAsync).toHaveBeenCalledWith({
        sub: merchantId,
        email,
        jti: expect.any(String),
      });

      expect(result).toEqual({
        message: 'Email verified successfully',
        email,
        continueToLogin: false,
        accessToken: expect.any(String),
      });
    });

    it('verifies a login-origin link without starting a session', async () => {
      database.emailVerificationToken.findUnique.mockResolvedValue(
        makeVerificationToken({ continueToLogin: true }),
      );
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        emailVerifiedAt: null,
      });

      const result = await service.verifyEmail({ token: 'verification-token' });

      expect(database.merchant.updateMany).toHaveBeenCalled();
      expect(jwtService.signAsync).not.toHaveBeenCalled();
      expect(result).toEqual({
        message: 'Email verified successfully',
        email,
        continueToLogin: true,
      });
    });

    it('rejects a deleted merchant without consuming the link', async () => {
      database.emailVerificationToken.findUnique.mockResolvedValue(
        makeVerificationToken(),
      );
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        emailVerifiedAt: null,
        deletedAt: new Date(),
      });

      await expect(
        service.verifyEmail({ token: 'verification-token' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(database.$transaction).not.toHaveBeenCalled();
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('does not verify the email if atomic token consumption fails', async () => {
      database.emailVerificationToken.findUnique.mockResolvedValue(
        makeVerificationToken(),
      );
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        emailVerifiedAt: null,
      });
      database.emailVerificationToken.updateMany.mockResolvedValueOnce({
        count: 0,
      });

      await expect(
        service.verifyEmail({ token: 'verification-token' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(database.merchant.updateMany).not.toHaveBeenCalled();
    });
  });

  // ------------------------------------------------------------
  // LOGOUT
  // ------------------------------------------------------------

  // ------------------------------------------------------------
  // EMAIL VERIFICATION — RESEND
  // ------------------------------------------------------------

  describe('resendVerification', () => {
    const genericMessage =
      'If that account is awaiting verification, a new verification link has been sent';

    const unverifiedMerchant = () => ({
      ...verifiedMerchant(),
      emailVerifiedAt: null,
    });

    it('returns the generic response for an unknown email without sending anything', async () => {
      database.merchant.findUnique.mockResolvedValue(null);

      await expect(service.resendVerification({ email })).resolves.toEqual({
        message: genericMessage,
      });

      expect(database.emailVerificationToken.create).not.toHaveBeenCalled();
      expect(emailService.sendVerificationLink).not.toHaveBeenCalled();
    });

    it('returns the generic response for an already verified merchant without sending anything', async () => {
      database.merchant.findUnique.mockResolvedValue(verifiedMerchant());

      await expect(service.resendVerification({ email })).resolves.toEqual({
        message: genericMessage,
      });

      expect(database.emailVerificationToken.create).not.toHaveBeenCalled();
      expect(emailService.sendVerificationLink).not.toHaveBeenCalled();
    });

    it('does not send another email inside the cooldown window', async () => {
      database.merchant.findUnique.mockResolvedValue(unverifiedMerchant());
      database.emailVerificationToken.findFirst.mockResolvedValue(
        makeVerificationToken({ createdAt: new Date(Date.now() - 10 * 1000) }),
      );

      await expect(service.resendVerification({ email })).resolves.toEqual({
        message: genericMessage,
      });

      expect(database.emailVerificationToken.create).not.toHaveBeenCalled();
      expect(emailService.sendVerificationLink).not.toHaveBeenCalled();
    });

    it('invalidates older links, stores a token digest and sends a new link', async () => {
      database.merchant.findUnique.mockResolvedValue(unverifiedMerchant());
      database.emailVerificationToken.findFirst.mockResolvedValue(
        makeVerificationToken({ createdAt: new Date(Date.now() - 5 * 60 * 1000) }),
      );

      await expect(service.resendVerification({ email })).resolves.toEqual({
        message: genericMessage,
      });

      expect(database.emailVerificationToken.updateMany).toHaveBeenCalledWith({
        where: {
          merchantId,
          consumedAt: null,
        },
        data: { consumedAt: expect.any(Date) },
      });

      expect(emailService.sendVerificationLink).toHaveBeenCalledWith(
        email,
        expect.stringMatching(/^https:\/\/solaris\.example\/verify-email\?token=[\w-]{43}$/),
      );

      // The random token is emailed, only its SHA-256 digest is stored.
      const sentUrl = emailService.sendVerificationLink.mock
        .calls[0]![1] as string;
      const sentToken = new URL(sentUrl).searchParams.get('token')!;
      expect(database.emailVerificationToken.create).toHaveBeenCalledWith({
        data: {
          merchantId,
          tokenHash: createHash('sha256').update(sentToken).digest('hex'),
          expiresAt: expect.any(Date),
          continueToLogin: true,
        },
      });
    });

    it('preserves login continuation on the link and consumes it if email delivery fails', async () => {
      database.merchant.findUnique.mockResolvedValue(unverifiedMerchant());
      database.emailVerificationToken.findFirst.mockResolvedValue(null);
      emailService.sendVerificationLink.mockRejectedValue(
        new Error('SMTP unavailable'),
      );

      await expect(service.resendVerification({ email })).rejects.toThrow(
        ServiceUnavailableException,
      );

      expect(database.emailVerificationToken.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ continueToLogin: true }),
        }),
      );
      expect(database.emailVerificationToken.update).toHaveBeenCalledWith({
        where: { id: 'email-verification-token-1' },
        data: { consumedAt: expect.any(Date) },
      });
    });
  });

  describe('logout', () => {
    it('stores the token ID and expiry for revocation', async () => {
      const user = {
        userId: merchantId,
        jti: 'token-id-123',
        exp: 1_800_000_000,
      };

      const result = await service.logout(user);

      expect(database.revokedToken.create).toHaveBeenCalledWith({
        data: {
          jti: user.jti,
          merchantId,
          expiresAt: new Date(user.exp * 1000),
        },
      });

      expect(result).toEqual({
        message: 'Logged out successfully',
      });
    });
  });

  // ------------------------------------------------------------
  // ACCOUNT DELETION
  // ------------------------------------------------------------

  describe('deleteAccount', () => {
    it('rejects an account that does not exist', async () => {
      database.merchant.findUnique.mockResolvedValue(null);

      await expect(service.deleteAccount(merchantId)).rejects.toThrow(
        UnauthorizedException,
      );

      expect(database.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an account that is already deleted', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        deletedAt: new Date(),
        profile: { accountStatus: 'SUSPENDED' },
      });

      await expect(service.deleteAccount(merchantId)).rejects.toThrow(
        UnauthorizedException,
      );

      expect(database.$transaction).not.toHaveBeenCalled();
    });

    it('soft-deletes the merchant and suspends the existing profile', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        profile: { accountStatus: 'PENDING_SUBMISSION' },
      });

      const result = await service.deleteAccount(merchantId);

      expect(database.$transaction).toHaveBeenCalledOnce();
      expect(result).toEqual({
        message: 'Account deleted successfully',
      });
    });

    it('soft-deletes the merchant when no profile exists', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...verifiedMerchant(),
        profile: null,
      });

      await expect(service.deleteAccount(merchantId)).resolves.toEqual({
        message: 'Account deleted successfully',
      });

      expect(database.$transaction).toHaveBeenCalledOnce();
    });
  });

  // ------------------------------------------------------------
  // PASSWORD RESET
  // ------------------------------------------------------------

  describe('forgotPassword & resetPassword', () => {
    it('returns the generic response for unknown emails without sending an email', async () => {
      database.merchant.findUnique.mockResolvedValue(null);

      await expect(
        service.forgotPassword({
          email: 'missing@example.com',
          turnstileToken: 'valid',
        }),
      ).resolves.toEqual({
        message:
          'If an account exists with this email address, you will receive instructions to reset your password.',
      });

      expect(database.passwordResetToken.create).not.toHaveBeenCalled();
      expect(emailService.sendPasswordResetLink).not.toHaveBeenCalled();
    });

    it('stores a SHA-256 hashed reset token and emails the reset link', async () => {
      database.merchant.findUnique.mockResolvedValue({
        id: merchantId,
        email,
        deletedAt: null,
      });
      database.passwordResetToken.findFirst.mockResolvedValue(null);

      await service.forgotPassword({
        email: ` ${email.toUpperCase()} `,
        turnstileToken: 'valid',
      });

      expect(database.passwordResetToken.create).toHaveBeenCalledWith({
        data: {
          merchantId,
          tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/),
          expiresAt: expect.any(Date),
        },
      });
      expect(emailService.sendPasswordResetLink).toHaveBeenCalledWith(
        email,
        expect.stringContaining('/login?resetToken='),
      );
    });

    it('resets the password, consumes the token, and updates passwordChangedAt', async () => {
      const rawToken = 'reset-token-secret';
      database.passwordResetToken.findUnique.mockResolvedValue({
        id: 'password-reset-token-1',
        merchantId,
        tokenHash: createHash('sha256').update(rawToken).digest('hex'),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        usedAt: null,
      });
      database.merchant.findUnique.mockResolvedValue({
        id: merchantId,
        deletedAt: null,
      });

      await expect(
        service.resetPassword({
          token: rawToken,
          newPassword: 'New-Strong-Password-123!',
        }),
      ).resolves.toEqual({
        message:
          'Password reset successfully. You can now log in with your new password.',
      });

      expect(database.merchant.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: merchantId, deletedAt: null },
          data: {
            passwordHash: expect.any(String),
            passwordChangedAt: expect.any(Date),
          },
        }),
      );
    });

    it('rejects expired or already-used reset tokens', async () => {
      database.passwordResetToken.findUnique.mockResolvedValue({
        id: 'password-reset-token-1',
        merchantId,
        tokenHash: 'hash',
        expiresAt: new Date(Date.now() - 1000),
        usedAt: null,
      });

      await expect(
        service.resetPassword({
          token: 'expired-token',
          newPassword: 'New-Strong-Password-123!',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
