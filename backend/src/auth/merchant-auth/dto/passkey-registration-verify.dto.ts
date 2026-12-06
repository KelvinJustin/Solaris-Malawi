import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import type {
  AuthenticatorAttestationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';

class AuthenticatorAttestationResponseDto implements AuthenticatorAttestationResponseJSON {
  @IsString()
  clientDataJSON!: string;

  @IsString()
  attestationObject!: string;

  @IsOptional()
  @IsString()
  authenticatorData?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  transports?: string[];

  @IsOptional()
  @IsInt()
  publicKeyAlgorithm?: number;

  @IsOptional()
  @IsString()
  publicKey?: string;
}

class RegistrationResponseDto implements RegistrationResponseJSON {
  @IsString()
  id!: string;

  @IsString()
  rawId!: string;

  @IsIn(['public-key'])
  type!: RegistrationResponseJSON['type'];

  @IsObject()
  @ValidateNested()
  @Type(() => AuthenticatorAttestationResponseDto)
  response!: AuthenticatorAttestationResponseDto;

  @IsObject()
  clientExtensionResults!: RegistrationResponseJSON['clientExtensionResults'];

  @IsOptional()
  @IsString()
  authenticatorAttachment?: RegistrationResponseJSON['authenticatorAttachment'];
}

export class PasskeyRegistrationVerifyDto {
  @IsObject()
  @ValidateNested()
  @Type(() => RegistrationResponseDto)
  response!: RegistrationResponseDto;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;
}
