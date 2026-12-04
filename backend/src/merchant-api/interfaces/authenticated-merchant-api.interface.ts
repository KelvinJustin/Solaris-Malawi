import { MerchantApiKeyEnvironment } from '../../generated/prisma/enums.js';

export interface AuthenticatedMerchantApi {
  merchantId: string;
  apiKeyId: string;
  apiKeyInternalId: string;
  environment: MerchantApiKeyEnvironment;
}
