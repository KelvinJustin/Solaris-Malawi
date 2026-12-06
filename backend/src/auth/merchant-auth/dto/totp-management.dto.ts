import { IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

export class TotpManagementDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/)
  code!: string;
}
