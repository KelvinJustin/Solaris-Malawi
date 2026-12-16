// Decorators and helpers imported from NestJS core.
import {
  Body, // Extracts and validates the request body (piped into a DTO).
  Controller, // Marks this class as a route controller.
  Delete,
  Get, // HTTP GET method decorator.
  HttpCode, // Overrides the default HTTP status code a route returns.
  HttpStatus, // Enum of standard status codes (200, 201, 429...).
  Param,
  ParseUUIDPipe,
  Post, // HTTP POST method decorator.
  Put,
  Req, // Injects the raw Express request object.
  Res, // Injects the raw Express response object.
  UseGuards, // Attaches guard classes that run BEFORE the route handler.
} from '@nestjs/common';
import type { Request, Response } from 'express'; // Express types for raw req/res.

// The service holding the actual authentication business logic.
import { AuthService } from './auth.service.js';
// Current user decorator for extracting the user from the request.
import { CurrentUser } from './current-user.decorator.js';
// DTOs (Data Transfer Objects): define the shape + validation rules for
// each endpoint's request body. class-validator runs on these automatically.
import { RegisterAuthDto } from './dto/register-auth.dto.js';
import { LoginAuthDto } from './dto/login-auth.dto.js';
import { VerifyLoginDto } from './dto/verify-login.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { ResendVerificationDto } from './dto/resend-verification.dto.js';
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
// Guards: JwtAuthGuard checks the JWT cookie; ArcjetGuard blocks bots/abuse.
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { ArcjetGuard } from '../../arcjet/arcjet.guard.js';
import { TurnstileGuard } from '../../turnstile/turnstile.guard.js';

// Name of the cookie used to store the JWT. Defined once so "set" and
// "clear" can never drift apart and leave a stale cookie behind.
const COOKIE_NAME = 'access_token';

// Frontend route of the merchant home page, returned after a successful sign-in.
const MERCHANT_HOME = '/home';

// Shared settings for creating and clearing the authentication cookie.
function useSecureCrossSiteCookies() {
  const frontendUrl = process.env.FRONTEND_URL;

  if (frontendUrl) {
    try {
      return new URL(frontendUrl).protocol === 'https:';
    } catch {
      return process.env.NODE_ENV === 'production';
    }
  }

  return process.env.NODE_ENV === 'production';
}

function cookieOptions() {
  const secureCrossSite = useSecureCrossSiteCookies();

  return {
    httpOnly: true,
    secure: secureCrossSite,
    sameSite: secureCrossSite ? ('none' as const) : ('lax' as const),
    path: '/',
  };
}

// The cookie must live exactly as long as the JWT inside it ('1d' in
// AuthModule). Without maxAge it would be a session cookie that dies when the
// browser closes while the token is still valid. clearCookie() must NOT receive
// maxAge, so it gets cookieOptions and set() gets setCookieOptions.
const JWT_LIFETIME_MS = 24 * 60 * 60 * 1000;
function setCookieOptions() {
  return { ...cookieOptions(), maxAge: JWT_LIFETIME_MS };
}

// @Controller('auth') → every route in this class is prefixed with /auth,
// so @Post('login') becomes POST /auth/login.
@Controller('auth')
// ArcjetGuard runs FIRST for every route below: it checks the request
// against Arcjet's rules (shield, bot detection, rate limit) and throws
// 429/403 before the handler ever runs if anything looks malicious.
// Note: a @UseGuards on an INDIVIDUAL route below REPLACES this
// controller-level guard for that route (see getProfile).
@UseGuards(ArcjetGuard)
export class AuthController {
  // NestJS sees the AuthService type here, finds it in AuthModule's
  // providers/exports, and injects the singleton instance.
  constructor(private readonly authService: AuthService) {}

  // POST /auth/register — create a new merchant account.
  // @Body() pipes the JSON body through RegisterAuthDto's validation
  // (email format, password strength, etc.) BEFORE this method runs;
  // invalid payloads get a 400 automatically.
  @Post('register')
  @UseGuards(ArcjetGuard, TurnstileGuard)
  register(@Body() dto: RegisterAuthDto) {
    // Delegate merchant registration logic to the authentication service.
    return this.authService.register(dto);
  }

  // POST /auth/login — validate credentials. Accounts without TOTP receive the
  // session cookie immediately; accounts with TOTP receive a challenge token
  // for the authenticator step.
  @Post('login')
  @UseGuards(ArcjetGuard, TurnstileGuard)
  async login(
    @Body() dto: LoginAuthDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(dto, {
      userAgent: request.get('user-agent'),
    });

    if ('accessToken' in result) {
      response.cookie(COOKIE_NAME, result.accessToken, setCookieOptions());
      // The cookie alone is unreliable when the frontend and API live on
      // different sites (third-party cookie blocking), so the token is also
      // returned for the client to send as an Authorization: Bearer header.
      return {
        method: 'SESSION',
        accessToken: result.accessToken,
        redirectTo: MERCHANT_HOME,
      };
    }

    return result;
  }

  // POST /auth/verify-login — step 2 for merchants without TOTP or a passkey:
  // check the emailed OTP, then issue the session.
  @Post('verify-login')
  async verifyLogin(
    @Body() dto: VerifyLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.verifyLogin(dto, {
      userAgent: request.get('user-agent'),
    });
    response.cookie(COOKIE_NAME, result.accessToken, setCookieOptions());
    return {
      message: 'Login successful',
      redirectTo: MERCHANT_HOME,
      accessToken: result.accessToken,
    };
  }

  @Post('verify-totp-login')
  @HttpCode(HttpStatus.OK)
  async verifyTotpLogin(
    @Body() dto: TotpLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.verifyTotpLogin(dto, {
      userAgent: request.get('user-agent'),
    });
    response.cookie(COOKIE_NAME, result.accessToken, setCookieOptions());
    return {
      message: 'Login successful',
      redirectTo: MERCHANT_HOME,
      accessToken: result.accessToken,
    };
  }

  @Get('2fa/totp/status')
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  getTotpStatus(@CurrentUser() user: { userId: string }) {
    return this.authService.getTotpStatus(user.userId);
  }

  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  changePassword(
    @CurrentUser() user: { userId: string },
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.userId, dto);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ArcjetGuard, TurnstileGuard)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Get('notifications/login-alerts')
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  getLoginAlerts(@CurrentUser() user: { userId: string }) {
    return this.authService.getLoginAlerts(user.userId);
  }

  @Put('notifications/login-alerts')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  updateLoginAlerts(
    @CurrentUser() user: { userId: string },
    @Body() dto: UpdateLoginAlertsDto,
  ) {
    return this.authService.updateLoginAlerts(user.userId, dto);
  }

  @Post('2fa/totp/setup')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  startTotpSetup(
    @CurrentUser() user: { userId: string },
    @Body() dto: TotpSetupDto,
  ) {
    return this.authService.startTotpSetup(user.userId, dto);
  }

  @Post('2fa/totp/verify-setup')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  verifyTotpSetup(
    @CurrentUser() user: { userId: string },
    @Body() dto: TotpVerifySetupDto,
  ) {
    return this.authService.verifyTotpSetup(user.userId, dto);
  }

  @Post('2fa/totp/disable')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  disableTotp(
    @CurrentUser() user: { userId: string },
    @Body() dto: TotpManagementDto,
  ) {
    return this.authService.disableTotp(user.userId, dto);
  }

  @Post('2fa/recovery-codes/regenerate')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  regenerateRecoveryCodes(
    @CurrentUser() user: { userId: string },
    @Body() dto: TotpManagementDto,
  ) {
    return this.authService.regenerateRecoveryCodes(user.userId, dto);
  }

  // POST /auth/passkeys/authentication/options — start passwordless sign-in.
  @Post('passkeys/authentication/options')
  @HttpCode(HttpStatus.OK)
  generatePasskeyAuthenticationOptions() {
    return this.authService.generatePasskeyAuthenticationOptions();
  }

  // POST /auth/passkeys/authentication/verify — verify the assertion and issue
  // the same session (cookie + bearer token) used by password login.
  @Post('passkeys/authentication/verify')
  @HttpCode(HttpStatus.OK)
  async verifyPasskeyAuthentication(
    @Body() dto: PasskeyAuthenticationVerifyDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.verifyPasskeyAuthentication(dto, {
      userAgent: request.get('user-agent'),
    });
    response.cookie(COOKIE_NAME, result.accessToken, setCookieOptions());
    return {
      message: 'Login successful',
      redirectTo: MERCHANT_HOME,
      accessToken: result.accessToken,
    };
  }

  // GET /auth/passkeys — list credentials for the signed-in merchant.
  @Get('passkeys')
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  listPasskeys(@CurrentUser() user: { userId: string }) {
    return this.authService.listPasskeys(user.userId);
  }

  // POST /auth/passkeys/registration/options — require password re-entry
  // before beginning passkey enrollment.
  @Post('passkeys/registration/options')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  generatePasskeyRegistrationOptions(
    @CurrentUser() user: { userId: string },
    @Body() dto: PasskeyRegistrationOptionsDto,
  ) {
    return this.authService.generatePasskeyRegistrationOptions(
      user.userId,
      dto,
    );
  }

  @Post('passkeys/registration/verify')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  verifyPasskeyRegistration(
    @CurrentUser() user: { userId: string },
    @Body() dto: PasskeyRegistrationVerifyDto,
  ) {
    return this.authService.verifyPasskeyRegistration(user.userId, dto);
  }

  @Delete('passkeys/:id')
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  removePasskey(
    @CurrentUser() user: { userId: string },
    @Param('id', new ParseUUIDPipe()) passkeyId: string,
    @Body() dto: ReauthenticatePasskeyDto,
  ) {
    return this.authService.removePasskey(user.userId, passkeyId, dto);
  }

  // POST /auth/verify-email — consume the single-use token after the user
  // confirms on the frontend. The email link itself never mutates account state.
  @Post('verify-email')
  async verifyEmail(
    @Body() dto: VerifyEmailDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    // Verify the token and mark the email verified. A JWT is returned only
    // when the link was issued during registration.
    const result = await this.authService.verifyEmail(dto);
    if (result.accessToken) {
      response.cookie(COOKIE_NAME, result.accessToken, setCookieOptions());
    }
    return {
      message: result.message,
      email: result.email,
      redirectTo: result.continueToLogin ? '/login' : MERCHANT_HOME,
      // Returned alongside the cookie for the same third-party-cookie reason
      // as the login endpoints; absent when verification doesn't start a session.
      ...(result.accessToken ? { accessToken: result.accessToken } : {}),
    };
  }

  // POST /auth/resend-verification — send a fresh email-verification link.
  // Needed because register() cannot be called twice (409) and a link
  // expires after 10 minutes. Always answers with the same generic message.
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  resendVerification(@Body() dto: ResendVerificationDto) {
    return this.authService.resendVerification(dto);
  }

  // GET /auth/me — return the currently logged-in user's identity.
  //
  // IMPORTANT: this route-level @UseGuards REPLACES the controller-level
  // ArcjetGuard for this route. Right now /auth/me is only protected by
  // JwtAuthGuard. To protect it with BOTH, stack them:
  //   @UseGuards(ArcjetGuard, JwtAuthGuard)
  // (order matters: guards run left-to-right, so Arcjet cheaply rejects
  // abusive traffic before the more expensive JWT verification runs).
  @Get('me')
  @UseGuards(ArcjetGuard, JwtAuthGuard)
  getProfile(
    // The intersection type Request & { user: ... } reflects what the JWT
    // strategy does: it decodes the token and ATTACHES the payload to
    // request.user during the guard phase, so by the time this handler
    // runs, request.user is guaranteed to exist (the guard already 401'd
    // otherwise).
    @Req()
    request: Request & {
      user: {
        userId: string;
        name: string;
        email: string;
      };
    },
  ) {
    // Return the merchant identity. request.user also carries jti/exp (needed
    // by logout to revoke this exact token) but those are not for the client.
    return {
      userId: request.user.userId,
      name: request.user.name,
      email: request.user.email,
    };
  }

  // POST /auth/logout
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req()
    request: Request & {
      user: {
        userId: string;
        email: string;
        jti: string;
        exp: number;
      };
    },
    @Res({ passthrough: true }) response: Response,
  ) {
    // Revoke this specific JWT in the database first.
    await this.authService.logout({
      userId: request.user.userId,
      jti: request.user.jti,
      exp: request.user.exp,
    });

    // Clear the browser cookie after revocation succeeds.
    response.clearCookie(COOKIE_NAME, cookieOptions());

    // Return a success payload confirming the logout operation.
    return { message: 'Logged out successfully' };
  }

  // DELETE /auth/account
  // Soft-deletes the authenticated merchant's account.
  // The JWT is still valid until it expires — the strategy's
  // deletedAt check blocks any further use immediately.
  @UseGuards(JwtAuthGuard)
  @Delete('account')
  deleteAccount(@CurrentUser() user: { userId: string }) {
    // Delegate the soft-deletion of the authenticated merchant account to the authentication service.
    return this.authService.deleteAccount(user.userId);
  }
}
