import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { MerchantApiAuthService } from './merchant-api-auth.service.js';

@Injectable()
export class MerchantApiAuthGuard implements CanActivate {
  constructor(private readonly authService: MerchantApiAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { merchantApi?: unknown }>();
    request.merchantApi = await this.authService.authenticate(request);
    return true;
  }
}
