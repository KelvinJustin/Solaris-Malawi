import { formatDate } from "./format";
import { formatAmountFromMinorUnits } from "./merchant-transactions";
import { statusMeta, type MerchantProfile } from "./profile";

export type PaymentTransactionSummary = {
  publicReference: string;
  status: string;
  createdAt: string;
  description: string | null;
  merchantReference: string | null;
  amountTambala?: number;
  currency?: string;
  amount?: string;
  asset?: string;
  network?: string | null;
};

export type TransactionsPageSummary = {
  data: PaymentTransactionSummary[];
  nextCursor: string | null;
};

export type ApiKeySummary = {
  id: string;
  keyId: string;
  name: string | null;
  status: string;
  expiresAt: string | null;
};

export type NotificationItem = {
  id: string;
  kind: "success" | "warning" | "destructive" | "info";
  title: string;
  body: string;
  href: string;
  hrefLabel: string;
  createdAt: string;
};

const DOCUMENT_LABELS: Record<string, string> = {
  NATIONAL_ID_FRONT: "National ID (front)",
  NATIONAL_ID_BACK: "National ID (back)",
  BUSINESS_REGISTRATION: "Business registration",
  TAX_CERTIFICATE: "Tax certificate",
  PROOF_OF_ADDRESS: "Proof of address",
  DIRECTOR_ID: "Director ID",
};

function formatPaymentAmount(transaction: PaymentTransactionSummary): string {
  if (transaction.asset) {
    const network = transaction.network ? ` · ${transaction.network}` : "";
    return `${transaction.amount ?? "—"} ${transaction.asset}${network}`;
  }
  if (transaction.currency && transaction.amountTambala !== undefined) {
    return formatAmountFromMinorUnits(
      transaction.amountTambala,
      transaction.currency,
    );
  }
  return "—";
}

/**
 * Derives merchant notifications from data the dashboard already loads:
 * profile/KYC status, document states, recent transactions, and API key
 * expiry. There is no notifications endpoint yet, so this stays frontend-only.
 */
export function buildNotifications(
  profile: MerchantProfile,
  transactions: PaymentTransactionSummary[],
  apiKeys: ApiKeySummary[],
  now = new Date(),
): NotificationItem[] {
  const notifications: NotificationItem[] = [];
  const inThirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const meta = statusMeta(profile.accountStatus);
  const statusCreatedAt =
    profile.accountStatus === "APPROVED"
      ? (profile.approvedAt ?? profile.updatedAt)
      : profile.accountStatus === "REJECTED"
        ? profile.updatedAt
        : (profile.submittedAt ?? profile.updatedAt);

  switch (profile.accountStatus) {
    case "PENDING_SUBMISSION":
      notifications.push({
        id: `status-${profile.accountStatus}-${profile.updatedAt}`,
        kind: "info",
        title: "Complete your verification",
        body: "Add your business details and required documents, then submit for review.",
        href: "/verification",
        hrefLabel: "Complete verification",
        createdAt: statusCreatedAt,
      });
      break;
    case "SUBMITTED":
      notifications.push({
        id: `status-${profile.accountStatus}-${profile.updatedAt}`,
        kind: "info",
        title: "Application submitted",
        body: meta.summary,
        href: "/verification",
        hrefLabel: "View verification",
        createdAt: statusCreatedAt,
      });
      break;
    case "UNDER_REVIEW":
      notifications.push({
        id: `status-${profile.accountStatus}-${profile.updatedAt}`,
        kind: "info",
        title: "Application under review",
        body: meta.summary,
        href: "/verification",
        hrefLabel: "View verification",
        createdAt: statusCreatedAt,
      });
      break;
    case "REJECTED":
      notifications.push({
        id: `status-${profile.accountStatus}-${profile.updatedAt}`,
        kind: "destructive",
        title: "Application not approved",
        body:
          profile.rejectionReason?.trim() ||
          "Please review your details and documents, then resubmit.",
        href: "/verification",
        hrefLabel: "Fix and resubmit",
        createdAt: statusCreatedAt,
      });
      break;
    case "APPROVED":
      notifications.push({
        id: `status-${profile.accountStatus}-${profile.updatedAt}`,
        kind: "success",
        title: "Account approved",
        body: "You can now create payment links and live API keys.",
        href: "/payment-links",
        hrefLabel: "Create payment link",
        createdAt: statusCreatedAt,
      });
      break;
    case "SUSPENDED":
      notifications.push({
        id: `status-${profile.accountStatus}-${profile.updatedAt}`,
        kind: "destructive",
        title: "Account suspended",
        body: meta.summary,
        href: "/account",
        hrefLabel: "View account",
        createdAt: statusCreatedAt,
      });
      break;
  }

  for (const doc of profile.documents) {
    if (doc.supersededAt || doc.supersededByDocumentId) continue;
    const label = DOCUMENT_LABELS[doc.type] ?? doc.type;
    if (doc.status === "REJECTED") {
      notifications.push({
        id: `doc-${doc.id}-rejected`,
        kind: "destructive",
        title: `${label} rejected`,
        body: doc.rejectionNote?.trim() || "Upload a new copy of this document.",
        href: "/verification",
        hrefLabel: "Upload new copy",
        createdAt: doc.reviewedAt ?? doc.uploadedAt,
      });
    } else if (
      doc.status === "EXPIRED" ||
      (doc.expiresAt && new Date(doc.expiresAt).getTime() <= now.getTime())
    ) {
      notifications.push({
        id: `doc-${doc.id}-expired`,
        kind: "warning",
        title: `${label} expired`,
        body: "Upload a new copy of this document before it can be approved.",
        href: "/verification",
        hrefLabel: "Upload new copy",
        createdAt: doc.uploadedAt,
      });
    } else if (
      doc.expiresAt &&
      new Date(doc.expiresAt).getTime() <= inThirtyDays.getTime()
    ) {
      notifications.push({
        id: `doc-${doc.id}-expiring`,
        kind: "warning",
        title: `${label} expires soon`,
        body: `This document expires on ${formatDate(doc.expiresAt) ?? "soon"}. Prepare a replacement.`,
        href: "/verification",
        hrefLabel: "View verification",
        createdAt: doc.uploadedAt,
      });
    }
  }

  for (const tx of transactions) {
    const amount = formatPaymentAmount(tx);
    const detail =
      tx.description?.trim() || tx.merchantReference?.trim() || "Payment";
    if (tx.status === "SUCCEEDED") {
      notifications.push({
        id: `tx-${tx.publicReference}-succeeded`,
        kind: "success",
        title: "Payment received",
        body: `${amount} · ${detail} · ${tx.publicReference}`,
        href: `/transactions/${encodeURIComponent(tx.publicReference)}`,
        hrefLabel: "View transaction",
        createdAt: tx.createdAt,
      });
    } else if (tx.status === "REVERSED") {
      notifications.push({
        id: `tx-${tx.publicReference}-reversed`,
        kind: "destructive",
        title: "Payment reversed",
        body: `${amount} · ${detail} · ${tx.publicReference}`,
        href: `/transactions/${encodeURIComponent(tx.publicReference)}`,
        hrefLabel: "View transaction",
        createdAt: tx.createdAt,
      });
    } else if (tx.status === "FAILED") {
      notifications.push({
        id: `tx-${tx.publicReference}-failed`,
        kind: "warning",
        title: "Payment failed",
        body: `${amount} · ${detail} · ${tx.publicReference}`,
        href: `/transactions/${encodeURIComponent(tx.publicReference)}`,
        hrefLabel: "View transaction",
        createdAt: tx.createdAt,
      });
    } else {
      notifications.push({
        id: `tx-${tx.publicReference}-${tx.status}`,
        kind: "info",
        title: "Payment processing",
        body: `${amount} · ${detail} · ${tx.publicReference}`,
        href: `/transactions/${encodeURIComponent(tx.publicReference)}`,
        hrefLabel: "View transaction",
        createdAt: tx.createdAt,
      });
    }
  }

  for (const key of apiKeys) {
    if (key.status !== "ACTIVE" || !key.expiresAt) continue;
    const expiresAt = new Date(key.expiresAt);
    const keyLabel = key.name?.trim() || key.keyId;
    if (expiresAt.getTime() <= now.getTime()) {
      notifications.push({
        id: `key-${key.id}-expired`,
        kind: "destructive",
        title: "API key expired",
        body: `${keyLabel} expired on ${formatDate(key.expiresAt) ?? "an earlier date"}. Create a new key to keep integrating.`,
        href: "/integrations",
        hrefLabel: "Manage API keys",
        createdAt: key.expiresAt,
      });
    } else if (expiresAt.getTime() <= inThirtyDays.getTime()) {
      notifications.push({
        id: `key-${key.id}-expiring`,
        kind: "warning",
        title: "API key expiring soon",
        body: `${keyLabel} expires on ${formatDate(key.expiresAt) ?? "soon"}.`,
        href: "/integrations",
        hrefLabel: "Manage API keys",
        createdAt: key.expiresAt,
      });
    }
  }

  notifications.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  return notifications;
}

export function readNotificationIds(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

export function notificationsReadKey(email: string | null | undefined): string {
  return `solaris-notifications-read:${email ?? "account"}`;
}
