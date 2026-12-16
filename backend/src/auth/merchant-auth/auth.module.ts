import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import { DatabaseModule } from '../../database/database.module.js';
import { EmailModule } from '../../email/email.module.js';

import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { TotpService } from './totp.service.js';
import { JwtStrategy } from './jwt/jwt.strategy.js';
import { ArcjetGuard } from '../../arcjet/arcjet.guard.js';
import { TurnstileModule } from '../../turnstile/turnstile.module.js';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    EmailModule,
    TurnstileModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '1d' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, TotpService, JwtStrategy, ArcjetGuard],
  exports: [AuthService],
})
export class AuthModule {}
