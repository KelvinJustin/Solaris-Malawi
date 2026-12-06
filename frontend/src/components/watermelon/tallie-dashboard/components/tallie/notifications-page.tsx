import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { EmptyState, ErrorState, Skeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { loadErrorMessage } from "@/lib/messages";
import { formatAmountFromMinorUnits } from "@/lib/merchant-transactions";
import { statusMeta, type MerchantProfile } from "@/lib/profile";
import { useResource } from "@/lib/use-resource";
import { BellIcon } from "./icons";
import { DashboardLink } from "./navigation";

type PaymentTransaction = {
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

type TransactionsPage = {
  data: PaymentTransaction[];
  nextCursor: string | null;
};

type MerchantApiKeySummary = {
  id: string;
  keyId: string;
  name: string | null;
  status: string;
  expiresAt: string | null;
};

type NotificationItem = {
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

function formatPaymentAmount(transaction: PaymentTransaction): string {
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

const KIND_STYLES: Record<
  NotificationItem["kind"],
  { tile: string; Icon: typeof Info }
> = {
  success: { tile: "bg-success/10 text-success", Icon: CheckCircle2 },
  warning: { tile: "bg-warning/15 text-warning", Icon: AlertTriangle },
  destructive: { tile: "bg-destructive/10 text-destructive", Icon: AlertTriangle },
  info: { tile: "bg-muted text-muted-foreground", Icon: Info },
};

export function NotificationsPage() {
  const { merchant } = useAuth();
  const profile = useResource(() =>
    api<MerchantProfile>("/merchants/profile"),
  );
  const transactions = useResource(() =>
    api<TransactionsPage>("/transactions?limit=20"),
  );
  const apiKeys = useResource(() =>
    api<MerchantApiKeySummary[]>("/merchants/api-keys"),
  );

  const readStorageKey = `solaris-notifications-read:${merchant?.email ?? "account"}`;
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(readStorageKey);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === "string")
        : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(readStorageKey, JSON.stringify(readIds));
    } catch {
      // Read state is a nicety; losing it should never break notifications.
    }
  }, [readStorageKey, readIds]);

  const isLoading =
    profile.status === "loading" ||
    transactions.status === "loading" ||
    apiKeys.status === "loading";
  const firstError = [profile, transactions, apiKeys].find(
    (resource) => resource.status === "error",
  );

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
        <header>
          <p className="text-sm font-medium text-primary">Updates</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Notifications
          </h1>
        </header>
        <div role="status" aria-live="polite" className="space-y-3">
          <span className="sr-only">Loading notifications…</span>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (firstError?.status === "error") {
    return (
      <div className="flex flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
        <header>
          <p className="text-sm font-medium text-primary">Updates</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Notifications
          </h1>
        </header>
        <ErrorState
          title="Couldn't load notifications"
          message={loadErrorMessage(firstError.error)}
          onRetry={() => {
            profile.reload();
            transactions.reload();
            apiKeys.reload();
          }}
        />
      </div>
    );
  }

  const profileData =
    profile.status === "success" ? profile.data : null;
  const transactionData =
    transactions.status === "success" ? transactions.data.data : [];
  const apiKeyData = apiKeys.status === "success" ? apiKeys.data : [];
  const now = new Date();
  const inThirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const notifications: NotificationItem[] = [];

  if (profileData) {
    const meta = statusMeta(profileData.accountStatus);
    const statusCreatedAt =
      profileData.accountStatus === "APPROVED"
        ? (profileData.approvedAt ?? profileData.updatedAt)
        : profileData.accountStatus === "REJECTED"
          ? profileData.updatedAt
          : (profileData.submittedAt ?? profileData.updatedAt);

    switch (profileData.accountStatus) {
      case "PENDING_SUBMISSION":
        notifications.push({
          id: `status-${profileData.accountStatus}-${profileData.updatedAt}`,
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
          id: `status-${profileData.accountStatus}-${profileData.updatedAt}`,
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
          id: `status-${profileData.accountStatus}-${profileData.updatedAt}`,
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
          id: `status-${profileData.accountStatus}-${profileData.updatedAt}`,
          kind: "destructive",
          title: "Application not approved",
          body:
            profileData.rejectionReason?.trim() ||
            "Please review your details and documents, then resubmit.",
          href: "/verification",
          hrefLabel: "Fix and resubmit",
          createdAt: statusCreatedAt,
        });
        break;
      case "APPROVED":
        notifications.push({
          id: `status-${profileData.accountStatus}-${profileData.updatedAt}`,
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
          id: `status-${profileData.accountStatus}-${profileData.updatedAt}`,
          kind: "destructive",
          title: "Account suspended",
          body: meta.summary,
          href: "/account",
          hrefLabel: "View account",
          createdAt: statusCreatedAt,
        });
        break;
    }

    for (const doc of profileData.documents) {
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
  }

  for (const tx of transactionData) {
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

  for (const key of apiKeyData) {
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
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const readSet = new Set(readIds);
  const unreadCount = notifications.filter(
    (item) => !readSet.has(item.id),
  ).length;

  function markRead(id: string) {
    setReadIds((current) =>
      current.includes(id) ? current : [...current, id],
    );
  }

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Updates</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Notifications
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Account, verification, payment, and API key updates from your
            Solaris activity.
            {unreadCount > 0 ? ` ${unreadCount} unread.` : ""}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={unreadCount === 0}
          onClick={() =>
            setReadIds(notifications.map((item) => item.id))
          }
        >
          Mark all read
        </Button>
      </header>

      {notifications.length === 0 ? (
        <EmptyState
          icon={<BellIcon className="size-5" />}
          title="You're all caught up"
          description="We'll show account, verification, payment, and API key updates here."
        />
      ) : (
        <section className="border bg-card">
          <ul className="divide-y">
            {notifications.map((item) => {
              const { tile, Icon } = KIND_STYLES[item.kind];
              const unread = !readSet.has(item.id);
              return (
                <li key={item.id} className="flex gap-3 px-4 py-4 sm:px-5">
                  <span
                    aria-hidden="true"
                    className={`flex size-10 shrink-0 items-center justify-center rounded-full ${tile}`}
                  >
                    <Icon className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`flex items-center gap-2 text-sm ${
                        unread ? "font-semibold" : "font-medium"
                      }`}
                    >
                      {unread ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="size-2 shrink-0 rounded-full bg-primary"
                          />
                          <span className="sr-only">Unread:</span>
                        </>
                      ) : null}
                      <span>{item.title}</span>
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {item.body}
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{formatDate(item.createdAt) ?? "Date unavailable"}</span>
                      <DashboardLink
                        href={item.href}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                        onClick={() => markRead(item.id)}
                      >
                        {item.hrefLabel}
                      </DashboardLink>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        Notifications are generated from your current account activity and
        read status is stored on this device.
      </p>
    </div>
  );
}
