import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  createOneKhusaWebhookEventHash,
  isOneKhusaPushPaymentWebhookPayload,
  isOneKhusaWebhookEvent,
  verifyOneKhusaWebhookSignature,
} from './onekhusa-webhook.util.js';

const payload = {
  connectorId: 550044,
  sourceReferenceNumber: 'DII338KORK1',
  transactionReferenceNumber: '260921VK4NEG9V',
  transactionAmount: 15000,
  transactionStatusCode: 'S',
  responseCode: 'S100',
};

describe('OneKhusa webhook utilities', () => {
  it('recognizes the three documented payment event types', () => {
    expect(isOneKhusaWebhookEvent('pushpayment.success')).toBe(true);
    expect(isOneKhusaWebhookEvent('pushpayment.failed')).toBe(true);
    expect(isOneKhusaWebhookEvent('pushpayment.reversed')).toBe(true);
    expect(isOneKhusaWebhookEvent('pushpayment.pending')).toBe(false);
  });

  it('validates callback payload fields while allowing a failed event without source reference', () => {
    expect(isOneKhusaPushPaymentWebhookPayload(payload)).toBe(true);
    expect(
      isOneKhusaPushPaymentWebhookPayload({
        ...payload,
        sourceReferenceNumber: undefined,
        transactionReferenceNumber: undefined,
        transactionStatusCode: 'F',
        responseCode: 'E307',
        errorMessages: ['Transaction Not Found'],
      }),
    ).toBe(true);
    expect(
      isOneKhusaPushPaymentWebhookPayload({
        ...payload,
        connectorId: -1,
      }),
    ).toBe(false);
  });

  it('verifies HMAC-SHA512 against exact raw bytes', () => {
    const rawBody = Buffer.from('{"transactionAmount":15000}');
    const signature = createHmac('sha512', 'event-secret')
      .update(rawBody)
      .digest('hex');

    expect(
      verifyOneKhusaWebhookSignature(rawBody, signature, 'event-secret'),
    ).toBe(true);
    expect(
      verifyOneKhusaWebhookSignature(
        Buffer.from('{"transactionAmount":15000 }'),
        signature,
        'event-secret',
      ),
    ).toBe(false);
    expect(verifyOneKhusaWebhookSignature(rawBody, 'bad', 'event-secret')).toBe(
      false,
    );
  });

  it('includes the event name when hashing a webhook for deduplication', () => {
    const rawBody = Buffer.from(JSON.stringify(payload));

    expect(
      createOneKhusaWebhookEventHash('pushpayment.success', rawBody),
    ).not.toBe(createOneKhusaWebhookEventHash('pushpayment.reversed', rawBody));
  });
});
