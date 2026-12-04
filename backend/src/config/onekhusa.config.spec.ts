import { afterEach, describe, expect, it } from 'vitest';
import onekhusaConfig from './onekhusa.config.js';

const environmentKeys = [
  'ONEKHUSA_BASE_URL',
  'ONEKHUSA_API_KEY',
  'ONEKHUSA_API_SECRET',
  'ONEKHUSA_ORGANISATION_ID',
  'ONEKHUSA_MERCHANT_ACCOUNT_NUMBER',
  'ONEKHUSA_CAPTURED_BY',
  'ONEKHUSA_WEBHOOK_SUCCESS_SECRET',
  'ONEKHUSA_WEBHOOK_FAILED_SECRET',
  'ONEKHUSA_WEBHOOK_REVERSED_SECRET',
  'ONEKHUSA_AIRTEL_CONNECTOR_ID',
  'ONEKHUSA_TNM_CONNECTOR_ID',
] as const;

const originalEnvironment = Object.fromEntries(
  environmentKeys.map((key) => [key, process.env[key]]),
);

afterEach(() => {
  for (const key of environmentKeys) {
    const value = originalEnvironment[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe('OneKhusa configuration', () => {
  it('defaults to the sandbox URL and permits credentials to be added later', () => {
    for (const key of environmentKeys) {
      delete process.env[key];
    }

    expect(onekhusaConfig()).toMatchObject({
      baseUrl: 'https://api.onekhusa.com/sandbox/v1',
    });
  });

  it('parses an 8-digit merchant account number', () => {
    process.env.ONEKHUSA_MERCHANT_ACCOUNT_NUMBER = '12345678';

    expect(onekhusaConfig().merchantAccountNumber).toBe(12345678);
  });

  it('parses connector IDs for the existing mobile-money rails', () => {
    process.env.ONEKHUSA_AIRTEL_CONNECTOR_ID = '550044';
    process.env.ONEKHUSA_TNM_CONNECTOR_ID = '550045';

    expect(onekhusaConfig()).toMatchObject({
      airtelConnectorId: 550044,
      tnmConnectorId: 550045,
    });
  });

  it('loads separate webhook secrets for each payment outcome', () => {
    process.env.ONEKHUSA_WEBHOOK_SUCCESS_SECRET = 'success-secret';
    process.env.ONEKHUSA_WEBHOOK_FAILED_SECRET = 'failed-secret';
    process.env.ONEKHUSA_WEBHOOK_REVERSED_SECRET = 'reversed-secret';

    expect(onekhusaConfig()).toMatchObject({
      webhookSuccessSecret: 'success-secret',
      webhookFailedSecret: 'failed-secret',
      webhookReversedSecret: 'reversed-secret',
    });
  });

  it.each(['0', '-1', '1.5', 'abc'])(
    'rejects invalid connector IDs (%s)',
    (value) => {
      process.env.ONEKHUSA_AIRTEL_CONNECTOR_ID = value;

      expect(() => onekhusaConfig()).toThrow(
        'ONEKHUSA_AIRTEL_CONNECTOR_ID must be a positive integer.',
      );
    },
  );

  it.each(['123', '100000000', 'abc'])(
    'rejects invalid merchant account numbers (%s)',
    (value) => {
      process.env.ONEKHUSA_MERCHANT_ACCOUNT_NUMBER = value;

      expect(() => onekhusaConfig()).toThrow(
        'ONEKHUSA_MERCHANT_ACCOUNT_NUMBER must be an 8-digit integer.',
      );
    },
  );

  it('requires HTTPS for the configured provider URL', () => {
    process.env.ONEKHUSA_BASE_URL = 'http://api.onekhusa.com/sandbox/v1';

    expect(() => onekhusaConfig()).toThrow(
      'ONEKHUSA_BASE_URL must use HTTPS.',
    );
  });
});
