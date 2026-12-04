import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import {
  PaymentAttemptStatus,
  PaymentProvider,
  PaymentStatus,
  PaymentType,
} from '../generated/prisma/enums.js';
import { Prisma } from '../generated/prisma/client.js';
import { DatabaseService } from '../database/database.service.js';
import { LedgerPostingService } from '../ledger/ledger-posting.service.js';
import {
  ProviderCallbackDto,
  ProviderCallbackStatus,
} from './dto/provider-callback.dto.js';

import { mapNowPaymentsStatus } from '../payment-providers/adapters/nowpayments/nowpayments-status.util.js';
import type { NowPaymentsIpnPayload } from '../payment-providers/adapters/nowpayments/nowpayments-webhook-payload.guard.js';
import { CryptoLedgerPostingService } from '../ledger/crypto-ledger-posting.service.js';
import {
  createOneKhusaWebhookEventHash,
  isOneKhusaPushPaymentWebhookPayload,
  isOneKhusaWebhookEvent,
  type OneKhusaPushPaymentWebhookPayload,
  type OneKhusaWebhookEvent,
  verifyOneKhusaWebhookSignature,
} from '../payment-providers/adapters/onekhusa/onekhusa-webhook.util.js';

interface CallbackInput {
  body: ProviderCallbackDto;
  rawBody: Buffer;
  timestamp?: string;
  signature?: string;
}

interface OneKhusaCallbackInput {
  event?: string;
  signature?: string;
  merchantAccountNumber?: string;
  rawBody: Buffer;
  payload: unknown;
}

const oneKhusaStatusByEvent: Record<OneKhusaWebhookEvent, string> = {
  'pushpayment.success': 'S',
  'pushpayment.failed': 'F',
  'pushpayment.reversed': 'R',
};

const oneKhusaSecretKeyByEvent: Record<OneKhusaWebhookEvent, string> = {
  'pushpayment.success': 'onekhusa.webhookSuccessSecret',
  'pushpayment.failed': 'onekhusa.webhookFailedSecret',
  'pushpayment.reversed': 'onekhusa.webhookReversedSecret',
};

const oneKhusaProviders = [
  PaymentProvider.AIRTEL_MONEY,
  PaymentProvider.TN_MPAMBA,
] as const;

const activeOneKhusaPaymentStatuses: PaymentStatus[] = [
  PaymentStatus.CREATED,
  PaymentStatus.PROCESSING,
  PaymentStatus.PENDING_RECONCILIATION,
];

const activeOneKhusaAttemptStatuses: PaymentAttemptStatus[] = [
  PaymentAttemptStatus.STARTED,
  PaymentAttemptStatus.PROCESSING,
  PaymentAttemptStatus.UNKNOWN,
];

function toTambala(amount: number | string): number | undefined {
  const amountString = String(amount);
  const match = /^(0|[1-9]\d{0,14})(?:\.(\d{1,2}))?$/.exec(amountString);
  if (!match) return undefined;
  const wholeUnits = match[1];
  if (!wholeUnits) return undefined;

  const tambala =
    BigInt(wholeUnits) * 100n +
    BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  if (tambala <= 0n || tambala > BigInt(Number.MAX_SAFE_INTEGER)) {
    return undefined;
  }
  return Number(tambala);
}

function oneKhusaSecretKey(event: OneKhusaWebhookEvent): string {
  return oneKhusaSecretKeyByEvent[event];
}

@Injectable()
export class ProviderCallbacksService {
  private readonly maxTimestampAgeMs = 5 * 60 * 1000;

  constructor(
    private readonly database: DatabaseService,
    private readonly ledgerPostingService: LedgerPostingService,
    private readonly cryptoLedgerPostingService: CryptoLedgerPostingService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Handles the signed provider webhook for a payment update.
   *
   * This is the canonical place where callback payloads are validated against
   * stored records. We reject replayed callbacks, stale signatures, and any
   * payload that contradicts the payment history.
   */
  async handleCallback(input: CallbackInput) {
    this.verifySignature(input);

    const { body } = input;

    if (body.event !== 'payment.updated') {
      throw new BadRequestException('Unsupported callback event');
    }
    if (!Object.values(ProviderCallbackStatus).includes(body.status)) {
      throw new BadRequestException('Unsupported callback payment status');
    }

    // The simulator sends amount in MWK; the database stores tambala.
    // Reject amounts that cannot be represented exactly to two decimals.
    const amountInTambala = body.amount * 100;
    if (
      !Number.isFinite(amountInTambala) ||
      !Number.isSafeInteger(Math.round(amountInTambala)) ||
      Math.abs(amountInTambala - Math.round(amountInTambala)) > 1e-7
    ) {
      throw new BadRequestException('Invalid callback amount');
    }

    const expectedStatus =
      body.status === ProviderCallbackStatus.SUCCESSFUL
        ? PaymentStatus.SUCCEEDED
        : PaymentStatus.FAILED;

    return this.database.$transaction(async (tx) => {
      // attemptReference is the PaymentAttempt UUID sent to the simulator.
      const attempt = await tx.paymentAttempt.findUnique({
        where: { id: body.attemptReference },
        include: {
          transaction: { include: { mwkDetail: true } },
        },
      });

      if (!attempt) {
        throw new BadRequestException('Unknown payment attempt');
      }

      const transaction = attempt.transaction;

      // Bind every callback identifier to the persisted payment records.
      if (
        transaction.publicReference !== body.transactionReference ||
        transaction.provider !== body.provider ||
        attempt.provider !== body.provider
      ) {
        throw new ConflictException(
          'Callback does not match the stored payment',
        );
      }

      if (
        transaction.paymentType !== PaymentType.MWK ||
        !transaction.mwkDetail ||
        transaction.mwkDetail.amountTambala !== Math.round(amountInTambala) ||
        transaction.mwkDetail.currency !== body.currency ||
        body.currency !== 'MWK'
      ) {
        throw new ConflictException(
          'Callback amount or currency does not match the payment',
        );
      }

      if (
        (transaction.providerReference !== null &&
          transaction.providerReference !== body.providerReference) ||
        (attempt.providerReference !== null &&
          attempt.providerReference !== body.providerReference)
      ) {
        throw new ConflictException('Provider reference mismatch');
      }

      // A repeated callback with the same final outcome is harmless.
      if (
        transaction.status === expectedStatus &&
        attempt.status ===
          (expectedStatus === PaymentStatus.SUCCEEDED
            ? PaymentAttemptStatus.SUCCEEDED
            : PaymentAttemptStatus.FAILED)
      ) {
        return { received: true, duplicate: true };
      }

      // Never let a contradictory callback reverse a terminal payment.
      if (
        transaction.status === PaymentStatus.SUCCEEDED ||
        transaction.status === PaymentStatus.FAILED
      ) {
        throw new ConflictException(
          'Payment already has a different final status',
        );
      }

      // Only initiated or reconciliation-pending payments can be completed.
      if (
        transaction.status !== PaymentStatus.PROCESSING &&
        transaction.status !== PaymentStatus.PENDING_RECONCILIATION
      ) {
        throw new ConflictException(
          'Payment is not awaiting a provider result',
        );
      }

      if (
        attempt.status === PaymentAttemptStatus.SUCCEEDED ||
        attempt.status === PaymentAttemptStatus.FAILED
      ) {
        throw new ConflictException(
          'Payment attempt already has a different final status',
        );
      }

      const now = new Date();
      const finalAttemptStatus =
        expectedStatus === PaymentStatus.SUCCEEDED
          ? PaymentAttemptStatus.SUCCEEDED
          : PaymentAttemptStatus.FAILED;

      // Claim the attempt only if it has not already reached a final state.
      // This prevents concurrent callbacks from finalizing it twice.
      const updatedAttempt = await tx.paymentAttempt.updateMany({
        where: {
          id: attempt.id,
          status: {
            in: [
              PaymentAttemptStatus.STARTED,
              PaymentAttemptStatus.PROCESSING,
              PaymentAttemptStatus.UNKNOWN,
            ],
          },
        },
        data: {
          status: finalAttemptStatus,
          providerReference: body.providerReference,
          failureCode:
            expectedStatus === PaymentStatus.FAILED ? body.failureCode : null,
          failureMessage:
            expectedStatus === PaymentStatus.FAILED
              ? body.failureMessage
              : null,
          completedAt: now,
        },
      });

      // Another callback may have finalized the attempt after our read.
      if (updatedAttempt.count !== 1) {
        const currentAttempt = await tx.paymentAttempt.findUnique({
          where: { id: attempt.id },
          include: { transaction: true },
        });

        if (
          currentAttempt?.status === finalAttemptStatus &&
          currentAttempt.transaction.status === expectedStatus &&
          currentAttempt.providerReference === body.providerReference &&
          currentAttempt.transaction.providerReference ===
            body.providerReference
        ) {
          return { received: true, duplicate: true };
        }

        throw new ConflictException('Payment attempt has already changed.');
      }

      // Only finalize the transaction if it is still awaiting a result.
      const updatedTransaction = await tx.paymentTransaction.updateMany({
        where: {
          id: transaction.id,
          status: {
            in: [
              PaymentStatus.PROCESSING,
              PaymentStatus.PENDING_RECONCILIATION,
            ],
          },
          OR: [
            { providerReference: null },
            { providerReference: body.providerReference },
          ],
        },
        data: {
          status: expectedStatus,
          providerReference: body.providerReference,
          failureCode:
            expectedStatus === PaymentStatus.FAILED ? body.failureCode : null,
          failureMessage:
            expectedStatus === PaymentStatus.FAILED
              ? body.failureMessage
              : null,
          processedAt: now,
        },
      });

      if (updatedTransaction.count !== 1) {
        // Throwing rolls back the attempt update as well.
        throw new ConflictException(
          'Payment changed while processing the callback.',
        );
      }

      if (expectedStatus === PaymentStatus.SUCCEEDED) {
        const detail = transaction.mwkDetail;
        if (!transaction.provider || !detail) {
          throw new InternalServerErrorException(
            'Successful payment is missing its immutable ledger snapshot',
          );
        }

        await this.ledgerPostingService.postSuccessfulPayment(tx, {
          paymentId: transaction.id,
          publicReference: transaction.publicReference,
          merchantId: transaction.merchantId,
          provider: transaction.provider,
          amountTambala: BigInt(detail.amountTambala),
          feeTambala: detail.feeTambala,
          merchantNetTambala: detail.merchantNetTambala,
          currency: detail.currency,
          source: 'CALLBACK',
        });
      }

      return { received: true, duplicate: false };
    });
  }

  async handleOneKhusaCallback(input: OneKhusaCallbackInput) {
    const event = input.event;
    if (!input.rawBody?.length || !isOneKhusaWebhookEvent(event)) {
      throw new BadRequestException('Invalid OneKhusa webhook event');
    }

    const secret = this.configService.get<string>(
      oneKhusaSecretKey(event),
    );
    if (!secret) {
      throw new InternalServerErrorException(
        'OneKhusa webhook secret is not configured for this event',
      );
    }
    if (
      !verifyOneKhusaWebhookSignature(
        input.rawBody,
        input.signature,
        secret,
      )
    ) {
      throw new UnauthorizedException('Invalid OneKhusa webhook signature');
    }

    const merchantAccountNumber = input.merchantAccountNumber;
    const configuredAccount = this.configService.get<number>(
      'onekhusa.merchantAccountNumber',
    );
    if (
      !configuredAccount
    ) {
      throw new InternalServerErrorException(
        'OneKhusa merchant account is not configured',
      );
    }
    if (
      !merchantAccountNumber ||
      !/^\d{8}$/.test(merchantAccountNumber) ||
      merchantAccountNumber !== String(configuredAccount)
    ) {
      throw new UnauthorizedException(
        'OneKhusa merchant account does not match configuration',
      );
    }

    if (!isOneKhusaPushPaymentWebhookPayload(input.payload)) {
      throw new BadRequestException('Invalid OneKhusa webhook payload');
    }
    const payload = input.payload;
    if (payload.transactionStatusCode !== oneKhusaStatusByEvent[event]) {
      throw new BadRequestException(
        'OneKhusa webhook event and transaction status do not match',
      );
    }

    const amountTambala = toTambala(payload.transactionAmount);
    if (amountTambala === undefined) {
      throw new BadRequestException('Invalid OneKhusa transaction amount');
    }

    if (
      event !== 'pushpayment.failed' &&
      !payload.sourceReferenceNumber
    ) {
      throw new BadRequestException(
        'OneKhusa webhook is missing its source reference',
      );
    }

    const eventHash = createOneKhusaWebhookEventHash(
      event,
      input.rawBody,
    );
    const eventData = this.oneKhusaAuditData(
      eventHash,
      event,
      merchantAccountNumber,
      payload,
    );

    try {
      return await this.database.$transaction(async (tx) => {
        const existingEvent = await tx.oneKhusaWebhookEvent.findUnique({
          where: { eventHash },
        });
        if (existingEvent) {
          if (existingEvent.processingStatus === 'REJECTED') {
            throw new ConflictException(
              'This OneKhusa webhook was previously rejected',
            );
          }
          return {
            received: true,
            duplicate: true,
            pendingReconciliation:
              existingEvent.processingStatus === 'PENDING_RECONCILIATION',
          };
        }

        const eventRecord = await tx.oneKhusaWebhookEvent.create({
          data: eventData,
        });
        const result = await this.applyOneKhusaEvent(
          tx,
          event,
          payload,
          amountTambala,
        );
        await tx.oneKhusaWebhookEvent.update({
          where: { id: eventRecord.id },
          data: {
            processingStatus: result.pendingReconciliation
              ? 'PENDING_RECONCILIATION'
              : 'PROCESSED',
            paymentTransactionId: result.paymentTransactionId,
            processingMessage: result.message,
          },
        });
        return {
          received: true,
          duplicate: result.duplicate,
          pendingReconciliation: result.pendingReconciliation,
        };
      });
    } catch (error) {
      let callbackError = error;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existingEvent = await this.database.oneKhusaWebhookEvent.findUnique({
          where: { eventHash },
        });
        if (existingEvent?.processingStatus === 'REJECTED') {
          throw new ConflictException(
            'This OneKhusa webhook was previously rejected',
          );
        }
        if (existingEvent) {
          return {
            received: true,
            duplicate: true,
            pendingReconciliation:
              existingEvent.processingStatus === 'PENDING_RECONCILIATION',
          };
        }
        callbackError = new ConflictException(
          'OneKhusa callback conflicts with an existing provider reference',
        );
      }

      if (
        callbackError instanceof HttpException &&
        callbackError.getStatus() < 500
      ) {
        try {
          await this.database.oneKhusaWebhookEvent.create({
            data: {
              ...eventData,
              processingStatus: 'REJECTED',
              processingMessage: callbackError.message.slice(0, 500),
            },
          });
        } catch (auditError) {
          if (
            !(
              auditError instanceof Prisma.PrismaClientKnownRequestError &&
              auditError.code === 'P2002'
            )
          ) {
            throw auditError;
          }
        }
      }
      throw callbackError;
    }
  }

  private oneKhusaAuditData(
    eventHash: string,
    event: OneKhusaWebhookEvent,
    merchantAccountNumber: string,
    payload: OneKhusaPushPaymentWebhookPayload,
  ) {
    return {
      eventHash,
      event,
      merchantAccountNumber,
      connectorId: payload.connectorId,
      sourceReferenceNumber: payload.sourceReferenceNumber,
      merchantReferenceNumber: payload.merchantReferenceNumber,
      transactionReferenceNumber: payload.transactionReferenceNumber,
      transactionAmount: String(payload.transactionAmount),
      transactionStatusCode: payload.transactionStatusCode,
      responseCode: payload.responseCode,
    };
  }

  private async applyOneKhusaEvent(
    tx: Prisma.TransactionClient,
    event: OneKhusaWebhookEvent,
    payload: OneKhusaPushPaymentWebhookPayload,
    amountTambala: number,
  ): Promise<{
    duplicate: boolean;
    pendingReconciliation: boolean;
    paymentTransactionId?: string;
    message?: string;
  }> {
    if (!payload.sourceReferenceNumber) {
      return {
        duplicate: false,
        pendingReconciliation: true,
        message:
          'Failed event omitted sourceReferenceNumber; payment was not correlated.',
      };
    }

    const attempts = await tx.paymentAttempt.findMany({
      where: {
        provider: { in: [...oneKhusaProviders] },
        providerRequestReference: payload.sourceReferenceNumber,
      },
      include: { transaction: { include: { mwkDetail: true } } },
      take: 2,
    });
    if (attempts.length !== 1) {
      return {
        duplicate: false,
        pendingReconciliation: true,
        message:
          attempts.length === 0
            ? 'No payment attempt matches this source reference.'
            : 'Source reference matches multiple payment attempts.',
      };
    }

    const attempt = attempts[0];
    if (!attempt) {
      return {
        duplicate: false,
        pendingReconciliation: true,
        message: 'No payment attempt matches this source reference.',
      };
    }
    const transaction = attempt.transaction;
    const expectedConnector =
      attempt.provider === PaymentProvider.AIRTEL_MONEY
        ? this.configService.get<number>('onekhusa.airtelConnectorId')
        : this.configService.get<number>('onekhusa.tnmConnectorId');

    if (!expectedConnector) {
      throw new InternalServerErrorException(
        `OneKhusa connector is not configured for ${attempt.provider}`,
      );
    }
    if (
      payload.connectorId !== expectedConnector ||
      transaction.provider !== attempt.provider ||
      transaction.paymentType !== PaymentType.MWK ||
      !transaction.mwkDetail ||
      transaction.mwkDetail.currency !== 'MWK' ||
      transaction.mwkDetail.amountTambala !== amountTambala
    ) {
      throw new ConflictException(
        'OneKhusa callback does not match the stored payment',
      );
    }

    const providerTransactionReference =
      payload.transactionReferenceNumber ?? undefined;
    if (
      (transaction.providerReference !== null &&
        transaction.providerReference !== payload.sourceReferenceNumber &&
        transaction.providerReference !== providerTransactionReference) ||
      (attempt.providerReference !== null &&
        attempt.providerReference !== payload.sourceReferenceNumber &&
        attempt.providerReference !== providerTransactionReference)
    ) {
      throw new ConflictException(
        'OneKhusa callback reference conflicts with the stored payment',
      );
    }

    if (event === 'pushpayment.reversed') {
      return this.applyOneKhusaReversal(
        tx,
        attempt,
        transaction,
        payload,
        providerTransactionReference,
      );
    }

    if (event === 'pushpayment.success') {
      if (
        transaction.status === PaymentStatus.SUCCEEDED &&
        attempt.status === PaymentAttemptStatus.SUCCEEDED
      ) {
        if (
          !providerTransactionReference ||
          transaction.providerReference !== providerTransactionReference ||
          attempt.providerReference !== providerTransactionReference
        ) {
          throw new ConflictException(
            'Duplicate OneKhusa success has a different provider reference',
          );
        }
        return {
          duplicate: true,
          pendingReconciliation: false,
          paymentTransactionId: transaction.id,
        };
      }

      if (
        !providerTransactionReference ||
        !activeOneKhusaPaymentStatuses.includes(transaction.status) ||
        !activeOneKhusaAttemptStatuses.includes(attempt.status)
      ) {
        throw new ConflictException(
          'OneKhusa success conflicts with the current payment state',
        );
      }

      const now = new Date();
      const attemptUpdated = await tx.paymentAttempt.updateMany({
        where: {
          id: attempt.id,
          status: {
            in: activeOneKhusaAttemptStatuses,
          },
        },
        data: {
          status: PaymentAttemptStatus.SUCCEEDED,
          providerReference: providerTransactionReference,
          completedAt: now,
        },
      });
      const transactionUpdated = await tx.paymentTransaction.updateMany({
        where: {
          id: transaction.id,
          status: {
            in: activeOneKhusaPaymentStatuses,
          },
        },
        data: {
          status: PaymentStatus.SUCCEEDED,
          providerReference: providerTransactionReference,
          processedAt: now,
        },
      });
      if (attemptUpdated.count !== 1 || transactionUpdated.count !== 1) {
        throw new ConflictException(
          'Payment changed while processing the OneKhusa success event',
        );
      }

      await this.ledgerPostingService.postSuccessfulPayment(tx, {
        paymentId: transaction.id,
        publicReference: transaction.publicReference,
        merchantId: transaction.merchantId,
        provider: attempt.provider,
        amountTambala: BigInt(transaction.mwkDetail.amountTambala),
        feeTambala: transaction.mwkDetail.feeTambala,
        merchantNetTambala: transaction.mwkDetail.merchantNetTambala,
        currency: transaction.mwkDetail.currency,
        source: 'CALLBACK',
      });
      return {
        duplicate: false,
        pendingReconciliation: false,
        paymentTransactionId: transaction.id,
      };
    }

    if (
      transaction.status === PaymentStatus.FAILED &&
      attempt.status === PaymentAttemptStatus.FAILED
    ) {
      return {
        duplicate: true,
        pendingReconciliation: false,
        paymentTransactionId: transaction.id,
      };
    }
    if (
      !activeOneKhusaPaymentStatuses.includes(transaction.status) ||
      !activeOneKhusaAttemptStatuses.includes(attempt.status)
    ) {
      throw new ConflictException(
        'OneKhusa failure conflicts with the current payment state',
      );
    }

    const failureMessage = 'OneKhusa reported that the payment failed.';
    const now = new Date();
    const failedAttempt = await tx.paymentAttempt.updateMany({
      where: {
        id: attempt.id,
        status: {
          in: activeOneKhusaAttemptStatuses,
        },
      },
      data: {
        status: PaymentAttemptStatus.FAILED,
        failureCode: payload.responseCode,
        failureMessage,
        completedAt: now,
      },
    });
    const failedTransaction = await tx.paymentTransaction.updateMany({
      where: {
        id: transaction.id,
        status: {
          in: activeOneKhusaPaymentStatuses,
        },
      },
      data: {
        status: PaymentStatus.FAILED,
        failureCode: payload.responseCode,
        failureMessage,
        processedAt: now,
      },
    });
    if (failedAttempt.count !== 1 || failedTransaction.count !== 1) {
      throw new ConflictException(
        'Payment changed while processing the OneKhusa failure event',
      );
    }
    return {
      duplicate: false,
      pendingReconciliation: false,
      paymentTransactionId: transaction.id,
    };
  }

  private async applyOneKhusaReversal(
    tx: Prisma.TransactionClient,
    attempt: {
      id: string;
      status: PaymentAttemptStatus;
      providerReference: string | null;
    },
    transaction: {
      id: string;
      publicReference: string;
      status: PaymentStatus;
      providerReference: string | null;
    },
    payload: OneKhusaPushPaymentWebhookPayload,
    providerTransactionReference: string | undefined,
  ) {
    if (
      transaction.status === PaymentStatus.REVERSED &&
      attempt.status === PaymentAttemptStatus.REVERSED
    ) {
      if (
        !providerTransactionReference ||
        transaction.providerReference !== providerTransactionReference ||
        attempt.providerReference !== providerTransactionReference
      ) {
        throw new ConflictException(
          'Duplicate OneKhusa reversal has a different provider reference',
        );
      }
      return {
        duplicate: true,
        pendingReconciliation: false,
        paymentTransactionId: transaction.id,
      };
    }

    if (
      transaction.status !== PaymentStatus.SUCCEEDED ||
      attempt.status !== PaymentAttemptStatus.SUCCEEDED ||
      !providerTransactionReference ||
      transaction.providerReference !== providerTransactionReference ||
      attempt.providerReference !== providerTransactionReference
    ) {
      return {
        duplicate: false,
        pendingReconciliation: true,
        paymentTransactionId: transaction.id,
        message:
          'Reversal did not match a confirmed successful payment and requires reconciliation.',
      };
    }

    await this.ledgerPostingService.reverseSuccessfulPayment(tx, {
      paymentId: transaction.id,
      publicReference: transaction.publicReference,
    });
    const now = new Date();
    const reversedAttempt = await tx.paymentAttempt.updateMany({
      where: {
        id: attempt.id,
        status: PaymentAttemptStatus.SUCCEEDED,
        providerReference: providerTransactionReference,
      },
      data: {
        status: PaymentAttemptStatus.REVERSED,
        completedAt: now,
      },
    });
    const reversedTransaction = await tx.paymentTransaction.updateMany({
      where: {
        id: transaction.id,
        status: PaymentStatus.SUCCEEDED,
        providerReference: providerTransactionReference,
      },
      data: {
        status: PaymentStatus.REVERSED,
        processedAt: now,
        failureCode: payload.responseCode,
        failureMessage: 'Payment reversed by OneKhusa.',
      },
    });
    if (reversedAttempt.count !== 1 || reversedTransaction.count !== 1) {
      throw new ConflictException(
        'Payment changed while processing the OneKhusa reversal event',
      );
    }
    return {
      duplicate: false,
      pendingReconciliation: false,
      paymentTransactionId: transaction.id,
    };
  }

  /**
   * Verifies that the callback was signed with the provider secret and that the
   * timestamp is still fresh enough to trust.
   *
   * The signature is calculated from the raw request body; we intentionally do
   * not validate against a parsed JSON object because the HMAC is based on the
   * exact bytes sent by the provider.
   */
  private verifySignature(input: CallbackInput): void {
    const { timestamp, signature, rawBody } = input;

    if (
      !timestamp ||
      !/^\d{13}$/.test(timestamp) ||
      !signature ||
      !/^[a-f0-9]{64}$/i.test(signature)
    ) {
      throw new UnauthorizedException('Missing or invalid callback signature');
    }

    const timestampMs = Number(timestamp);
    const ageMs = Math.abs(Date.now() - timestampMs);

    if (!Number.isSafeInteger(timestampMs) || ageMs > this.maxTimestampAgeMs) {
      throw new UnauthorizedException('Callback timestamp is expired');
    }

    const secret = process.env.SIGNING_SECRET;

    // Do not allow a weak or missing signing secret in production.
    if (
      process.env.NODE_ENV === 'production' &&
      (!secret || secret.length < 32)
    ) {
      throw new InternalServerErrorException(
        'Provider callback signing secret is not configured securely',
      );
    }

    // Match the simulator's development fallback only outside production.
    const signingSecret =
      secret ||
      (process.env.NODE_ENV === 'production'
        ? undefined
        : 'local-development-secret');

    if (!signingSecret) {
      throw new InternalServerErrorException(
        'Provider callback signing secret is missing',
      );
    }

    const expected = createHmac('sha256', signingSecret)
      .update(`${timestamp}.${rawBody.toString('utf8')}`)
      .digest();

    const received = Buffer.from(signature, 'hex');

    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      throw new UnauthorizedException('Invalid callback signature');
    }
  }

  /**
   * Handles a signature-verified NOWPayments IPN callback.
   *
   * Deliberately NOT sharing handleCallback()'s binary SUCCESSFUL/FAILED
   * model: NOWPayments can report an intermediate outcome (partially_paid,
   * refunded) that neither succeeds nor fails the payment outright — those
   * land in PENDING_RECONCILIATION, same as applyInitiationResult's UNKNOWN
   * outcome does today, just reached by a different path.
   *
   * The binding enforced here is the stored nowpaymentsPaymentId and the
   * transaction's crypto type/provider. The amount credited is NOWPayments'
   * actually_paid value, persisted in the transaction's asset/network.
   */
  async handleNowPaymentsCallback(payload: NowPaymentsIpnPayload) {
    const detail = await this.database.cryptoPaymentDetail.findUnique({
      where: { nowpaymentsPaymentId: payload.payment_id },
      select: { id: true },
    });

    if (!detail) {
      throw new BadRequestException('Unknown NOWPayments payment_id');
    }

    await this.database.cryptoPaymentIpnEvent.create({
      data: {
        cryptoPaymentDetailId: detail.id,
        reportedStatus: payload.payment_status,
        actuallyPaidAmount: payload.actually_paid ?? null,
        rawPayload: payload as unknown as object,
      },
    });

    return this.applyNowPaymentsStatus(payload);
  }

  async handleReconciledNowPaymentsStatus(payload: NowPaymentsIpnPayload) {
    return this.applyNowPaymentsStatus(payload);
  }

  private async applyNowPaymentsStatus(payload: NowPaymentsIpnPayload) {
    const detail = await this.database.cryptoPaymentDetail.findUnique({
      where: { nowpaymentsPaymentId: payload.payment_id },
      include: { attempt: true, transaction: true },
    });

    if (!detail) {
      throw new BadRequestException('Unknown NOWPayments payment_id');
    }

    const mapped = mapNowPaymentsStatus(payload.payment_status);

    return this.database.$transaction(async (tx) => {
      const currentDetail = await tx.cryptoPaymentDetail.findUnique({
        where: { id: detail.id },
        include: { attempt: true, transaction: true },
      });

      if (!currentDetail) {
        throw new BadRequestException('Unknown NOWPayments payment_id');
      }

      const attempt = currentDetail.attempt;
      if (!attempt) {
        throw new ConflictException(
          'NOWPayments payment detail is not linked to a payment attempt.',
        );
      }
      const transaction = currentDetail.transaction;

      if (transaction.provider !== PaymentProvider.NOWPAYMENTS) {
        throw new ConflictException(
          'Callback does not match the stored payment provider',
        );
      }
      if (transaction.paymentType !== PaymentType.CRYPTO) {
        throw new ConflictException(
          'NOWPayments callback does not match a crypto transaction.',
        );
      }

      const updateDetail = () =>
        tx.cryptoPaymentDetail.update({
          where: { id: currentDetail.id },
          data: {
            lastReportedStatus: payload.payment_status,
            actuallyPaidAmount:
              payload.actually_paid ?? currentDetail.actuallyPaidAmount,
          },
        });

      if (
        transaction.status === mapped.transactionStatus &&
        attempt.status === mapped.attemptStatus
      ) {
        if (
          transaction.status === PaymentStatus.SUCCEEDED &&
          payload.actually_paid !== undefined &&
          (!currentDetail.actuallyPaidAmount ||
            !currentDetail.actuallyPaidAmount.equals(payload.actually_paid))
        ) {
          throw new ConflictException(
            'Duplicate finished payment reported a different paid amount',
          );
        }
        await updateDetail();
        return { received: true, duplicate: true };
      }

      if (
        transaction.status === PaymentStatus.SUCCEEDED ||
        transaction.status === PaymentStatus.FAILED
      ) {
        throw new ConflictException(
          'Payment already has a different final status',
        );
      }

      const now = new Date();
      const updatedAttempt = await tx.paymentAttempt.updateMany({
        where: {
          id: attempt.id,
          status: {
            in: [
              PaymentAttemptStatus.STARTED,
              PaymentAttemptStatus.PROCESSING,
              PaymentAttemptStatus.UNKNOWN,
            ],
          },
        },
        data: {
          status: mapped.attemptStatus,
          providerReference: payload.payment_id,
          completedAt: mapped.isTerminal ? now : null,
        },
      });

      if (updatedAttempt.count !== 1) {
        const currentAttempt = await tx.paymentAttempt.findUnique({
          where: { id: attempt.id },
          include: { transaction: true },
        });
        if (
          currentAttempt?.status === mapped.attemptStatus &&
          currentAttempt.transaction.status === mapped.transactionStatus &&
          currentAttempt.providerReference === payload.payment_id
        ) {
          await updateDetail();
          return { received: true, duplicate: true };
        }
        throw new ConflictException('Payment attempt has already changed.');
      }

      const updatedTransaction = await tx.paymentTransaction.updateMany({
        where: {
          id: transaction.id,
          status: {
            in: [
              PaymentStatus.PROCESSING,
              PaymentStatus.PENDING_RECONCILIATION,
            ],
          },
        },
        data: {
          status: mapped.transactionStatus,
          processedAt: mapped.isTerminal ? now : null,
        },
      });

      if (updatedTransaction.count !== 1) {
        throw new ConflictException(
          'Payment changed while processing the callback.',
        );
      }

      await updateDetail();

      if (mapped.transactionStatus === PaymentStatus.SUCCEEDED) {
        const actuallyPaidAmount =
          payload.actually_paid ?? currentDetail.actuallyPaidAmount;
        if (actuallyPaidAmount === null || actuallyPaidAmount === undefined) {
          throw new InternalServerErrorException(
            'Crypto payment reported finished but has no actually_paid amount on record.',
          );
        }

        const posting =
          await this.cryptoLedgerPostingService.postSuccessfulCryptoPayment(
            tx,
            {
              paymentId: transaction.id,
              publicReference: transaction.publicReference,
              merchantId: transaction.merchantId,
              provider: PaymentProvider.NOWPAYMENTS,
              asset: currentDetail.asset,
              network: currentDetail.network,
              actuallyPaidAmount,
              feeBps: this.configService.getOrThrow<number>(
                'nowpayments.cryptoFeeBps',
              ),
            },
          );
        await tx.cryptoPaymentDetail.update({
          where: { id: currentDetail.id },
          data: {
            actuallyPaidAmount,
            feeAmount: posting.feeAmount,
            merchantNetAmount: posting.merchantNetAmount,
          },
        });
      }

      return { received: true, duplicate: false };
    });
  }
}
