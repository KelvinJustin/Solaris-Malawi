import { Type } from 'class-transformer';
import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import type {
  AuthenticationResponseJSON,
  AuthenticatorAssertionResponseJSON,
} from '@simplewebauthn/server';

class AuthenticatorAssertionResponseDto implements AuthenticatorAssertionResponseJSON {
  @IsString()
  clientDataJSON!: string;

  @IsString()
  authenticatorData!: string;

  @IsString()
  signature!: string;

  @IsOptional()
  @IsString()
  userHandle?: string;
}

class AuthenticationResponseDto implements AuthenticationResponseJSON {
  @IsString()
  id!: string;

  @IsString()
  rawId!: string;

  @IsIn(['public-key'])
  type!: AuthenticationResponseJSON['type'];

  @IsObject()
  @ValidateNested()
  @Type(() => AuthenticatorAssertionResponseDto)
  response!: AuthenticatorAssertionResponseDto;

  @IsObject()
  clientExtensionResults!: AuthenticationResponseJSON['clientExtensionResults'];

  @IsOptional()
  @IsString()
  authenticatorAttachment?: AuthenticationResponseJSON['authenticatorAttachment'];
}

export class PasskeyAuthenticationVerifyDto {
  @IsObject()
  @ValidateNested()
  @Type(() => AuthenticationResponseDto)
  response!: AuthenticationResponseDto;
}
