import { registerAs } from '@nestjs/config';

const defaultBaseUrl = 'https://api.onekhusa.com/sandbox/v1';

export default registerAs('onekhusa', () => {
  const baseUrl = (
    process.env.ONEKHUSA_BASE_URL?.trim() || defaultBaseUrl
  ).replace(/\/+$/, '');
  const apiKey = process.env.ONEKHUSA_API_KEY?.trim();
  const apiSecret = process.env.ONEKHUSA_API_SECRET?.trim();
  const organisationId = process.env.ONEKHUSA_ORGANISATION_ID?.trim();
  const capturedBy = process.env.ONEKHUSA_CAPTURED_BY?.trim();
  const merchantAccountNumberValue =
    process.env.ONEKHUSA_MERCHANT_ACCOUNT_NUMBER?.trim();
  const webhookSuccessSecret =
    process.env.ONEKHUSA_WEBHOOK_SUCCESS_SECRET?.trim();
  const webhookFailedSecret =
    process.env.ONEKHUSA_WEBHOOK_FAILED_SECRET?.trim();
  const webhookReversedSecret =
    process.env.ONEKHUSA_WEBHOOK_REVERSED_SECRET?.trim();
  const airtelConnectorIdValue =
    process.env.ONEKHUSA_AIRTEL_CONNECTOR_ID?.trim();
  const tnmConnectorIdValue = process.env.ONEKHUSA_TNM_CONNECTOR_ID?.trim();

  let parsedBaseUrl: URL;
  try {
    parsedBaseUrl = new URL(baseUrl);
  } catch {
    throw new Error('ONEKHUSA_BASE_URL must be a valid URL.');
  }
  if (parsedBaseUrl.protocol !== 'https:') {
    throw new Error('ONEKHUSA_BASE_URL must use HTTPS.');
  }

  let merchantAccountNumber: number | undefined;
  if (merchantAccountNumberValue) {
    merchantAccountNumber = Number(merchantAccountNumberValue);
    if (
      !Number.isInteger(merchantAccountNumber) ||
      merchantAccountNumber < 10_000_000 ||
      merchantAccountNumber > 99_999_999
    ) {
      throw new Error(
        'ONEKHUSA_MERCHANT_ACCOUNT_NUMBER must be an 8-digit integer.',
      );
    }
  }

  const parseConnectorId = (
    value: string | undefined,
    environmentName: string,
  ): number | undefined => {
    if (!value) {
      return undefined;
    }

    const connectorId = Number(value);
    if (!Number.isSafeInteger(connectorId) || connectorId <= 0) {
      throw new Error(`${environmentName} must be a positive integer.`);
    }
    return connectorId;
  };

  return {
    baseUrl,
    apiKey,
    apiSecret,
    organisationId,
    merchantAccountNumber,
    capturedBy,
    webhookSuccessSecret,
    webhookFailedSecret,
    webhookReversedSecret,
    airtelConnectorId: parseConnectorId(
      airtelConnectorIdValue,
      'ONEKHUSA_AIRTEL_CONNECTOR_ID',
    ),
    tnmConnectorId: parseConnectorId(
      tnmConnectorIdValue,
      'ONEKHUSA_TNM_CONNECTOR_ID',
    ),
  };
});
