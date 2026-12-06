import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BrevoEmailAdapter } from './brevo-email.adapter.js';
import { EmailService } from './email.service.js';

@Module({
  imports: [ConfigModule],
  providers: [EmailService, BrevoEmailAdapter],
  exports: [EmailService],
})
export class EmailModule {}
