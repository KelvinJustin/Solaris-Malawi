
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import { BrevoEmailAdapter } from './brevo-email.adapter.js';
import { EmailService } from './email.service.js';

vi.mock('nodemailer', () => ({
  default: {
    createTransport: vi.fn(),
  },
}));

describe('EmailService', () => {
  let service: EmailService;

  const mockTransporter = {
    verify: vi.fn(),
    sendMail: vi.fn(),
  };

  const mockBrevoEmailAdapter = {
    isConfigured: vi.fn(() => false),
    send: vi.fn(),
  };

  const configValues: Record<string, string> = {
    SMTP_SERVER: '127.0.0.1',
    SMTP_PORT: '1025',
    SMTP_FROM: 'Solaris Malawi <no-reply@solaris.local>',
    NODE_ENV: 'development',
  };

  const mockConfigService = {
    getOrThrow: vi.fn((key: string) => {
      const value = configValues[key];

      if (value === undefined) {
        throw new Error(`Missing configuration: ${key}`);
      }

      return value;
    }),
    get: vi.fn((key: string) => configValues[key]),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mockTransporter.verify.mockReset();
    mockTransporter.sendMail.mockReset();
    mockBrevoEmailAdapter.isConfigured.mockReset();
    mockBrevoEmailAdapter.isConfigured.mockReturnValue(false);
    mockBrevoEmailAdapter.send.mockReset();

    vi.mocked(nodemailer.createTransport).mockReturnValue(
      mockTransporter as never,
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailService,
        {
          provide: BrevoEmailAdapter,
          useValue: mockBrevoEmailAdapter,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get(EmailService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should configure Mailpit without authentication', () => {
    expect(nodemailer.createTransport).toHaveBeenCalledWith({
      host: '127.0.0.1',
      port: 1025,
      secure: false,
      ignoreTLS: true,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
    });
  });

  it('should verify the SMTP connection on initialization', async () => {
    mockTransporter.verify.mockImplementation(
      (callback: (error: Error | null) => void) => callback(null),
    );

    await service.onModuleInit();

    expect(mockTransporter.verify).toHaveBeenCalled();
  });

  it('should send a verification email containing the magic link', async () => {
    mockTransporter.sendMail.mockResolvedValue({
      messageId: 'test-message-id',
    });

    await service.sendVerificationLink(
      'jane@example.com',
      'https://solaris.example/verify-email?token=abc123',
    );

    expect(mockBrevoEmailAdapter.send).not.toHaveBeenCalled();
    expect(mockTransporter.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Solaris Malawi <no-reply@solaris.local>',
        to: 'jane@example.com',
        subject: 'Verify your Solaris email',
        text: `Verify your Solaris email by opening this link:

https://solaris.example/verify-email?token=abc123

This link expires in 10 minutes and can only be used once.

If you did not request this link, you can ignore this email.`,
        html: expect.stringContaining('https://solaris.example/verify-email?token=abc123'),
      }),
    );
  });

  it('should send a login verification email', async () => {
    mockTransporter.sendMail.mockResolvedValue({
      messageId: 'login-message-id',
    });

    await service.sendLoginCode('jane@example.com', '654321');

    expect(mockBrevoEmailAdapter.send).not.toHaveBeenCalled();
    expect(mockTransporter.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Solaris Malawi <no-reply@solaris.local>',
        to: 'jane@example.com',
        subject: 'Your Solaris login verification code',
        text: `Your Solaris login code is 654321.

This code expires in 10 minutes.
If you did not attempt to log in, secure your account.`,
        html: expect.stringContaining('Your login code'),
      }),
    );
  });

  it('should send a branded successful-login alert', async () => {
    mockTransporter.sendMail.mockResolvedValue({
      messageId: 'login-alert-message-id',
    });
    const signedInAt = new Date('2026-12-06T10:00:00.000Z');

    await service.sendLoginAlert('jane@example.com', {
      signedInAt,
      userAgent: 'Solaris test browser',
    });

    expect(mockTransporter.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'jane@example.com',
        subject: 'New sign-in to your Solaris account',
        text: expect.stringContaining('Solaris test browser'),
        html: expect.stringContaining('New sign-in detected'),
      }),
    );
  });

  it('uses Brevo when SMTP sending fails', async () => {
    mockBrevoEmailAdapter.isConfigured.mockReturnValue(true);
    mockTransporter.sendMail.mockRejectedValue(new Error('SMTP unavailable'));

    await service.sendLoginCode('jane@example.com', '654321');

    expect(mockBrevoEmailAdapter.send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Solaris Malawi <no-reply@solaris.local>',
        to: 'jane@example.com',
        subject: 'Your Solaris login verification code',
        text: `Your Solaris login code is 654321.

This code expires in 10 minutes.
If you did not attempt to log in, secure your account.`,
        html: expect.stringContaining('YOUR ONE-TIME CODE'),
      }),
    );
  });

  it('uses Brevo directly after SMTP fails its startup verification', async () => {
    const smtpError = new Error('SMTP connection refused');
    mockBrevoEmailAdapter.isConfigured.mockReturnValue(true);
    mockTransporter.verify.mockImplementation(
      (callback: (error: Error | null) => void) => callback(smtpError),
    );

    await service.onModuleInit();
    await service.sendVerificationLink(
      'jane@example.com',
      'https://solaris.example/verify-email?token=abc123',
    );

    expect(mockTransporter.sendMail).not.toHaveBeenCalled();
    expect(mockBrevoEmailAdapter.send).toHaveBeenCalled();
  });

  it('reports both delivery failures instead of claiming the email was sent', async () => {
    mockBrevoEmailAdapter.isConfigured.mockReturnValue(true);
    mockTransporter.sendMail.mockRejectedValue(new Error('SMTP unavailable'));
    mockBrevoEmailAdapter.send.mockRejectedValue(new Error('Brevo rejected request'));

    await expect(
      service.sendVerificationLink(
        'jane@example.com',
        'https://solaris.example/verify-email?token=abc123',
      ),
    ).rejects.toThrow('SMTP and Brevo email delivery both failed');
  });

  it('should reject an invalid SMTP port', () => {
    const invalidConfig = {
      ...mockConfigService,
      getOrThrow: vi.fn((key: string) => {
        if (key === 'SMTP_PORT') return 'invalid';
        return configValues[key];
      }),
    };

    expect(
      () =>
        new EmailService(
          invalidConfig as unknown as ConfigService,
          mockBrevoEmailAdapter as unknown as BrevoEmailAdapter,
        ),
    ).toThrow('SMTP_PORT must be a valid TCP port');
  });
});
