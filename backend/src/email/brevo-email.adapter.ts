import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface EmailMessage {
  to: string;
  from: string;
  subject: string;
  text: string;
  html?: string;
}

interface BrevoSender {
  email: string;
  name?: string;
}

@Injectable()
export class BrevoEmailAdapter {
  private readonly apiKey: string | undefined;

  constructor(configService: ConfigService) {
    this.apiKey =
      configService.get<string>('BREVO_API_KEY')?.trim() || undefined;
  }

  isConfigured(): boolean {
    return this.apiKey !== undefined;
  }

  async send(message: EmailMessage): Promise<void> {
    if (!this.apiKey) {
      throw new Error('BREVO_API_KEY is not configured');
    }

    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': this.apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: this.parseSender(message.from),
        to: [{ email: message.to }],
        subject: message.subject,
        textContent: message.text,
        ...(message.html ? { htmlContent: message.html } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const details = (await response.text()).trim().slice(0, 500);
      throw new Error(
        `Brevo email API returned HTTP ${response.status}` +
          (details ? `: ${details}` : ''),
      );
    }
  }

  private parseSender(from: string): BrevoSender {
    const match = from.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/);
    const email = (match?.[2] ?? from).trim();
    const name = match?.[1].trim().replace(/^["']|["']$/g, '');

    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
      throw new Error(
        'SMTP_FROM must contain a valid sender email address for Brevo fallback',
      );
    }

    return name ? { email, name } : { email };
  }
}
