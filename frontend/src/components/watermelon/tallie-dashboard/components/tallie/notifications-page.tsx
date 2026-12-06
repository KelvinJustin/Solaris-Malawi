import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { EmptyState, ErrorState, Skeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { loadErrorMessage } from "@/lib/messages";
import {
  buildNotifications,
  notificationsReadKey,
  readNotificationIds,
  type ApiKeySummary,
  type NotificationItem,
  type TransactionsPageSummary,
} from "@/lib/notifications";
import type { MerchantProfile } from "@/lib/profile";
import { useResource } from "@/lib/use-resource";
import { BellIcon } from "./icons";
import { DashboardLink } from "./navigation";

const KIND_STYLES: Record<
  NotificationItem["kind"],
  { tile: string; Icon: typeof Info }
> = {
  success: { tile: "bg-success/10 text-success", Icon: CheckCircle2 },
  warning: { tile: "bg-warning/15 text-warning", Icon: AlertTriangle },
  destructive: {
    tile: "bg-destructive/10 text-destructive",
    Icon: AlertTriangle,
  },
  info: { tile: "bg-muted text-muted-foreground", Icon: Info },
};

export function NotificationsPage() {
  const { merchant } = useAuth();
  const profile = useResource(() =>
    api<MerchantProfile>("/merchants/profile"),
  );
  const transactions = useResource(() =>
    api<TransactionsPageSummary>("/transactions?limit=20"),
  );
  const apiKeys = useResource(() =>
    api<ApiKeySummary[]>("/merchants/api-keys"),
  );

  const readStorageKey = notificationsReadKey(merchant?.email);
  const [readIds, setReadIds] = useState<string[]>(() =>
    readNotificationIds(readStorageKey),
  );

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

  const notifications =
    profile.status === "success"
      ? buildNotifications(
          profile.data,
          transactions.status === "success" ? transactions.data.data : [],
          apiKeys.status === "success" ? apiKeys.data : [],
        )
      : [];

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
          onClick={() => setReadIds(notifications.map((item) => item.id))}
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
                      <span>
                        {formatDate(item.createdAt) ?? "Date unavailable"}
                      </span>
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
