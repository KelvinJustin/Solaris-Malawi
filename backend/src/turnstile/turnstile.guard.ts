import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { TurnstileService } from './turnstile.service.js';

@Injectable()
export class TurnstileGuard implements CanActivate {
  constructor(private readonly turnstile: TurnstileService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = request.body?.turnstileToken;
    if (typeof token !== 'string' || token.trim() === '' || token.length > 2048) {
      throw new BadRequestException('Complete the security check to continue.');
    }
    if (!(await this.turnstile.verify(token, request.ip))) {
      throw new ForbiddenException('Security check failed. Please try again.');
    }
    return true;
  }
}
