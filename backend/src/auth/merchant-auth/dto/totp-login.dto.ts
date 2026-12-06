import { IsString, Length, Matches } from 'class-validator';

export class TotpLoginDto {
  @IsString()
  @Length(43, 43)
  @Matches(/^[A-Za-z0-9_-]+$/)
  challengeToken!: string;

  @IsString()
  @Length(6, 19)
  @Matches(/^(?:\d{6}|(?:[A-Fa-f0-9]{4}-){3}[A-Fa-f0-9]{4})$/)
  code!: string;
}
