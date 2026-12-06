import { IsString, MaxLength, MinLength } from 'class-validator';

export class PasskeyRegistrationOptionsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  password!: string;
}
