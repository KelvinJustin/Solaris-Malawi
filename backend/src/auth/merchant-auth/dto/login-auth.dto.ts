import {
  IsString,
  IsEmail,
  IsNotEmpty,
  MinLength,
  MaxLength,
} from 'class-validator';

export class LoginAuthDto {
  @IsEmail()
  email!: string;

  @IsString()
  password!: string;

  // Checked by TurnstileGuard; declared here so the whitelist accepts it.
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  turnstileToken!: string;
}
