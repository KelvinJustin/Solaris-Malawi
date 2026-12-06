import { IsString, MaxLength, MinLength } from 'class-validator';

export class ReauthenticatePasskeyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  password!: string;
}
