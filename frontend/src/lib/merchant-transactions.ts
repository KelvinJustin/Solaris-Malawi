export type MerchantPaymentStatus =
  | "CREATED"
  | "PROCESSING"
  | "SUCCEEDED"
  | "FAILED"
  | "PENDING_RECONCILIATION"
  | "REVERSED";

type MwkPayment = {
  amountTambala: number;
  currency: string;
  paymentType?: "MWK";
  provider?: string | null;
};

type CryptoPayment = {
  paymentType: "CRYPTO";
  provider: string;
  asset: string;
  network: string | null;
  amount: string;
};

export type MerchantTransaction = {
  publicReference: string;
  status: MerchantPaymentStatus;
  createdAt: string;
  description: string | null;
  merchantReference: string | null;
} & (MwkPayment | CryptoPayment);

export type MerchantTransactionsPage = {
  data: MerchantTransaction[];
  nextCursor: string | null;
};

export type MerchantTransactionDetails = {
  publicReference: string;
  status: MerchantPaymentStatus;
  provider: string | null;
  description: string | null;
  merchantReference: string | null;
  createdAt: string;
  processedAt: string | null;
} & (
  | { amountTambala: number; currency: string; paymentType?: "MWK" }
  | {
      paymentType: "CRYPTO";
      asset: string;
      network: string | null;
      amount: string;
    }
);

export function formatAmountFromMinorUnits(
  amountMinorUnits: number | string | bigint,
  currency: string,
) {
  const amount = BigInt(amountMinorUnits);
  const sign = amount < 0n ? "-" : "";
  const absoluteAmount = amount < 0n ? -amount : amount;
  const whole = (absoluteAmount / 100n).toLocaleString("en");
  const fraction = (absoluteAmount % 100n).toString().padStart(2, "0");
  return `${sign}${currency} ${whole}.${fraction}`;
}

export function formatMerchantPaymentAmount(
  transaction:
    | Pick<MwkPayment, "amountTambala" | "currency">
    | Pick<CryptoPayment, "amount" | "asset" | "network">,
) {
  if ("amountTambala" in transaction) {
    return formatAmountFromMinorUnits(
      transaction.amountTambala,
      transaction.currency,
    );
  }
  return `${transaction.amount} ${transaction.asset}${
    transaction.network ? ` · ${transaction.network}` : ""
  }`;
}

export function formatTransactionStatus(status: string) {
  return status
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatTransactionDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}
