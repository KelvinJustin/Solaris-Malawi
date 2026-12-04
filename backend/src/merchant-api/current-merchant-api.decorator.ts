import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedMerchantApi } from './interfaces/authenticated-merchant-api.interface.js';

export const CurrentMerchantApi = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedMerchantApi => {
    const request = ctx.switchToHttp().getRequest();
    return request.merchantApi;
  },
);
