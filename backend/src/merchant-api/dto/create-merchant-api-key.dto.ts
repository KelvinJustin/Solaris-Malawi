import {
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { MerchantApiKeyEnvironment } from '../../generated/prisma/enums.js';

export class CreateMerchantApiKeyDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsEnum(MerchantApiKeyEnvironment)
  environment!: MerchantApiKeyEnvironment;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;
}
