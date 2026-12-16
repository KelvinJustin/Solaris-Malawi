import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

@Injectable()
export class TurnstileService {
  private readonly logger = new Logger(TurnstileService.name);

  constructor(private readonly config: ConfigService) {}

  async verify(token: string, remoteIp?: string): Promise<boolean> {
    const secret = this.config.get<string>('TURNSTILE_SECRET_KEY');
    if (!secret) {
      this.logger.error('TURNSTILE_SECRET_KEY is not configured');
      throw new ServiceUnavailableException('Security check is unavailable.');
    }

    const body = new URLSearchParams({ secret, response: token });
    if (remoteIp) body.set('remoteip', remoteIp);

    try {
      const response = await fetch(SITEVERIFY_URL, {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        this.logger.error(`Turnstile verification returned ${response.status}`);
        throw new ServiceUnavailableException('Security check is unavailable.');
      }
      const result = (await response.json()) as { success?: unknown };
      return result.success === true;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      this.logger.error('Turnstile verification failed', error);
      throw new ServiceUnavailableException('Security check is unavailable.');
    }
  }
}
