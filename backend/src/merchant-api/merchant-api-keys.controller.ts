import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/merchant-auth/jwt-auth.guard.js';
import { CurrentUser } from '../auth/merchant-auth/current-user.decorator.js';
import { CreateMerchantApiKeyDto } from './dto/create-merchant-api-key.dto.js';
import { MerchantApiKeysService } from './merchant-api-keys.service.js';

@UseGuards(JwtAuthGuard)
@Controller('merchants/api-keys')
export class MerchantApiKeysController {
  constructor(private readonly keysService: MerchantApiKeysService) {}

  @Post()
  create(
    @CurrentUser('userId') merchantId: string,
    @Body() dto: CreateMerchantApiKeyDto,
  ) {
    return this.keysService.create(merchantId, dto);
  }

  @Get()
  list(@CurrentUser('userId') merchantId: string) {
    return this.keysService.list(merchantId);
  }

  @Get(':id')
  get(
    @CurrentUser('userId') merchantId: string,
    @Param('id') id: string,
  ) {
    return this.keysService.get(merchantId, id);
  }

  @Delete(':id')
  revoke(
    @CurrentUser('userId') merchantId: string,
    @Param('id') id: string,
  ) {
    return this.keysService.revoke(merchantId, id);
  }
}
