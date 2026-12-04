import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface OneKhusaDirectPushParams {
  connectorId: number;
  payerAccountNumber: string;
  sourceReferenceNumber: string;
  transactionDescription: string;
  transactionAmount: string;
}

export interface OneKhusaDirectPushResponse {
  merchantAccountNumber: number;
  sourceReferenceNumber: string;
  responseCode: string;
  feeRuleCode: string;
  transactionAmount: string;
  totalCharges: string;
  amountToPay: string;
}

interface OneKhusaAccessTokenResponse {
  accessToken: string;
  expiresOn: string;
  expiryInMinutes: number;
}

interface CachedAccessToken {
  value: string;
  expiresAt: number;
}

const accessTokenExpiryBufferMs = 30_000;
const requestTimeoutMs = 15_000;
const decimalPattern = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function safeFieldNames(value: unknown): string[] {
  if (!isRecord(value)) {
    return [];
  }

  return Object.keys(value)
    .filter((key) => /^[A-Za-z][A-Za-z0-9_.-]{0,40}$/.test(key))
    .sort()
    .slice(0, 10);
}

function isAccessTokenResponse(
  value: unknown,
): value is OneKhusaAccessTokenResponse {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.accessToken === 'string' &&
    value.accessToken.length > 0 &&
    typeof value.expiresOn === 'string' &&
    Number.isFinite(Date.parse(value.expiresOn)) &&
    typeof value.expiryInMinutes === 'number' &&
    Number.isInteger(value.expiryInMinutes) &&
    value.expiryInMinutes > 0
  );
}

function isDirectPushResponse(
  value: unknown,
): value is OneKhusaDirectPushResponse {
  if (!isRecord(value)) {
    return false;
  }

  const isDecimal = (field: unknown) =>
    (typeof field === 'number' && Number.isFinite(field)) ||
    (typeof field === 'string' && decimalPattern.test(field));

  return (
    Number.isInteger(value.merchantAccountNumber) &&
    typeof value.sourceReferenceNumber === 'string' &&
    typeof value.responseCode === 'string' &&
    typeof value.feeRuleCode === 'string' &&
    isDecimal(value.transactionAmount) &&
    isDecimal(value.totalCharges) &&
    isDecimal(value.amountToPay)
  );
}

@Injectable()
export class OneKhusaApiClient {
  private readonly logger = new Logger(OneKhusaApiClient.name);
  private cachedAccessToken?: CachedAccessToken;
  private pendingTokenRequest?: Promise<string>;

  constructor(private readonly configService: ConfigService) {}

  async initiateDirectPush(
    params: OneKhusaDirectPushParams,
    idempotencyKey = params.sourceReferenceNumber,
  ): Promise<OneKhusaDirectPushResponse> {
    this.validateDirectPushParams(params, idempotencyKey);

    const merchantAccountNumber = this.merchantAccountNumber;
    const capturedBy = this.requiredConfig('capturedBy', 'ONEKHUSA_CAPTURED_BY');
    const token = await this.getAccessToken();
    const body = [
      `"merchantAccountNumber":${merchantAccountNumber}`,
      `"connectorId":${params.connectorId}`,
      `"payerAccountNumber":${JSON.stringify(params.payerAccountNumber)}`,
      `"sourceReferenceNumber":${JSON.stringify(params.sourceReferenceNumber)}`,
      `"transactionDescription":${JSON.stringify(params.transactionDescription)}`,
      `"transactionAmount":${params.transactionAmount}`,
      `"capturedBy":${JSON.stringify(capturedBy)}`,
    ].join(',');

    const response = await this.request(
      '/collections/push/direct/initiate',
      'POST',
      `{${body}}`,
      token,
      idempotencyKey,
    );

    if (!isDirectPushResponse(response)) {
      throw new BadGatewayException(
        'OneKhusa returned an invalid Direct Push response.',
      );
    }
    if (
      response.merchantAccountNumber !== merchantAccountNumber ||
      response.sourceReferenceNumber !== params.sourceReferenceNumber
    ) {
      throw new BadGatewayException(
        'OneKhusa returned a Direct Push response for a different payment.',
      );
    }

    return {
      ...response,
      transactionAmount: String(response.transactionAmount),
      totalCharges: String(response.totalCharges),
      amountToPay: String(response.amountToPay),
    };
  }

  private async getAccessToken(): Promise<string> {
    if (
      this.cachedAccessToken &&
      this.cachedAccessToken.expiresAt >
        Date.now() + accessTokenExpiryBufferMs
    ) {
      return this.cachedAccessToken.value;
    }

    if (!this.pendingTokenRequest) {
      const request = this.fetchAccessToken();
      this.pendingTokenRequest = request;
      try {
        return await request;
      } finally {
        if (this.pendingTokenRequest === request) {
          this.pendingTokenRequest = undefined;
        }
      }
    }

    return this.pendingTokenRequest;
  }

  private async fetchAccessToken(): Promise<string> {
    const merchantAccountNumber = this.merchantAccountNumber;
    const credentials = {
      apiKey: this.requiredConfig('apiKey', 'ONEKHUSA_API_KEY'),
      apiSecret: this.requiredConfig('apiSecret', 'ONEKHUSA_API_SECRET'),
      organisationId: this.requiredConfig(
        'organisationId',
        'ONEKHUSA_ORGANISATION_ID',
      ),
      merchantAccountNumber,
    };
    const response = await this.request(
      '/account/getAccessToken',
      'POST',
      JSON.stringify(credentials),
    );

    if (!isAccessTokenResponse(response)) {
      throw new BadGatewayException(
        'OneKhusa returned an invalid access token response.',
      );
    }

    const expiresAt = Date.parse(response.expiresOn);
    if (expiresAt <= Date.now()) {
      throw new BadGatewayException(
        'OneKhusa returned an expired access token.',
      );
    }

    if (expiresAt <= Date.now() + accessTokenExpiryBufferMs) {
      throw new BadGatewayException(
        'OneKhusa returned an access token that expires too soon.',
      );
    }

    this.cachedAccessToken = {
      value: response.accessToken,
      expiresAt,
    };
    return response.accessToken;
  }

  private validateDirectPushParams(
    params: OneKhusaDirectPushParams,
    idempotencyKey: string,
  ): void {
    if (!Number.isInteger(params.connectorId) || params.connectorId <= 0) {
      throw new BadRequestException('OneKhusa connector ID must be positive.');
    }
    if (
      !params.payerAccountNumber.trim() ||
      !params.transactionDescription.trim()
    ) {
      throw new BadRequestException(
        'OneKhusa payer account and transaction description are required.',
      );
    }
    if (
      params.sourceReferenceNumber.length < 5 ||
      params.sourceReferenceNumber.length > 25
    ) {
      throw new BadRequestException(
        'OneKhusa source reference must be 5 to 25 characters.',
      );
    }
    if (
      !decimalPattern.test(params.transactionAmount) ||
      Number(params.transactionAmount) <= 0
    ) {
      throw new BadRequestException(
        'OneKhusa transaction amount must be a positive decimal.',
      );
    }
    if (!idempotencyKey.trim()) {
      throw new BadRequestException(
        'OneKhusa idempotency key must not be empty.',
      );
    }
  }

  private get merchantAccountNumber(): number {
    const value = this.configService.get<number>(
      'onekhusa.merchantAccountNumber',
    );
    if (!value) {
      throw new ServiceUnavailableException(
        'OneKhusa merchant account number is not configured.',
      );
    }
    return value;
  }

  private requiredConfig(key: string, environmentName: string): string {
    const value = this.configService.get<string>(`onekhusa.${key}`);
    if (!value) {
      throw new ServiceUnavailableException(
        `${environmentName} is not configured.`,
      );
    }
    return value;
  }

  private async request(
    path: string,
    method: 'GET' | 'POST',
    body?: string,
    accessToken?: string,
    idempotencyKey?: string,
  ): Promise<unknown> {
    const baseUrl =
      this.configService.get<string>('onekhusa.baseUrl') ??
      'https://api.onekhusa.com/sandbox/v1';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept-Language': 'en',
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    if (idempotencyKey) {
      headers['X-Idempotency-Key'] = idempotencyKey;
    }

    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        ...(body ? { body } : {}),
        signal: AbortSignal.timeout(requestTimeoutMs),
      });
    } catch (error) {
      this.logger.error(
        `OneKhusa request failed: ${method} ${path}`,
        error as Error,
      );
      throw new ServiceUnavailableException(
        'Unable to reach the OneKhusa API.',
      );
    }

    const text = await response.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      this.logger.error(
        `OneKhusa returned a non-JSON response: ${method} ${path}`,
      );
      throw new BadGatewayException(
        'OneKhusa returned an unexpected response.',
      );
    }

    if (!response.ok) {
      if (response.status === 401 && accessToken) {
        if (this.cachedAccessToken?.value === accessToken) {
          this.cachedAccessToken = undefined;
        }
      }
      const responseFields = safeFieldNames(parsed);
      const validationFields =
        isRecord(parsed) && isRecord(parsed.errors)
          ? safeFieldNames(parsed.errors)
          : [];
      const errorCode =
        isRecord(parsed) &&
        typeof parsed.errorCode === 'string' &&
        /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(parsed.errorCode)
          ? parsed.errorCode
          : undefined;
      const responseDetails = [
        errorCode ? `error code: ${errorCode}` : undefined,
        responseFields.length
          ? `response fields: ${responseFields.join(', ')}`
          : undefined,
        validationFields.length
          ? `validation fields: ${validationFields.join(', ')}`
          : undefined,
      ]
        .filter((detail): detail is string => detail !== undefined)
        .join('; ');
      this.logger.warn(
        `OneKhusa ${method} ${path} returned HTTP ${response.status}.${responseDetails ? ` ${responseDetails}.` : ''}`,
      );
      throw new BadGatewayException(
        `OneKhusa rejected the request (${response.status}).`,
      );
    }

    return parsed;
  }
}
