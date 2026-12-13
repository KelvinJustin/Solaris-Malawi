import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type INestApplication,
  ValidationPipe,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcrypt';
import { createHmac } from 'node:crypto';

import { AuthService } from './auth.service.js';
import { TotpService } from './totp.service.js';
import { AuthController } from './auth.controller.js';
import { ArcjetGuard } from '../../arcjet/arcjet.guard.js';
import request from 'supertest';
import { DatabaseService } from '../../database/database.service.js';
import { EmailService } from '../../email/email.service.js';

describe('AuthService', () => {
  let service: AuthService;

  const otpSecret = 'test-only-otp-secret';

  const database = {
    merchant: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    otpChallenge: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    merchantTwoFactor: {
      findUnique: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    merchantRecoveryCode: {
      findFirst: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
      createMany: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    totpLoginChallenge: {
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    merchantProfile: {
      create: vi.fn(),
      update: vi.fn(),
    },
    revokedToken: {
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  const jwt = {
    signAsync: vi.fn(),
  };

  const email = {
    sendVerificationLink: vi.fn(),
    sendLoginCode: vi.fn(),
    sendLoginAlert: vi.fn(),
  };

  const totp = {
    createSetup: vi.fn(),
    verifyCode: vi.fn(),
    decryptSecret: vi.fn(),
  };

  const config = {
    getOrThrow: vi.fn((key: string) => {
      if (key === 'OTP_SECRET') return otpSecret;
      if (key === 'FRONTEND_URL') return 'https://solaris.example';
      throw new Error(`Unexpected config key: ${key}`);
    }),
  };

  const merchant = {
    id: 'merchant-123',
    name: 'Test Merchant',
    email: 'merchant@example.com',
    phone: '+265991234567',
    passwordHash: '',
    loginAlertsEnabled: true,
    emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
    deletedAt: null,
    status: 'ACTIVE',
  };

  function hashOtp(merchantId: string, code: string) {
    return createHmac('sha256', otpSecret)
      .update(`${merchantId}:${code}`)
      .digest('hex');
  }

  function makeChallenge(overrides: Record<string, unknown> = {}) {
    return {
      id: 'challenge-123',
      merchantId: merchant.id,
      purpose: 'LOGIN',
      codeHash: hashOtp(merchant.id, '123456'),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      consumedAt: null,
      attempts: 0,
      createdAt: new Date(),
      ...overrides,
    };
  }

  beforeEach(async () => {
    vi.clearAllMocks();

    config.getOrThrow.mockImplementation((key: string) => {
      if (key === 'OTP_SECRET') return otpSecret;
      if (key === 'FRONTEND_URL') return 'https://solaris.example';
      throw new Error(`Unexpected config key: ${key}`);
    });

    jwt.signAsync.mockResolvedValue('signed-test-jwt');
    email.sendVerificationLink.mockResolvedValue(undefined);
    email.sendLoginCode.mockResolvedValue(undefined);
    email.sendLoginAlert.mockResolvedValue(undefined);

    database.otpChallenge.updateMany.mockResolvedValue({ count: 1 });
    database.otpChallenge.update.mockResolvedValue({});
    database.revokedToken.create.mockResolvedValue({});
    database.merchant.update.mockResolvedValue({});
    database.merchantProfile.update.mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: DatabaseService, useValue: database },
        { provide: JwtService, useValue: jwt },
        { provide: EmailService, useValue: email },
        { provide: ConfigService, useValue: config },
        { provide: TotpService, useValue: totp },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('login', () => {
    it('rejects an unknown email', async () => {
      database.merchant.findUnique.mockResolvedValue(null);

      await expect(
        service.login({
          email: 'unknown@example.com',
          password: 'CorrectPassword123!',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(database.otpChallenge.create).not.toHaveBeenCalled();
      expect(email.sendLoginCode).not.toHaveBeenCalled();
    });

    it('rejects an incorrect password', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...merchant,
        passwordHash: await bcrypt.hash('CorrectPassword123!', 4),
      });

      await expect(
        service.login({
          email: merchant.email,
          password: 'WrongPassword123!',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(database.otpChallenge.create).not.toHaveBeenCalled();
      expect(email.sendLoginCode).not.toHaveBeenCalled();
    });

    it('rejects an unverified email', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...merchant,
        emailVerifiedAt: null,
        passwordHash: await bcrypt.hash('CorrectPassword123!', 4),
      });

      await expect(
        service.login({
          email: merchant.email,
          password: 'CorrectPassword123!',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(email.sendLoginCode).not.toHaveBeenCalled();
    });

    it('creates a login OTP and emails it after valid credentials', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...merchant,
        passwordHash: await bcrypt.hash('CorrectPassword123!', 4),
      });

      database.otpChallenge.create.mockResolvedValue({
        id: 'challenge-123',
      });

      const result = await service.login({
        email: merchant.email,
        password: 'CorrectPassword123!',
      });

      expect(result).toEqual({
        method: 'EMAIL_OTP',
        message: 'Login verification code sent',
        email: merchant.email,
      });

      expect(database.otpChallenge.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            merchantId: merchant.id,
            purpose: 'LOGIN',
            consumedAt: null,
          }),
        }),
      );

      expect(database.otpChallenge.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            merchantId: merchant.id,
            purpose: 'LOGIN',
            codeHash: expect.any(String),
            expiresAt: expect.any(Date),
          }),
        }),
      );

      expect(email.sendLoginCode).toHaveBeenCalledWith(
        merchant.email,
        expect.stringMatching(/^\d{6}$/),
      );
    });

    it('invalidates the new OTP if the email cannot be sent', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...merchant,
        passwordHash: await bcrypt.hash('CorrectPassword123!', 4),
      });

      database.otpChallenge.create.mockResolvedValue({
        id: 'challenge-123',
      });
      email.sendLoginCode.mockRejectedValue(new Error('SMTP unavailable'));

      await expect(
        service.login({
          email: merchant.email,
          password: 'CorrectPassword123!',
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);

      expect(database.otpChallenge.update).toHaveBeenCalledWith({
        where: { id: 'challenge-123' },
        data: { consumedAt: expect.any(Date) },
      });
    });
  });

  describe('verifyLogin', () => {
    it('rejects a missing merchant', async () => {
      database.merchant.findUnique.mockResolvedValue(null);

      await expect(
        service.verifyLogin({
          email: merchant.email,
          code: '123456',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(jwt.signAsync).not.toHaveBeenCalled();
    });

    it('rejects an unverified merchant', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...merchant,
        emailVerifiedAt: null,
      });

      await expect(
        service.verifyLogin({
          email: merchant.email,
          code: '123456',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects a missing OTP challenge', async () => {
      database.merchant.findUnique.mockResolvedValue(merchant);
      database.otpChallenge.findFirst.mockResolvedValue(null);

      await expect(
        service.verifyLogin({
          email: merchant.email,
          code: '123456',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects an expired OTP', async () => {
      database.merchant.findUnique.mockResolvedValue(merchant);
      database.otpChallenge.findFirst.mockResolvedValue(
        makeChallenge({
          expiresAt: new Date(Date.now() - 1000),
        }),
      );

      await expect(
        service.verifyLogin({
          email: merchant.email,
          code: '123456',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects a challenge that has reached the attempt limit', async () => {
      database.merchant.findUnique.mockResolvedValue(merchant);
      database.otpChallenge.findFirst.mockResolvedValue(
        makeChallenge({ attempts: 5 }),
      );

      await expect(
        service.verifyLogin({
          email: merchant.email,
          code: '123456',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(jwt.signAsync).not.toHaveBeenCalled();
    });

    it('increments the attempt count for an incorrect OTP', async () => {
      database.merchant.findUnique.mockResolvedValue(merchant);
      database.otpChallenge.findFirst.mockResolvedValue(makeChallenge());

      await expect(
        service.verifyLogin({
          email: merchant.email,
          code: '999999',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(database.otpChallenge.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'challenge-123',
            attempts: { lt: 5 },
          }),
          data: { attempts: { increment: 1 } },
        }),
      );

      expect(jwt.signAsync).not.toHaveBeenCalled();
    });

    it('issues a JWT only after consuming a valid OTP', async () => {
      database.merchant.findUnique.mockResolvedValue(merchant);
      database.otpChallenge.findFirst.mockResolvedValue(makeChallenge());
      database.otpChallenge.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.verifyLogin({
        email: merchant.email,
        code: '123456',
      });

      expect(result.accessToken).toBe('signed-test-jwt');

      expect(database.otpChallenge.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'challenge-123',
            codeHash: hashOtp(merchant.id, '123456'),
            consumedAt: null,
          }),
          data: { consumedAt: expect.any(Date) },
        }),
      );

      expect(jwt.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          sub: merchant.id,
          email: merchant.email,
          jti: expect.any(String),
        }),
      );
      expect(email.sendLoginAlert).toHaveBeenCalledWith(
        merchant.email,
        expect.objectContaining({ signedInAt: expect.any(Date) }),
      );
    });

    it('does not issue a JWT if OTP consumption loses a race', async () => {
      database.merchant.findUnique.mockResolvedValue(merchant);
      database.otpChallenge.findFirst.mockResolvedValue(makeChallenge());
      database.otpChallenge.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.verifyLogin({
          email: merchant.email,
          code: '123456',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(jwt.signAsync).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('records the token identifier and expiry for revocation', async () => {
      const exp = Math.floor(Date.now() / 1000) + 600;

      const result = await service.logout({
        userId: merchant.id,
        jti: 'token-identifier',
        exp,
      });

      expect(result).toEqual({ message: 'Logged out successfully' });

      expect(database.revokedToken.create).toHaveBeenCalledWith({
        data: {
          jti: 'token-identifier',
          merchantId: merchant.id,
          expiresAt: new Date(exp * 1000),
        },
      });
    });
  });

  describe('deleteAccount', () => {
    it('rejects an account that does not exist', async () => {
      database.merchant.findUnique.mockResolvedValue(null);

      await expect(service.deleteAccount(merchant.id)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );

      expect(database.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an account that has already been deleted', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...merchant,
        deletedAt: new Date(),
        profile: null,
      });

      await expect(service.deleteAccount(merchant.id)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );

      expect(database.$transaction).not.toHaveBeenCalled();
    });

    it('soft-deletes the merchant and suspends the profile', async () => {
      database.merchant.findUnique.mockResolvedValue({
        ...merchant,
        profile: { merchantId: merchant.id },
      });

      database.$transaction.mockImplementation(
        async (callback: (tx: typeof database) => Promise<unknown>) =>
          callback(database),
      );

      const result = await service.deleteAccount(merchant.id);

      expect(result).toEqual({
        message: 'Account deleted successfully',
      });

      expect(database.merchant.update).toHaveBeenCalledWith({
        where: { id: merchant.id },
        data: { deletedAt: expect.any(Date) },
      });

      expect(database.merchantProfile.update).toHaveBeenCalledWith({
        where: { merchantId: merchant.id },
        data: { accountStatus: 'SUSPENDED' },
      });
    });
  });
});

describe('AuthController email verification', () => {
  let app: INestApplication;
  const authService = { verifyEmail: vi.fn() };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    })
      .overrideGuard(ArcjetGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  it('starts the registration session without returning the JWT', async () => {
    authService.verifyEmail.mockResolvedValue({
      message: 'Email verified successfully',
      email: 'merchant@example.com',
      continueToLogin: false,
      accessToken: 'signed.jwt.token',
    });
    const dto = { token: 'a'.repeat(43) };

    const response = await request(app.getHttpServer())
      .post('/auth/verify-email')
      .send(dto)
      .expect(201);

    expect(response.body).toEqual({
      message: 'Email verified successfully',
      email: 'merchant@example.com',
      redirectTo: '/home',
    });
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toContain('access_token=signed.jwt.token');
    expect(cookies[0]).toContain('HttpOnly');
    expect(authService.verifyEmail).toHaveBeenCalledWith(dto);
  });

  it('uses a secure cross-site cookie for an HTTPS frontend origin', async () => {
    const previousFrontendUrl = process.env.FRONTEND_URL;
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.FRONTEND_URL = 'https://solaris.example';
    process.env.NODE_ENV = 'development';
    authService.verifyEmail.mockResolvedValue({
      message: 'Email verified successfully',
      email: 'merchant@example.com',
      continueToLogin: false,
      accessToken: 'signed.jwt.token',
    });
    const dto = { token: 'a'.repeat(43) };

    try {
      const response = await request(app.getHttpServer())
        .post('/auth/verify-email')
        .send(dto)
        .expect(201);

      const cookies = response.headers['set-cookie'] as unknown as string[];
      expect(cookies[0]).toContain('Secure');
      expect(cookies[0]).toContain('SameSite=None');
    } finally {
      if (previousFrontendUrl === undefined) {
        delete process.env.FRONTEND_URL;
      } else {
        process.env.FRONTEND_URL = previousFrontendUrl;
      }
      if (previousNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = previousNodeEnv;
      }
    }
  });

  it('does not set a session cookie for login-origin verification', async () => {
    authService.verifyEmail.mockResolvedValue({
      message: 'Email verified successfully',
      email: 'merchant@example.com',
      continueToLogin: true,
    });
    const dto = { token: 'a'.repeat(43) };

    const response = await request(app.getHttpServer())
      .post('/auth/verify-email')
      .send(dto)
      .expect(201);

    expect(response.body).toEqual({
      message: 'Email verified successfully',
      email: 'merchant@example.com',
      redirectTo: '/login',
    });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(authService.verifyEmail).toHaveBeenCalledWith(dto);
  });
});

describe('AuthController passkey login', () => {
  let app: INestApplication;
  const authService = { verifyPasskeyAuthentication: vi.fn() };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    })
      .overrideGuard(ArcjetGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  it('sets the session cookie without returning the JWT', async () => {
    authService.verifyPasskeyAuthentication.mockResolvedValue({
      accessToken: 'signed.passkey.jwt',
    });
    const dto = {
      response: {
        id: 'credential-id',
        rawId: 'credential-id',
        type: 'public-key',
        response: {
          clientDataJSON: 'client-data',
          authenticatorData: 'authenticator-data',
          signature: 'signature',
          userHandle: 'opaque-user-id',
        },
        clientExtensionResults: {},
      },
    };

    const response = await request(app.getHttpServer())
      .post('/auth/passkeys/authentication/verify')
      .send(dto)
      .set('User-Agent', 'Solaris test browser')
      .expect(200);

    expect(response.body).toEqual({
      message: 'Login successful',
      redirectTo: '/home',
    });
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies[0]).toContain('access_token=signed.passkey.jwt');
    expect(cookies[0]).toContain('HttpOnly');
    expect(authService.verifyPasskeyAuthentication).toHaveBeenCalledWith(
      expect.objectContaining({ response: expect.objectContaining(dto.response) }),
      { userAgent: 'Solaris test browser' },
    );
  });
});

describe('AuthController TOTP login', () => {
  let app: INestApplication;
  const authService = { verifyTotpLogin: vi.fn() };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    })
      .overrideGuard(ArcjetGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  it('sets the session cookie after second-factor verification', async () => {
    authService.verifyTotpLogin.mockResolvedValue({
      accessToken: 'signed.totp.jwt',
    });

    const response = await request(app.getHttpServer())
      .post('/auth/verify-totp-login')
      .send({ challengeToken: 'a'.repeat(43), code: '123456' })
      .set('User-Agent', 'Solaris test browser')
      .expect(200);

    expect(response.body).toEqual({
      message: 'Login successful',
      redirectTo: '/home',
    });
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies[0]).toContain('access_token=signed.totp.jwt');
    expect(cookies[0]).toContain('HttpOnly');
    expect(authService.verifyTotpLogin).toHaveBeenCalledWith({
      challengeToken: 'a'.repeat(43),
      code: '123456',
    }, { userAgent: 'Solaris test browser' });
  });
});

describe('AuthController.getProfile', () => {
  it('returns only the merchant identity, not the token metadata', () => {
    const controller = new AuthController({} as AuthService);

    const result = controller.getProfile({
      user: {
        userId: 'merchant-123',
        name: 'Test Merchant',
        email: 'merchant@example.com',
        jti: 'token-identifier',
        exp: 1893456000,
      },
    } as never);

    expect(result).toEqual({
      userId: 'merchant-123',
      name: 'Test Merchant',
      email: 'merchant@example.com',
    });
  });
});
