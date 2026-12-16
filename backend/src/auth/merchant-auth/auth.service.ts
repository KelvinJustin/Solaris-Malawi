import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Injectable,
  Logger,
  NotFoundException,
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
import bcrypt from 'bcrypt';
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

import { DatabaseService } from '../../database/database.service.js';
import { EmailService } from '../../email/email.service.js';

import { LoginAuthDto } from './dto/login-auth.dto.js';
import { VerifyLoginDto } from './dto/verify-login.dto.js';
import { RegisterAuthDto } from './dto/register-auth.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { ResendVerificationDto } from './dto/resend-verification.dto.js';
import { UpdateAuthDto } from './dto/update-auth.dto.js';
import { PasskeyAuthenticationVerifyDto } from './dto/passkey-authentication-verify.dto.js';
import { PasskeyRegistrationOptionsDto } from './dto/passkey-registration-options.dto.js';
import { PasskeyRegistrationVerifyDto } from './dto/passkey-registration-verify.dto.js';
import { ReauthenticatePasskeyDto } from './dto/reauthenticate-passkey.dto.js';
import { TotpLoginDto } from './dto/totp-login.dto.js';
import { TotpManagementDto } from './dto/totp-management.dto.js';
import { TotpSetupDto } from './dto/totp-setup.dto.js';
import { TotpVerifySetupDto } from './dto/totp-verify-setup.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { UpdateLoginAlertsDto } from './dto/update-login-alerts.dto.js';
import { resolvePasswordHashCost } from './password-hash-cost.js';
import { TotpService } from './totp.service.js';

// Minimum gap between verification emails for the same account.
const RESEND_COOLDOWN_MS = 60 * 1000;
const EMAIL_VERIFICATION_LIFETIME_MS = 10 * 60 * 1000;
const PASSWORD_RESET_LIFETIME_MS = 15 * 60 * 1000;
const WEBAUTHN_CHALLENGE_LIFETIME_MS = 5 * 60 * 1000;
const TOTP_LOGIN_CHALLENGE_LIFETIME_MS = 5 * 60 * 1000;
const TOTP_SETUP_LIFETIME_MS = 10 * 60 * 1000;
const TOTP_MAX_ATTEMPTS = 5;
const TOTP_LOCK_LIFETIME_MS = 15 * 60 * 1000;

type MerchantTwoFactorRecord = {
  merchantId: string;
  enabled: boolean;
  secretCiphertext: string | null;
  secretIv: string | null;
  secretAuthTag: string | null;
  setupExpiresAt: Date | null;
  setupAttempts: number;
  confirmedAt: Date | null;
  lastUsedStep: bigint | null;
  failedAttempts: number;
  lockedUntil: Date | null;
};

type VerifyEmailResult = {
  message: string;
  email: string;
  continueToLogin: boolean;
  accessToken?: string;
};

export type LoginAlertContext = {
  userAgent?: string | null;
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly jwtService: JwtService,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
    private readonly totpService: TotpService,
  ) {}

  // ============================================================
  // SHARED OTP UTILITIES
  // ============================================================

  /**
   * Hashes a merchant OTP using a server-side secret so the database stores
   * only the derived value and never the raw one-time code.
   */
  private hashOtp(merchantId: string, code: string): string {
    return createHmac(
      'sha256',
      this.configService.getOrThrow<string>('OTP_SECRET'),
    )
      .update(`${merchantId}:${code}`)
      .digest('hex');
  }

  private hashVerificationToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private hashTotpLoginChallenge(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private hashRecoveryCode(merchantId: string, code: string): string {
    const normalized = code.replace(/-/g, '').toUpperCase();
    return createHmac(
      'sha256',
      this.configService.getOrThrow<string>('OTP_SECRET'),
    )
      .update(`${merchantId}:recovery:${normalized}`)
      .digest('hex');
  }

  private getEncryptedTotpSecret(factor: MerchantTwoFactorRecord): string {
    if (!factor.secretCiphertext || !factor.secretIv || !factor.secretAuthTag) {
      throw new InternalServerErrorException(
        'The authenticator configuration is incomplete.',
      );
    }

    return this.totpService.decryptSecret(
      factor.secretCiphertext,
      factor.secretIv,
      factor.secretAuthTag,
    );
  }

  private createRecoveryCodes(count = 10): string[] {
    return Array.from({ length: count }, () =>
      randomBytes(8)
        .toString('hex')
        .toUpperCase()
        .replace(/(.{4})/g, '$1-')
        .slice(0, -1),
    );
  }

  private async resetExpiredTotpLock(merchantId: string) {
    await this.databaseService.merchantTwoFactor.updateMany({
      where: {
        merchantId,
        lockedUntil: { lte: new Date() },
      },
      data: { failedAttempts: 0, lockedUntil: null },
    });
  }

  private async recordTotpFailure(factor: MerchantTwoFactorRecord) {
    const now = new Date();
    await this.databaseService.$transaction(async (tx) => {
      const incremented = await tx.merchantTwoFactor.updateMany({
        where: { merchantId: factor.merchantId, enabled: true },
        data: { failedAttempts: { increment: 1 } },
      });
      if (incremented.count !== 1) {
        return;
      }

      const latest = await tx.merchantTwoFactor.findUnique({
        where: { merchantId: factor.merchantId },
        select: { failedAttempts: true, lockedUntil: true },
      });
      if (
        latest &&
        latest.failedAttempts >= TOTP_MAX_ATTEMPTS &&
        !latest.lockedUntil
      ) {
        await tx.merchantTwoFactor.updateMany({
          where: {
            merchantId: factor.merchantId,
            enabled: true,
            lockedUntil: null,
          },
          data: {
            lockedUntil: new Date(now.getTime() + TOTP_LOCK_LIFETIME_MS),
          },
        });
      }
    });
  }

  private async assertPassword(merchantId: string, password: string) {
    const merchant = await this.databaseService.merchant.findUnique({
      where: { id: merchantId },
      select: { passwordHash: true },
    });

    if (!merchant || !(await bcrypt.compare(password, merchant.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
  }

  private async sendLoginAlert(
    merchant: {
      id: string;
      email: string;
      loginAlertsEnabled: boolean;
    },
    context: LoginAlertContext,
  ) {
    if (!merchant.loginAlertsEnabled) {
      return;
    }

    const userAgent =
      context.userAgent
        ?.replaceAll('\r', ' ')
        .replaceAll('\n', ' ')
        .replaceAll('\t', ' ')
        .trim()
        .slice(0, 200) || null;

    try {
      await this.emailService.sendLoginAlert(merchant.email, {
        signedInAt: new Date(),
        userAgent,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Login alert email failed for merchant ${merchant.id}: ${detail}`,
      );
    }
  }

  async changePassword(merchantId: string, dto: ChangePasswordDto) {
    const merchant = await this.databaseService.merchant.findUnique({
      where: { id: merchantId },
      select: { passwordHash: true },
    });

    if (
      !merchant ||
      !(await bcrypt.compare(dto.currentPassword, merchant.passwordHash))
    ) {
      throw new UnauthorizedException('Current password is incorrect.');
    }

    if (await bcrypt.compare(dto.newPassword, merchant.passwordHash)) {
      throw new BadRequestException(
        'New password must be different from the current password.',
      );
    }

    await this.databaseService.merchant.update({
      where: { id: merchantId },
      data: {
        passwordHash: await bcrypt.hash(
          dto.newPassword,
          resolvePasswordHashCost(),
        ),
      },
    });

    return { message: 'Password changed successfully.' };
  }

  async getLoginAlerts(merchantId: string) {
    const merchant = await this.databaseService.merchant.findUnique({
      where: { id: merchantId },
      select: { loginAlertsEnabled: true },
    });
    if (!merchant) {
      throw new NotFoundException('Merchant account not found.');
    }

    return { enabled: merchant.loginAlertsEnabled };
  }

  async updateLoginAlerts(merchantId: string, dto: UpdateLoginAlertsDto) {
    const merchant = await this.databaseService.merchant.update({
      where: { id: merchantId },
      data: { loginAlertsEnabled: dto.enabled },
      select: { loginAlertsEnabled: true },
    });

    return { enabled: merchant.loginAlertsEnabled };
  }

  private createVerificationLink(token: string): string {
    const link = new URL(
      '/verify-email',
      this.configService.getOrThrow<string>('FRONTEND_URL'),
    );
    link.searchParams.set('token', token);
    return link.toString();
  }

  private createPasswordResetLink(token: string): string {
    const link = new URL(
      '/login',
      this.configService.getOrThrow<string>('FRONTEND_URL'),
    );
    link.searchParams.set('resetToken', token);
    return link.toString();
  }

  private getWebAuthnConfig() {
    let frontendUrl: URL;
    try {
      frontendUrl = new URL(
        this.configService.getOrThrow<string>('FRONTEND_URL'),
      );
    } catch {
      throw new InternalServerErrorException(
        'WebAuthn requires a valid FRONTEND_URL origin',
      );
    }

    const isLocalhost =
      frontendUrl.hostname === 'localhost' ||
      frontendUrl.hostname === '127.0.0.1' ||
      frontendUrl.hostname === '[::1]';
    if (frontendUrl.protocol !== 'https:' && !isLocalhost) {
      throw new InternalServerErrorException(
        'WebAuthn requires HTTPS outside local development',
      );
    }

    return {
      rpID: frontendUrl.hostname,
      origin: frontendUrl.origin,
    };
  }

  private extractWebAuthnChallenge(
    response:
      | RegistrationResponseJSON
      | AuthenticationResponseJSON,
  ): string {
    let clientData: unknown;
    try {
      clientData = JSON.parse(
        Buffer.from(response.response.clientDataJSON, 'base64url').toString(
          'utf8',
        ),
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired passkey challenge');
    }

    if (
      !clientData ||
      typeof clientData !== 'object' ||
      Array.isArray(clientData)
    ) {
      throw new UnauthorizedException('Invalid or expired passkey challenge');
    }

    const challenge = (clientData as Record<string, unknown>).challenge;
    if (typeof challenge !== 'string' || !challenge) {
      throw new UnauthorizedException('Invalid or expired passkey challenge');
    }

    return challenge;
  }

  private async consumeWebAuthnChallenge(
    challengeValue: string,
    type: 'REGISTRATION' | 'AUTHENTICATION',
    merchantId?: string,
  ) {
    const challenge = await this.databaseService.webAuthnChallenge.findUnique({
      where: { challenge: challengeValue },
    });
    const now = new Date();

    if (
      !challenge ||
      challenge.type !== type ||
      challenge.consumedAt ||
      challenge.expiresAt.getTime() <= now.getTime() ||
      challenge.merchantId !== (merchantId ?? null)
    ) {
      throw new UnauthorizedException('Invalid or expired passkey challenge');
    }

    const consumed = await this.databaseService.webAuthnChallenge.updateMany({
      where: {
        id: challenge.id,
        type,
        merchantId: merchantId ?? null,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });

    if (consumed.count !== 1) {
      throw new UnauthorizedException('Invalid or expired passkey challenge');
    }

    return challenge;
  }

  private async createWebAuthnChallenge(
    challenge: string,
    type: 'REGISTRATION' | 'AUTHENTICATION',
    merchantId?: string,
    webauthnUserId?: string,
  ) {
    const now = new Date();
    await this.databaseService.webAuthnChallenge.deleteMany({
      where: { expiresAt: { lte: now } },
    });

    return this.databaseService.webAuthnChallenge.create({
      data: {
        challenge,
        type,
        expiresAt: new Date(now.getTime() + WEBAUTHN_CHALLENGE_LIFETIME_MS),
        ...(merchantId ? { merchantId } : {}),
        ...(webauthnUserId ? { webauthnUserId } : {}),
      },
    });
  }

  // ============================================================
  // REGISTRATION
  // ============================================================

  /**
   * Creates a new merchant account and the verification token required to
   * activate the email address using a short-lived magic link.
   *
   * Registration is intentionally split so the account record can be created
   * even if outbound email delivery fails; the account remains user-visible,
   * while the operator can retry the verification email separately.
   */
  async register(registerAuthDto: RegisterAuthDto) {
    const { name, email, password, phone } = registerAuthDto;

    const existingUser = await this.databaseService.merchant.findFirst({
      where: { OR: [{ email }, { phone }] },
    });

    if (existingUser) {
      throw new ConflictException(
        'Email or phone number is already registered',
      );
    }

    const hashedPassword = await bcrypt.hash(
      password,
      resolvePasswordHashCost(),
    );

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_LIFETIME_MS);

    const user = await this.databaseService.$transaction(async (tx) => {
      const created = await tx.merchant.create({
        data: { name, email, passwordHash: hashedPassword, phone },
      });

      await tx.emailVerificationToken.create({
        data: {
          merchantId: created.id,
          tokenHash: this.hashVerificationToken(token),
          expiresAt,
        },
      });

      await tx.merchantProfile.create({
        data: {
          merchantId: created.id,
          businessName: '',
          businessType: 'INDIVIDUAL',
          accountStatus: 'PENDING_SUBMISSION',
        },
      });

      return created;
    });

    // Email is sent OUTSIDE the transaction so a failure doesn't roll back the account
    try {
      await this.emailService.sendVerificationLink(
        email,
        this.createVerificationLink(token),
      );
    } catch {
      throw new ServiceUnavailableException(
        'Registration succeeded but we could not send your verification ' +
          'email. Please try again.',
      );
    }

    return { message: 'Verification email sent', email: user.email };
  }
  // ============================================================
  // LOGIN — FIRST FACTOR
  // ============================================================

  /**
   * Validates the merchant's password. Accounts without TOTP enabled receive a
   * session immediately; accounts with TOTP enabled get a short-lived challenge
   * for the authenticator step.
   *
   * We intentionally use a generic unauthorized response to avoid leaking
   * whether the email exists or whether the account is blocked.
   */
  async login(
    loginAuthDto: LoginAuthDto,
    context: LoginAlertContext = {},
  ): Promise<
    | { accessToken: string }
    | { method: 'EMAIL_OTP'; message: string; email: string }
    | { method: 'TOTP'; challengeToken: string }
  > {
    const { email, password } = loginAuthDto;

    const user = await this.databaseService.merchant.findUnique({
      where: { email },
      include: {
        profile: {
          select: {
            accountStatus: true,
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordMatch = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatch) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.deletedAt || user.profile?.accountStatus === 'SUSPENDED') {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.emailVerifiedAt) {
      throw new UnauthorizedException(
        'Please verify your email before logging in',
      );
    }

    const twoFactor = await this.databaseService.merchantTwoFactor.findUnique({
      where: { merchantId: user.id },
    });

    if (twoFactor?.enabled) {
      if (
        !twoFactor.confirmedAt ||
        !twoFactor.secretCiphertext ||
        !twoFactor.secretIv ||
        !twoFactor.secretAuthTag
      ) {
        throw new InternalServerErrorException(
          'The authenticator configuration is incomplete.',
        );
      }

      const now = new Date();
      await this.databaseService.otpChallenge.updateMany({
        where: {
          merchantId: user.id,
          purpose: 'LOGIN',
          consumedAt: null,
        },
        data: { consumedAt: now },
      });
      await this.databaseService.totpLoginChallenge.updateMany({
        where: { merchantId: user.id, consumedAt: null },
        data: { consumedAt: now },
      });
      await this.databaseService.totpLoginChallenge.deleteMany({
        where: {
          merchantId: user.id,
          OR: [{ consumedAt: { not: null } }, { expiresAt: { lte: now } }],
        },
      });

      const challengeToken = randomBytes(32).toString('base64url');
      await this.databaseService.totpLoginChallenge.create({
        data: {
          merchantId: user.id,
          tokenHash: this.hashTotpLoginChallenge(challengeToken),
          expiresAt: new Date(now.getTime() + TOTP_LOGIN_CHALLENGE_LIFETIME_MS),
        },
      });

      return {
        method: 'TOTP' as const,
        challengeToken,
      };
    }

    // Merchants with a registered passkey already hold a phishing-resistant
    // credential, so password login issues the session directly. Everyone
    // else (new accounts, no 2FA, no passkey) gets an emailed OTP challenge.
    const passkeyCount = await this.databaseService.merchantPasskey.count({
      where: { merchantId: user.id },
    });

    if (passkeyCount === 0) {
      await this.databaseService.otpChallenge.updateMany({
        where: {
          merchantId: user.id,
          purpose: 'LOGIN',
          consumedAt: null,
        },
        data: { consumedAt: new Date() },
      });

      const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      const challenge = await this.databaseService.otpChallenge.create({
        data: {
          merchantId: user.id,
          purpose: 'LOGIN',
          codeHash: this.hashOtp(user.id, code),
          expiresAt,
        },
      });

      try {
        await this.emailService.sendLoginCode(user.email, code);
      } catch (error) {
        await this.databaseService.otpChallenge.update({
          where: { id: challenge.id },
          data: { consumedAt: new Date() },
        });

        const failureType =
          error instanceof Error ? error.name : 'UnknownError';
        this.logger.warn(
          `Login verification code delivery failed for merchant ${user.id}: ${failureType}`,
        );

        throw new ServiceUnavailableException(
          'Unable to send the login verification code. Please try again.',
        );
      }

      return {
        method: 'EMAIL_OTP' as const,
        message: 'Login verification code sent',
        email: user.email,
      };
    }

    await this.databaseService.otpChallenge.updateMany({
      where: {
        merchantId: user.id,
        purpose: 'LOGIN',
        consumedAt: null,
      },
      data: { consumedAt: new Date() },
    });

    const payload = {
      sub: user.id,
      email: user.email,
      jti: randomUUID(),
    };
    const accessToken = await this.jwtService.signAsync(payload);
    void this.sendLoginAlert(user, context);

    return { accessToken };
  }

  // ============================================================
  // LOGIN — SECOND FACTOR
  // ============================================================

  /**
   * Completes the emailed-OTP second factor by validating the code against the
   * most recent unconsumed login challenge. The check fails closed on expired,
   * consumed, or exhausted challenges before a JWT is issued.
   */
  async verifyLogin(
    dto: VerifyLoginDto,
    context: LoginAlertContext = {},
  ) {
    const { email, code } = dto;

    const merchant = await this.databaseService.merchant.findUnique({
      where: { email },
    });

    if (!merchant || !merchant.emailVerifiedAt) {
      throw new UnauthorizedException(
        'Invalid or expired login verification code',
      );
    }

    const twoFactor = await this.databaseService.merchantTwoFactor.findUnique({
      where: { merchantId: merchant.id },
      select: { enabled: true },
    });
    if (twoFactor?.enabled) {
      await this.databaseService.otpChallenge.updateMany({
        where: {
          merchantId: merchant.id,
          purpose: 'LOGIN',
          consumedAt: null,
        },
        data: { consumedAt: new Date() },
      });
      throw new UnauthorizedException(
        'Invalid or expired login verification code',
      );
    }

    const challenge = await this.databaseService.otpChallenge.findFirst({
      where: {
        merchantId: merchant.id,
        purpose: 'LOGIN',
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (
      !challenge ||
      challenge.expiresAt.getTime() <= Date.now() ||
      challenge.attempts >= 5
    ) {
      throw new UnauthorizedException(
        'Invalid or expired login verification code',
      );
    }

    const submittedHash = this.hashOtp(merchant.id, code);

    const matches = timingSafeEqual(
      Buffer.from(submittedHash, 'hex'),
      Buffer.from(challenge.codeHash, 'hex'),
    );

    if (!matches) {
      await this.databaseService.otpChallenge.updateMany({
        where: {
          id: challenge.id,
          consumedAt: null,
          attempts: { lt: 5 },
          expiresAt: { gt: new Date() },
        },
        data: { attempts: { increment: 1 } },
      });

      throw new UnauthorizedException(
        'Invalid or expired login verification code',
      );
    }

    const consumed = await this.databaseService.otpChallenge.updateMany({
      where: {
        id: challenge.id,
        codeHash: submittedHash,
        consumedAt: null,
        attempts: { lt: 5 },
        expiresAt: { gt: new Date() },
      },
      data: { consumedAt: new Date() },
    });

    if (consumed.count !== 1) {
      throw new UnauthorizedException(
        'Invalid or expired login verification code',
      );
    }

    const payload = {
      sub: merchant.id,
      email: merchant.email,
      jti: randomUUID(),
    };

    const accessToken = await this.jwtService.signAsync(payload);
    void this.sendLoginAlert(merchant, context);

    return { accessToken };
  }

  async verifyTotpLogin(dto: TotpLoginDto, context: LoginAlertContext = {}) {
    const challenge = await this.databaseService.totpLoginChallenge.findUnique({
      where: { tokenHash: this.hashTotpLoginChallenge(dto.challengeToken) },
      include: {
        merchant: {
          include: {
            profile: { select: { accountStatus: true } },
          },
        },
      },
    });
    const merchant = challenge?.merchant;
    const now = new Date();

    if (
      !challenge ||
      challenge.consumedAt ||
      challenge.expiresAt.getTime() <= now.getTime() ||
      challenge.attempts >= TOTP_MAX_ATTEMPTS ||
      !merchant ||
      !merchant.emailVerifiedAt ||
      merchant.deletedAt ||
      merchant.profile?.accountStatus === 'SUSPENDED'
    ) {
      throw new UnauthorizedException('Invalid or expired authenticator challenge.');
    }

    await this.resetExpiredTotpLock(merchant.id);
    const factor = await this.databaseService.merchantTwoFactor.findUnique({
      where: { merchantId: merchant.id },
    });

    if (
      !factor?.enabled ||
      !factor.confirmedAt ||
      (factor.lockedUntil && factor.lockedUntil.getTime() > now.getTime())
    ) {
      throw new UnauthorizedException('Invalid or expired authenticator challenge.');
    }

    const isTotpCode = /^\d{6}$/.test(dto.code);
    let matchedStep: number | null = null;
    let recoveryCodeHash: string | null = null;

    if (isTotpCode) {
      const secret = this.getEncryptedTotpSecret(factor);
      matchedStep = await this.totpService.verifyCode(
        dto.code,
        secret,
        factor.lastUsedStep === null
          ? undefined
          : Number(factor.lastUsedStep),
      );
    } else {
      recoveryCodeHash = this.hashRecoveryCode(merchant.id, dto.code);
      const recoveryCode =
        await this.databaseService.merchantRecoveryCode.findFirst({
          where: {
            merchantId: merchant.id,
            codeHash: recoveryCodeHash,
            usedAt: null,
          },
          select: { id: true },
        });
      if (!recoveryCode) {
        recoveryCodeHash = null;
      }
    }

    if (matchedStep === null && recoveryCodeHash === null) {
      await this.databaseService.totpLoginChallenge.updateMany({
        where: {
          id: challenge.id,
          consumedAt: null,
          attempts: { lt: TOTP_MAX_ATTEMPTS },
          expiresAt: { gt: now },
        },
        data: { attempts: { increment: 1 } },
      });
      await this.recordTotpFailure(factor);
      throw new UnauthorizedException('Invalid or expired authenticator code.');
    }

    await this.databaseService.$transaction(async (tx) => {
      if (matchedStep !== null) {
        const updatedFactor = await tx.merchantTwoFactor.updateMany({
          where: {
            merchantId: merchant.id,
            enabled: true,
            lastUsedStep: factor.lastUsedStep,
            failedAttempts: factor.failedAttempts,
            lockedUntil: factor.lockedUntil,
          },
          data: {
            lastUsedStep: BigInt(matchedStep),
            failedAttempts: 0,
            lockedUntil: null,
          },
        });
        if (updatedFactor.count !== 1) {
          throw new UnauthorizedException(
            'Invalid or expired authenticator code.',
          );
        }
      } else if (recoveryCodeHash !== null) {
        const consumedRecoveryCode =
          await tx.merchantRecoveryCode.updateMany({
            where: {
              merchantId: merchant.id,
              codeHash: recoveryCodeHash,
              usedAt: null,
            },
            data: { usedAt: now },
          });
        if (consumedRecoveryCode.count !== 1) {
          throw new UnauthorizedException(
            'Invalid or expired authenticator code.',
          );
        }

        const resetFailures = await tx.merchantTwoFactor.updateMany({
          where: {
            merchantId: merchant.id,
            enabled: true,
            failedAttempts: factor.failedAttempts,
            lockedUntil: factor.lockedUntil,
          },
          data: { failedAttempts: 0, lockedUntil: null },
        });
        if (resetFailures.count !== 1) {
          throw new UnauthorizedException(
            'Invalid or expired authenticator challenge.',
          );
        }
      } else {
        throw new UnauthorizedException('Invalid or expired authenticator code.');
      }

      const consumedChallenge = await tx.totpLoginChallenge.updateMany({
        where: {
          id: challenge.id,
          consumedAt: null,
          attempts: { lt: TOTP_MAX_ATTEMPTS },
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (consumedChallenge.count !== 1) {
        throw new UnauthorizedException(
          'Invalid or expired authenticator challenge.',
        );
      }
    });

    const accessToken = await this.jwtService.signAsync({
      sub: merchant.id,
      email: merchant.email,
      jti: randomUUID(),
    });
    void this.sendLoginAlert(merchant, context);

    return { accessToken };
  }

  async getTotpStatus(merchantId: string) {
    const [factor, recoveryCodesRemaining] = await Promise.all([
      this.databaseService.merchantTwoFactor.findUnique({
        where: { merchantId },
      }),
      this.databaseService.merchantRecoveryCode.count({
        where: { merchantId, usedAt: null },
      }),
    ]);

    return {
      enabled: factor?.enabled ?? false,
      setupPending: Boolean(
        factor &&
          !factor.enabled &&
          factor.setupExpiresAt &&
          factor.setupExpiresAt.getTime() > Date.now(),
      ),
      confirmedAt: factor?.confirmedAt ?? null,
      recoveryCodesRemaining,
    };
  }

  async startTotpSetup(merchantId: string, dto: TotpSetupDto) {
    await this.assertPassword(merchantId, dto.password);

    const merchant = await this.databaseService.merchant.findUnique({
      where: { id: merchantId },
      select: { email: true },
    });
    if (!merchant) {
      throw new UnauthorizedException('Merchant account not found.');
    }

    const currentFactor =
      await this.databaseService.merchantTwoFactor.findUnique({
        where: { merchantId },
      });
    if (currentFactor?.enabled) {
      throw new ConflictException('Authenticator 2FA is already enabled.');
    }

    const setup = await this.totpService.createSetup(merchant.email);
    const expiresAt = new Date(Date.now() + TOTP_SETUP_LIFETIME_MS);
    await this.databaseService.merchantTwoFactor.upsert({
      where: { merchantId },
      create: {
        merchantId,
        enabled: false,
        ...setup.encryptedSecret,
        setupExpiresAt: expiresAt,
        setupAttempts: 0,
      },
      update: {
        enabled: false,
        ...setup.encryptedSecret,
        setupExpiresAt: expiresAt,
        setupAttempts: 0,
        confirmedAt: null,
        lastUsedStep: null,
        failedAttempts: 0,
        lockedUntil: null,
      },
    });

    return {
      qrCodeDataUrl: setup.qrCodeDataUrl,
      manualSetupKey: setup.secret,
      expiresAt,
    };
  }

  async verifyTotpSetup(merchantId: string, dto: TotpVerifySetupDto) {
    const factor = await this.databaseService.merchantTwoFactor.findUnique({
      where: { merchantId },
    });
    const now = new Date();

    if (
      !factor ||
      factor.enabled ||
      !factor.setupExpiresAt ||
      factor.setupExpiresAt.getTime() <= now.getTime() ||
      factor.setupAttempts >= TOTP_MAX_ATTEMPTS
    ) {
      throw new UnauthorizedException('Authenticator setup expired. Start again.');
    }

    const secret = this.getEncryptedTotpSecret(factor);
    const matchedStep = await this.totpService.verifyCode(dto.code, secret);
    if (matchedStep === null) {
      await this.databaseService.merchantTwoFactor.updateMany({
        where: {
          merchantId,
          enabled: false,
          secretCiphertext: factor.secretCiphertext,
          setupAttempts: { lt: TOTP_MAX_ATTEMPTS },
          setupExpiresAt: { equals: factor.setupExpiresAt, gt: now },
        },
        data: { setupAttempts: { increment: 1 } },
      });
      throw new UnauthorizedException('Invalid authenticator code.');
    }

    const recoveryCodes = this.createRecoveryCodes();
    await this.databaseService.$transaction(async (tx) => {
      const enabled = await tx.merchantTwoFactor.updateMany({
        where: {
          merchantId,
          enabled: false,
          secretCiphertext: factor.secretCiphertext,
          setupAttempts: { lt: TOTP_MAX_ATTEMPTS },
          setupExpiresAt: { equals: factor.setupExpiresAt, gt: now },
        },
        data: {
          enabled: true,
          confirmedAt: now,
          setupExpiresAt: null,
          setupAttempts: 0,
          lastUsedStep: BigInt(matchedStep),
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      if (enabled.count !== 1) {
        throw new UnauthorizedException('Authenticator setup expired. Start again.');
      }

      await tx.merchantRecoveryCode.deleteMany({ where: { merchantId } });
      await tx.merchantRecoveryCode.createMany({
        data: recoveryCodes.map((code) => ({
          merchantId,
          codeHash: this.hashRecoveryCode(merchantId, code),
        })),
      });
      await tx.otpChallenge.updateMany({
        where: {
          merchantId,
          purpose: 'LOGIN',
          consumedAt: null,
        },
        data: { consumedAt: now },
      });
    });

    return {
      message: 'Authenticator 2FA enabled.',
      recoveryCodes,
    };
  }

  async disableTotp(merchantId: string, dto: TotpManagementDto) {
    await this.assertPassword(merchantId, dto.password);
    const { factor, matchedStep } = await this.verifyManagementTotp(
      merchantId,
      dto.code,
    );

    await this.databaseService.$transaction(async (tx) => {
      const verified = await tx.merchantTwoFactor.updateMany({
        where: {
          merchantId,
          enabled: true,
          lastUsedStep: factor.lastUsedStep,
          failedAttempts: factor.failedAttempts,
          lockedUntil: factor.lockedUntil,
        },
        data: {
          lastUsedStep: BigInt(matchedStep),
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      if (verified.count !== 1) {
        throw new UnauthorizedException('Invalid or expired authenticator code.');
      }

      await tx.merchantRecoveryCode.deleteMany({ where: { merchantId } });
      await tx.merchantTwoFactor.deleteMany({
        where: { merchantId, enabled: true },
      });
    });

    return { message: 'Authenticator 2FA disabled.' };
  }

  async regenerateRecoveryCodes(
    merchantId: string,
    dto: TotpManagementDto,
  ) {
    await this.assertPassword(merchantId, dto.password);
    const { factor, matchedStep } = await this.verifyManagementTotp(
      merchantId,
      dto.code,
    );
    const recoveryCodes = this.createRecoveryCodes();

    await this.databaseService.$transaction(async (tx) => {
      const verified = await tx.merchantTwoFactor.updateMany({
        where: {
          merchantId,
          enabled: true,
          lastUsedStep: factor.lastUsedStep,
          failedAttempts: factor.failedAttempts,
          lockedUntil: factor.lockedUntil,
        },
        data: {
          lastUsedStep: BigInt(matchedStep),
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      if (verified.count !== 1) {
        throw new UnauthorizedException('Invalid or expired authenticator code.');
      }

      await tx.merchantRecoveryCode.deleteMany({ where: { merchantId } });
      await tx.merchantRecoveryCode.createMany({
        data: recoveryCodes.map((code) => ({
          merchantId,
          codeHash: this.hashRecoveryCode(merchantId, code),
        })),
      });
    });

    return { recoveryCodes };
  }

  private async verifyManagementTotp(merchantId: string, code: string) {
    await this.resetExpiredTotpLock(merchantId);
    const factor = await this.databaseService.merchantTwoFactor.findUnique({
      where: { merchantId },
    });
    const now = new Date();

    if (
      !factor?.enabled ||
      !factor.confirmedAt ||
      (factor.lockedUntil && factor.lockedUntil.getTime() > now.getTime())
    ) {
      throw new UnauthorizedException('Authenticator 2FA is not available.');
    }

    const secret = this.getEncryptedTotpSecret(factor);
    const matchedStep = await this.totpService.verifyCode(
      code,
      secret,
      factor.lastUsedStep === null ? undefined : Number(factor.lastUsedStep),
    );
    if (matchedStep === null) {
      await this.recordTotpFailure(factor);
      throw new UnauthorizedException('Invalid or expired authenticator code.');
    }

    return { factor, matchedStep };
  }

  // ============================================================
  // PASSKEY AUTHENTICATION
  // ============================================================

  async generatePasskeyAuthenticationOptions() {
    const { rpID } = this.getWebAuthnConfig();
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
    });

    await this.createWebAuthnChallenge(options.challenge, 'AUTHENTICATION');
    return options;
  }

  async verifyPasskeyAuthentication(
    dto: PasskeyAuthenticationVerifyDto,
    context: LoginAlertContext = {},
  ) {
    if (dto.response.id !== dto.response.rawId) {
      throw new UnauthorizedException('Passkey sign-in failed');
    }

    const challengeValue = this.extractWebAuthnChallenge(dto.response);
    const challenge = await this.consumeWebAuthnChallenge(
      challengeValue,
      'AUTHENTICATION',
    );

    const passkey = await this.databaseService.merchantPasskey.findUnique({
      where: { credentialId: dto.response.id },
      include: {
        merchant: {
          include: {
            profile: {
              select: { accountStatus: true },
            },
          },
        },
      },
    });
    const merchant = passkey?.merchant;

    if (
      !passkey ||
      !merchant ||
      !merchant.emailVerifiedAt ||
      merchant.deletedAt ||
      merchant.profile?.accountStatus === 'SUSPENDED' ||
      dto.response.response.userHandle !== passkey.webauthnUserId
    ) {
      throw new UnauthorizedException('Passkey sign-in failed');
    }

    const counter = Number(passkey.counter);
    if (!Number.isSafeInteger(counter) || counter < 0) {
      throw new UnauthorizedException('Passkey sign-in failed');
    }

    const { rpID, origin } = this.getWebAuthnConfig();
    let verification: Awaited<
      ReturnType<typeof verifyAuthenticationResponse>
    >;
    try {
      verification = await verifyAuthenticationResponse({
        response: dto.response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: passkey.credentialId,
          publicKey: passkey.publicKey,
          counter,
          transports: passkey.transports,
        },
      });
    } catch {
      throw new UnauthorizedException('Passkey sign-in failed');
    }

    if (
      !verification.verified ||
      !Number.isSafeInteger(verification.authenticationInfo.newCounter) ||
      verification.authenticationInfo.newCounter < 0
    ) {
      throw new UnauthorizedException('Passkey sign-in failed');
    }

    const now = new Date();
    const updated = await this.databaseService.merchantPasskey.updateMany({
      where: {
        id: passkey.id,
        counter: { lte: BigInt(verification.authenticationInfo.newCounter) },
      },
      data: {
        counter: BigInt(verification.authenticationInfo.newCounter),
        deviceType: verification.authenticationInfo.credentialDeviceType,
        backedUp: verification.authenticationInfo.credentialBackedUp,
        lastUsedAt: now,
      },
    });

    if (updated.count !== 1) {
      throw new UnauthorizedException('Passkey sign-in failed');
    }

    const accessToken = await this.jwtService.signAsync({
      sub: merchant.id,
      email: merchant.email,
      jti: randomUUID(),
    });
    void this.sendLoginAlert(merchant, context);

    return { accessToken };
  }

  // ============================================================
  // PASSKEY MANAGEMENT
  // ============================================================

  private async getPasskeyManagementMerchant(
    merchantId: string,
    password: string,
  ) {
    const merchant = await this.databaseService.merchant.findUnique({
      where: { id: merchantId },
      include: {
        profile: {
          select: { accountStatus: true },
        },
      },
    });

    if (
      !merchant ||
      !merchant.emailVerifiedAt ||
      merchant.deletedAt ||
      merchant.profile?.accountStatus === 'SUSPENDED' ||
      !(await bcrypt.compare(password, merchant.passwordHash))
    ) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    return merchant;
  }

  async listPasskeys(merchantId: string) {
    return this.databaseService.merchantPasskey.findMany({
      where: { merchantId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        deviceType: true,
        backedUp: true,
        lastUsedAt: true,
        createdAt: true,
      },
    });
  }

  async generatePasskeyRegistrationOptions(
    merchantId: string,
    dto: PasskeyRegistrationOptionsDto,
  ) {
    const merchant = await this.getPasskeyManagementMerchant(
      merchantId,
      dto.password,
    );
    const existingPasskeys =
      await this.databaseService.merchantPasskey.findMany({
        where: { merchantId },
        select: {
          credentialId: true,
          webauthnUserId: true,
          transports: true,
        },
        orderBy: { createdAt: 'asc' },
      });
    const webauthnUserId =
      existingPasskeys[0]?.webauthnUserId ??
      randomBytes(32).toString('base64url');
    const { rpID } = this.getWebAuthnConfig();
    const options = await generateRegistrationOptions({
      rpName: 'Solaris',
      rpID,
      userName: merchant.email,
      userID: Buffer.from(webauthnUserId, 'base64url'),
      userDisplayName: merchant.name,
      attestationType: 'none',
      excludeCredentials: existingPasskeys.map(
        ({ credentialId, transports }) => ({
          id: credentialId,
          transports,
        }),
      ),
      authenticatorSelection: {
        residentKey: 'required',
        userVerification: 'required',
      },
    });

    await this.createWebAuthnChallenge(
      options.challenge,
      'REGISTRATION',
      merchantId,
      webauthnUserId,
    );
    return options;
  }

  async verifyPasskeyRegistration(
    merchantId: string,
    dto: PasskeyRegistrationVerifyDto,
  ) {
    if (dto.response.id !== dto.response.rawId) {
      throw new UnauthorizedException('Passkey registration failed');
    }

    const challengeValue = this.extractWebAuthnChallenge(dto.response);
    const challenge = await this.consumeWebAuthnChallenge(
      challengeValue,
      'REGISTRATION',
      merchantId,
    );

    if (!challenge.webauthnUserId) {
      throw new UnauthorizedException(
        'Invalid or expired passkey challenge',
      );
    }

    const { rpID, origin } = this.getWebAuthnConfig();
    let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
    try {
      verification = await verifyRegistrationResponse({
        response: dto.response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
      });
    } catch {
      throw new UnauthorizedException('Passkey registration failed');
    }

    if (!verification.verified || !verification.registrationInfo.userVerified) {
      throw new UnauthorizedException('Passkey registration failed');
    }

    const { credential, credentialDeviceType, credentialBackedUp } =
      verification.registrationInfo;
    if (!Number.isSafeInteger(credential.counter) || credential.counter < 0) {
      throw new UnauthorizedException('Passkey registration failed');
    }

    const existing = await this.databaseService.merchantPasskey.findUnique({
      where: { credentialId: credential.id },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('This passkey is already registered');
    }

    const passkey = await this.databaseService.merchantPasskey.create({
      data: {
        merchantId,
        credentialId: credential.id,
        webauthnUserId: challenge.webauthnUserId,
        publicKey: credential.publicKey,
        counter: BigInt(credential.counter),
        transports: credential.transports ?? [],
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        name: dto.name,
      },
      select: {
        id: true,
        name: true,
        deviceType: true,
        backedUp: true,
        lastUsedAt: true,
        createdAt: true,
      },
    });

    return {
      message: 'Passkey added',
      passkey,
    };
  }

  async removePasskey(
    merchantId: string,
    passkeyId: string,
    dto: ReauthenticatePasskeyDto,
  ) {
    await this.getPasskeyManagementMerchant(merchantId, dto.password);
    const removed = await this.databaseService.merchantPasskey.deleteMany({
      where: { id: passkeyId, merchantId },
    });

    if (removed.count !== 1) {
      throw new UnauthorizedException('Passkey not found');
    }

    return { message: 'Passkey removed' };
  }

  // ============================================================
  // EMAIL VERIFICATION
  // ============================================================

  // Registration verification can start a session. Verification links sent
  // from an unverified login instead return to the password + login-OTP flow.
  /**
   * Confirms a merchant's email address by validating and atomically consuming
   * the single-use verification link.
   */
  async verifyEmail(dto: VerifyEmailDto): Promise<VerifyEmailResult> {
    const verification = await this.databaseService.emailVerificationToken.findUnique({
      where: { tokenHash: this.hashVerificationToken(dto.token) },
    });

    if (
      !verification ||
      verification.consumedAt ||
      verification.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('Invalid or expired verification link');
    }

    const merchant = await this.databaseService.merchant.findUnique({
      where: { id: verification.merchantId },
    });

    if (!merchant || merchant.deletedAt || merchant.emailVerifiedAt) {
      throw new UnauthorizedException('Invalid or expired verification link');
    }

    const now = new Date();
    await this.databaseService.$transaction(async (tx) => {
      const consumed = await tx.emailVerificationToken.updateMany({
        where: {
          id: verification.id,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (consumed.count !== 1) {
        throw new UnauthorizedException('Invalid or expired verification link');
      }

      const verified = await tx.merchant.updateMany({
        where: {
          id: merchant.id,
          emailVerifiedAt: null,
          deletedAt: null,
        },
        data: { emailVerifiedAt: now },
      });

      if (verified.count !== 1) {
        throw new UnauthorizedException('Invalid or expired verification link');
      }

      await tx.emailVerificationToken.updateMany({
        where: { merchantId: merchant.id, consumedAt: null },
        data: { consumedAt: now },
      });
    });

    const message = 'Email verified successfully';

    if (verification.continueToLogin) {
      return {
        message,
        email: merchant.email,
        continueToLogin: true,
      };
    }

    // Registration verification starts a session after proving mailbox ownership.
    const payload = {
      sub: merchant.id,
      email: merchant.email,
      jti: randomUUID(),
    };

    return {
      message,
      email: merchant.email,
      continueToLogin: false,
      accessToken: await this.jwtService.signAsync(payload),
    };
  }

  // ============================================================
  // EMAIL VERIFICATION — RESEND
  // ============================================================

  // Issues a fresh verification link for an account that registered but has
  // not verified yet (link expired or email lost).
  //
  // The response is intentionally identical whether or not the email exists,
  // is already verified, or is inside the cooldown, so this endpoint cannot
  // be used to discover which emails are registered.
  /**
   * Reissues a verification link only when the previous one has cooled down.
   *
   * This helps prevent verification-link spam while still allowing retries after
   * the request timeout window has passed.
   */
  async resendVerification(dto: ResendVerificationDto) {
    const { email } = dto;
    const generic = {
      message:
        'If that account is awaiting verification, a new verification link has been sent',
    };

    const merchant = await this.databaseService.merchant.findUnique({
      where: { email },
    });

    if (!merchant || merchant.emailVerifiedAt || merchant.deletedAt) {
      return generic;
    }

    // Cooldown: at most one new link per minute per account.
    const latest = await this.databaseService.emailVerificationToken.findFirst({
      where: { merchantId: merchant.id },
      orderBy: { createdAt: 'desc' },
    });

    if (
      latest &&
      Date.now() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS
    ) {
      return generic;
    }

    // Invalidate older links so only the newest one can verify the account.
    await this.databaseService.emailVerificationToken.updateMany({
      where: {
        merchantId: merchant.id,
        consumedAt: null,
      },
      data: { consumedAt: new Date() },
    });

    const token = randomBytes(32).toString('base64url');
    const challenge = await this.databaseService.emailVerificationToken.create({
      data: {
        merchantId: merchant.id,
        tokenHash: this.hashVerificationToken(token),
        expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_LIFETIME_MS),
        continueToLogin: true,
      },
    });

    try {
      await this.emailService.sendVerificationLink(
        merchant.email,
        this.createVerificationLink(token),
      );
    } catch {
      await this.databaseService.emailVerificationToken.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      });

      throw new ServiceUnavailableException(
        'Unable to send the verification email. Please try again.',
      );
    }

    return generic;
  }

  // ============================================================
  // PASSWORD RESET — FORGOT & RESET
  // ============================================================

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.trim().toLowerCase();
    const generic = {
      message:
        'If an account exists with this email address, you will receive instructions to reset your password.',
    };

    const merchant = await this.databaseService.merchant.findUnique({
      where: { email },
      select: { id: true, email: true, deletedAt: true },
    });

    if (!merchant || merchant.deletedAt) {
      return generic;
    }

    const latest = await this.databaseService.passwordResetToken.findFirst({
      where: { merchantId: merchant.id },
      orderBy: { createdAt: 'desc' },
    });

    if (
      latest &&
      Date.now() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS
    ) {
      return generic;
    }

    const now = new Date();
    await this.databaseService.passwordResetToken.updateMany({
      where: { merchantId: merchant.id, usedAt: null },
      data: { usedAt: now },
    });

    const token = randomBytes(32).toString('base64url');
    const resetRecord = await this.databaseService.passwordResetToken.create({
      data: {
        merchantId: merchant.id,
        tokenHash: this.hashVerificationToken(token),
        expiresAt: new Date(Date.now() + PASSWORD_RESET_LIFETIME_MS),
      },
    });

    try {
      await this.emailService.sendPasswordResetLink(
        merchant.email,
        this.createPasswordResetLink(token),
      );
    } catch {
      await this.databaseService.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      });

      throw new ServiceUnavailableException(
        'Unable to send the password reset email. Please try again.',
      );
    }

    return generic;
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = this.hashVerificationToken(dto.token);
    const resetRecord =
      await this.databaseService.passwordResetToken.findUnique({
        where: { tokenHash },
      });

    if (
      !resetRecord ||
      resetRecord.usedAt ||
      resetRecord.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('Invalid or expired password reset link.');
    }

    const merchant = await this.databaseService.merchant.findUnique({
      where: { id: resetRecord.merchantId },
      select: { id: true, deletedAt: true },
    });

    if (!merchant || merchant.deletedAt) {
      throw new UnauthorizedException('Invalid or expired password reset link.');
    }

    const now = new Date();
    const passwordHash = await bcrypt.hash(
      dto.newPassword,
      resolvePasswordHashCost(),
    );

    await this.databaseService.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: {
          id: resetRecord.id,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (consumed.count !== 1) {
        throw new UnauthorizedException(
          'Invalid or expired password reset link.',
        );
      }

      const updated = await tx.merchant.updateMany({
        where: { id: merchant.id, deletedAt: null },
        data: { passwordHash, passwordChangedAt: now },
      });

      if (updated.count !== 1) {
        throw new UnauthorizedException(
          'Invalid or expired password reset link.',
        );
      }

      await tx.passwordResetToken.updateMany({
        where: { merchantId: merchant.id, usedAt: null },
        data: { usedAt: now },
      });
    });

    return {
      message:
        'Password reset successfully. You can now log in with your new password.',
    };
  }

  // ============================================================
  // LOGOUT
  // ============================================================

  async logout(user: { userId: string; jti: string; exp: number }) {
    await this.databaseService.revokedToken.create({
      data: {
        jti: user.jti,
        merchantId: user.userId,
        expiresAt: new Date(user.exp * 1000),
      },
    });

    return { message: 'Logged out successfully' };
  }

  // ============================================================
  // PLACEHOLDERS
  // ============================================================

  update(id: number, updateAuthDto: UpdateAuthDto) {
    return `This action updates a #${id} auth`;
  }

  // Soft-delete the merchant account. We never hard-delete because
  // financial records, audit trails, and KYC documents must remain
  // intact for reconciliation. Setting deletedAt makes the account
  // unreachable without destroying any trace of it.
  //
  // We also suspend the profile so it cannot be approved or used
  // for payments even if someone finds a way to reference it.
  async deleteAccount(userId: string) {
    const merchant = await this.databaseService.merchant.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!merchant || merchant.deletedAt) {
      throw new UnauthorizedException('Account not found');
    }

    await this.databaseService.$transaction(async (tx) => {
      // Mark the merchant account as deleted.
      await tx.merchant.update({
        where: { id: userId },
        data: { deletedAt: new Date() },
      });

      // If a profile exists, suspend it so it can't be approved
      // or used for payouts. We don't delete it — it stays for
      // audit and financial reconciliation purposes.
      if (merchant.profile) {
        await tx.merchantProfile.update({
          where: { merchantId: userId },
          data: { accountStatus: 'SUSPENDED' },
        });
      }
    });

    return { message: 'Account deleted successfully' };
  }
}
