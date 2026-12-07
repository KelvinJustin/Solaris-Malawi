import {
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

function getJwtFailureReason(value: unknown): string {
  if (value instanceof UnauthorizedException) {
    const response = value.getResponse();
    const message =
      typeof response === 'string'
        ? response
        : typeof response === 'object' &&
            response !== null &&
            'message' in response &&
            typeof response.message === 'string'
          ? response.message
          : '';

    switch (message) {
      case 'Invalid authentication token':
        return 'invalid-payload';
      case 'Token has been revoked':
        return 'revoked';
      case 'This account no longer exists':
        return 'missing-or-deleted-merchant';
      case 'This account is suspended':
        return 'suspended-merchant';
      default:
        return 'unauthorized';
    }
  }

  if (value instanceof Error) {
    switch (value.name) {
      case 'TokenExpiredError':
        return 'expired-token';
      case 'NotBeforeError':
        return 'not-yet-valid-token';
      case 'JsonWebTokenError':
        return 'invalid-jwt';
      default:
        return 'authentication-error';
    }
  }

  return 'no-authenticated-user';
}

/**
 * Thin wrapper around the Passport JWT strategy.
 *
 * This keeps route decorators readable while ensuring all authenticated
 * merchant routes still go through the same JWT validation logic.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly logger = new Logger(JwtAuthGuard.name);

  handleRequest<TUser = unknown>(
    err: unknown,
    user: TUser | null | false,
    info: unknown,
    context: ExecutionContext,
  ): TUser {
    if (err || !user) {
      const request = this.getRequest(context);
      const authorization = request.headers?.authorization;
      const cookieHeaderPresent = Boolean(request.headers?.cookie);
      const accessTokenCookiePresent = Boolean(
        request.cookies?.access_token,
      );
      const bearerTokenPresent =
        typeof authorization === 'string' &&
        authorization.startsWith('Bearer ');

      this.logger.warn({
        method: request.method,
        route: request.route?.path ?? '<unmatched-route>',
        cookieHeaderPresent,
        accessTokenCookiePresent,
        bearerTokenPresent,
        reason:
          !accessTokenCookiePresent && !bearerTokenPresent
            ? cookieHeaderPresent
              ? 'access-token-cookie-missing'
              : 'missing-session-token'
            : getJwtFailureReason(info ?? err),
      }, 'Merchant JWT authentication rejected');
    }

    return super.handleRequest(err, user, info, context);
  }
}
