import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentProvider } from '../../../generated/prisma/enums.js';
import type {
  MobileMoneyInitiationResult,
  InitiatePaymentInput,
  PaymentProviderAdapter,
} from '../../contracts/payment-provider.interface.js';
import { OneKhusaApiClient } from './onekhusa-api.client.js';

type OneKhusaPaymentRail =
  | typeof PaymentProvider.AIRTEL_MONEY
  | typeof PaymentProvider.TN_MPAMBA;

function formatAmount(amountTambala: number): string {
  const amount = BigInt(amountTambala);
  return `${amount / 100n}.${(amount % 100n).toString().padStart(2, '0')}`;
}

function normalizePayerNumber(phoneNumber: string): string {
  const digits = phoneNumber.replace(/\D/g, '');
  const localNumber = digits.startsWith('265')
    ? `0${digits.slice(3)}`
    : digits;

  return /^0\d{9}$/.test(localNumber) ? localNumber : '';
}

@Injectable()
export class OneKhusaPaymentProviderAdapter
  implements PaymentProviderAdapter
{
  private readonly logger = new Logger(OneKhusaPaymentProviderAdapter.name);

  constructor(
    private readonly client: OneKhusaApiClient,
    private readonly configService: ConfigService,
    readonly provider: OneKhusaPaymentRail,
  ) {}

  async initiatePayment(
    input: InitiatePaymentInput,
  ): Promise<MobileMoneyInitiationResult> {
    if (!('phoneNumber' in input) || input.provider !== this.provider) {
      throw new Error('OneKhusa adapter received a different payment rail.');
    }

    const connectorId = this.connectorId;
    if (!connectorId) {
      return {
        outcome: 'REJECTED',
        failureCode: 'ONEKHUSA_CONNECTOR_NOT_CONFIGURED',
        failureMessage: `The OneKhusa connector for ${this.provider} is not configured.`,
      };
    }

    const payerAccountNumber = normalizePayerNumber(input.phoneNumber);
    if (!payerAccountNumber) {
      return {
        outcome: 'REJECTED',
        failureCode: 'ONEKHUSA_INVALID_PAYER_NUMBER',
        failureMessage: 'Customer phone number is not a valid Malawi MSISDN.',
      };
    }

    const requiredConfiguration: readonly [string, string][] = [
      ['apiKey', 'ONEKHUSA_API_KEY'],
      ['apiSecret', 'ONEKHUSA_API_SECRET'],
      ['organisationId', 'ONEKHUSA_ORGANISATION_ID'],
      ['merchantAccountNumber', 'ONEKHUSA_MERCHANT_ACCOUNT_NUMBER'],
      ['capturedBy', 'ONEKHUSA_CAPTURED_BY'],
    ];
    const missingConfiguration = requiredConfiguration.find(
      ([key]) => !this.configService.get(`onekhusa.${key}`),
    );

    if (missingConfiguration) {
      const [, environmentName] = missingConfiguration;
      return {
        outcome: 'REJECTED',
        failureCode: 'ONEKHUSA_CONFIGURATION_INCOMPLETE',
        failureMessage: `${environmentName} is not configured.`,
      };
    }

    try {
      const acknowledgement = await this.client.initiateDirectPush(
        {
          connectorId,
          payerAccountNumber,
          sourceReferenceNumber: input.providerRequestReference,
          transactionDescription:
            input.description?.trim() ||
            `Solaris payment ${input.transactionReference}`,
          transactionAmount: formatAmount(input.amountTambala),
        },
        input.attemptReference,
      );

      if (acknowledgement.responseCode !== 'I100') {
        return {
          outcome: 'REJECTED',
          failureCode: `ONEKHUSA_${acknowledgement.responseCode}`,
          failureMessage: 'OneKhusa rejected the payment prompt.',
        };
      }

      return {
        outcome: 'ACCEPTED',
        providerReference: acknowledgement.sourceReferenceNumber,
      };
    } catch (error) {
      this.logger.error(
        `OneKhusa initiation failed for ${input.transactionReference}.`,
        error instanceof Error ? error.stack : undefined,
      );
      return {
        outcome: 'UNKNOWN',
        failureCode: 'ONEKHUSA_INITIATION_UNCONFIRMED',
        failureMessage:
          'OneKhusa did not return a definitive initiation result; payment requires reconciliation.',
      };
    }
  }

  private get connectorId(): number | undefined {
    const configKey =
      this.provider === PaymentProvider.AIRTEL_MONEY
        ? 'onekhusa.airtelConnectorId'
        : 'onekhusa.tnmConnectorId';
    const connectorId = this.configService.get<number>(configKey);
    return typeof connectorId === 'number' &&
      Number.isSafeInteger(connectorId) &&
      connectorId > 0
      ? connectorId
      : undefined;
  }
}
