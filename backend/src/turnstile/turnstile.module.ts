import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TurnstileGuard } from './turnstile.guard.js';
import { TurnstileService } from './turnstile.service.js';

@Module({
  imports: [ConfigModule],
  providers: [TurnstileGuard, TurnstileService],
  exports: [TurnstileGuard, TurnstileService],
})
export class TurnstileModule {}
