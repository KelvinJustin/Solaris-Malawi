import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import {
    BrevoEmailAdapter,
    type EmailMessage,
} from './brevo-email.adapter.js';
import { renderOtpEmail } from './email-template.js';

@Injectable()
export class EmailService implements OnModuleInit {
    private readonly transporter: Transporter;
    private readonly logger = new Logger(EmailService.name);
    private smtpState: 'unverified' | 'available' | 'unavailable' =
        'unverified';
    private smtpFailure: unknown;

    constructor(
        private readonly configService: ConfigService,
        private readonly brevoEmailAdapter: BrevoEmailAdapter,
    ) {
        const smtpHost = this.configService.getOrThrow<string>('SMTP_SERVER');
        const smtpPort = Number(
            this.configService.getOrThrow<string>('SMTP_PORT'),
        );

        if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
            throw new Error('SMTP_PORT must be a valid TCP port');
        }

        const smtpUser = this.configService.get<string>('SMTP_USER');
        const smtpApiKey = this.configService.get<string>('SMTP_API_KEY');

        const isProduction =
            this.configService.get<string>('NODE_ENV') === 'production';

        this.transporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpPort === 465,

            ...(smtpUser && smtpApiKey
                ? {
                    auth: {
                        user: smtpUser,
                        pass: smtpApiKey,
                    },
                }
                : {}),

            ...(!isProduction ? { ignoreTLS: true } : {}),
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 10_000,
        });
    }

    async onModuleInit() {
        try {
            await new Promise((resolve, reject) => {
                this.transporter.verify((error) => {
                    if (error) {
                        return reject(error);
                    }
                    resolve(true);
                });
            });
            this.smtpState = 'available';
            this.logger.log('SMTP connection established');
        } catch (error) {
            this.smtpState = 'unavailable';
            this.smtpFailure = error;
            const fallbackMessage = this.brevoEmailAdapter.isConfigured()
                ? 'Brevo HTTPS fallback is configured.'
                : 'Configure BREVO_API_KEY to enable the HTTPS fallback.';
            this.logger.warn(
                `SMTP connection failed: ${this.getErrorMessage(error)}. ` +
                    fallbackMessage,
            );
        }
    }

    async sendEmail(
        to: string,
        subject: string,
        text: string,
        html?: string,
    ) {
        const message: EmailMessage = {
            from: this.configService.getOrThrow<string>('SMTP_FROM'),
            to,
            subject,
            text,
            ...(html ? { html } : {}),
        };

        if (this.smtpState === 'unavailable') {
            return this.sendWithBrevo(message, this.smtpFailure);
        }

        try {
            const result = await this.transporter.sendMail(message);
            this.smtpState = 'available';
            return result;
        } catch (smtpError) {
            this.smtpState = 'unavailable';
            this.smtpFailure = smtpError;
            this.logger.warn(
                'SMTP delivery failed; trying Brevo HTTPS fallback: ' +
                    this.getErrorMessage(smtpError),
            );
            return this.sendWithBrevo(message, smtpError);
        }
    }

    private async sendWithBrevo(message: EmailMessage, smtpError: unknown) {
        if (!this.brevoEmailAdapter.isConfigured()) {
            throw new AggregateError(
                [smtpError].filter((error) => error !== undefined),
                'SMTP delivery failed and BREVO_API_KEY is not configured',
            );
        }

        try {
            await this.brevoEmailAdapter.send(message);
            this.logger.log('Email delivered through Brevo HTTPS fallback');
        } catch (brevoError) {
            if (smtpError === undefined) {
                throw brevoError;
            }
            throw new AggregateError(
                [smtpError, brevoError],
                'SMTP and Brevo email delivery both failed',
            );
        }
    }

    async sendVerificationCode(to: string, code: string) {
        const text = `Your Solaris verification code is ${code}.

This code expires in 10 minutes.

If you did not request this code, you can ignore this email.`;

        return this.sendEmail(
            to,
            'Verify your Solaris email',
            text,
            renderOtpEmail({ kind: 'verification', code }),
        );
    }

    async sendLoginCode(to: string, code: string) {
        const text = `Your Solaris login code is ${code}.

This code expires in 10 minutes.
If you did not attempt to log in, secure your account.`;

        return this.sendEmail(
            to,
            'Your Solaris login verification code',
            text,
            renderOtpEmail({ kind: 'login', code }),
        );
    }

    private getErrorMessage(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}
