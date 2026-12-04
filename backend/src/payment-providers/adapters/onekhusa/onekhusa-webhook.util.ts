import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const ONEKHUSA_WEBHOOK_EVENTS = [
  'pushpayment.success',
  'pushpayment.failed',
  'pushpayment.reversed',
] as const;

export type OneKhusaWebhookEvent = (typeof ONEKHUSA_WEBHOOK_EVENTS)[number];

export interface OneKhusaPushPaymentWebhookPayload {
  connectorId: number;
  sourceAccountNumber?: string;
  sourceInstitution?: string;
  sourceReferenceNumber?: string;
  merchantReferenceNumber?: string;
  transactionReferenceNumber?: string;
  transactionDescription?: string;
  transactionAmount: number | string;
  transactionDate?: string;
  transactionStatusCode: string;
  responseCode: string;
  errorMessages?: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOptionalString(value: unknown, maxLength: number): boolean {
  return (
    value === undefined ||
    (typeof value === 'string' && value.length > 0 && value.length <= maxLength)
  );
}

function isOptionalSourceReference(value: unknown): boolean {
  return (
    value === undefined ||
    (typeof value === 'string' && value.length >= 5 && value.length <= 25)
  );
}

function isPositiveMwkAmount(value: unknown): value is number | string {
  if (typeof value !== 'number' && typeof value !== 'string') return false;
  const amount = String(value);
  return /^(?:0|[1-9]\d{0,14})(?:\.\d{1,2})?$/.test(amount) &&
    Number(amount) > 0;
}

export function isOneKhusaWebhookEvent(
  value: string | undefined,
): value is OneKhusaWebhookEvent {
  return (
    value !== undefined &&
    ONEKHUSA_WEBHOOK_EVENTS.includes(value as OneKhusaWebhookEvent)
  );
}

export function isOneKhusaPushPaymentWebhookPayload(
  value: unknown,
): value is OneKhusaPushPaymentWebhookPayload {
  if (!isRecord(value)) return false;

  return (
    Number.isSafeInteger(value.connectorId) &&
    Number(value.connectorId) > 0 &&
    isOptionalString(value.sourceAccountNumber, 64) &&
    isOptionalString(value.sourceInstitution, 100) &&
    isOptionalSourceReference(value.sourceReferenceNumber) &&
    isOptionalString(value.merchantReferenceNumber, 100) &&
    isOptionalString(value.transactionReferenceNumber, 100) &&
    isOptionalString(value.transactionDescription, 255) &&
    isPositiveMwkAmount(value.transactionAmount) &&
    isOptionalString(value.transactionDate, 64) &&
    typeof value.transactionStatusCode === 'string' &&
    value.transactionStatusCode.length > 0 &&
    value.transactionStatusCode.length <= 16 &&
    typeof value.responseCode === 'string' &&
    value.responseCode.length > 0 &&
    value.responseCode.length <= 64 &&
    (value.errorMessages === undefined ||
      (Array.isArray(value.errorMessages) &&
        value.errorMessages.every(
          (message) => typeof message === 'string' && message.length <= 500,
        )))
  );
}

export function verifyOneKhusaWebhookSignature(
  rawBody: Buffer,
  signature: string | undefined,
  secret: string | undefined,
): boolean {
  if (
    !signature ||
    !secret ||
    !/^[a-f0-9]{128}$/i.test(signature)
  ) {
    return false;
  }

  const expected = createHmac('sha512', secret).update(rawBody).digest();
  const received = Buffer.from(signature, 'hex');
  return (
    received.length === expected.length &&
    timingSafeEqual(received, expected)
  );
}

export function createOneKhusaWebhookEventHash(
  event: OneKhusaWebhookEvent,
  rawBody: Buffer,
): string {
  return createHash('sha256')
    .update(event)
    .update('\0')
    .update(rawBody)
    .digest('hex');
}
