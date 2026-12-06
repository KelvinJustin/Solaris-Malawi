import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ResourceBoundary, Skeleton } from "@/components/states";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { formatAmountFromMinorUnits } from "@/lib/merchant-transactions";
import { StatusPill } from "@/components/StatusPill";
import { statusMeta, type MerchantProfile } from "@/lib/profile";
import { useResource } from "@/lib/use-resource";
import { Banknote, Clock3, Coins, Receipt } from "lucide-react";
import {
  CheckCircleIcon,
  ClockIcon,
  FadersHorizontalIcon,
  FileArrowUpIcon,
  SpinnerGapIcon,
  StatusWarningIcon,
  WarningIcon,
} from "./icons";
import { Plus } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { CreatePaymentDialog } from "./create-payment-dialog";
import { DashboardLink, useDashboardNavigation } from "./navigation";

const metricIcons = {
  fiat: Banknote,
  crypto: Coins,
  payments: Receipt,
  pending: Clock3,
} as const;

type PaymentStatus =
  | "CREATED"
  | "PROCESSING"
  | "SUCCEEDED"
  | "FAILED"
  | "PENDING_RECONCILIATION"
  | "REVERSED";

type PaymentTransaction = {
  publicReference: string;
  status: PaymentStatus;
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

const transactionStatusFilters = [
  { value: "all", label: "All statuses" },
  { value: "CREATED", label: "Created" },
  { value: "PROCESSING", label: "Processing" },
  { value: "SUCCEEDED", label: "Succeeded" },
  { value: "FAILED", label: "Failed" },
  { value: "PENDING_RECONCILIATION", label: "Pending reconciliation" },
  { value: "REVERSED", label: "Reversed" },
] as const;

type TransactionStatusFilter =
  (typeof transactionStatusFilters)[number]["value"];

const statusConfig: Record<
  PaymentStatus,
  { label: string; className: string; Icon: typeof SpinnerGapIcon }
> = {
  CREATED: {
    label: "Created",
    className: "text-muted-foreground",
    Icon: ClockIcon,
  },
  PROCESSING: {
    label: "Processing",
    className: "text-(--status-processing)",
    Icon: SpinnerGapIcon,
  },
  SUCCEEDED: {
    label: "Succeeded",
    className: "text-(--status-completed)",
    Icon: CheckCircleIcon,
  },
  FAILED: {
    label: "Failed",
    className: "text-(--status-exception)",
    Icon: StatusWarningIcon,
  },
  PENDING_RECONCILIATION: {
    label: "Pending reconciliation",
    className: "text-(--status-processing)",
    Icon: WarningIcon,
  },
  REVERSED: {
    label: "Reversed",
    className: "text-(--status-exception)",
    Icon: StatusWarningIcon,
  },
};

const tableHeadClassName = "h-12.5 bg-muted text-base tracking-tight";

type OverviewMetrics = {
  totalPayments: number;
  pendingPayments: number;
  fiatBalances: { currency: string; amountMinorUnits: string }[];
  cryptoBalances: { asset: string; network: string | null; amount: string }[];
};

const countFormatter = new Intl.NumberFormat();

function formatPaymentAmount(transaction: PaymentTransaction) {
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

function isTransactionStatusFilter(
  value: string,
): value is TransactionStatusFilter {
  return transactionStatusFilters.some((filter) => filter.value === value);
}

export function DashboardPage() {
  const { expireSession } = useAuth();
  const { searchQuery } = useDashboardNavigation();
  const [isCreatePaymentOpen, setIsCreatePaymentOpen] = useState(false);
  const [statusFilter, setStatusFilter] =
    useState<TransactionStatusFilter>("all");
  const statusFilterRef = useRef(statusFilter);
  const [additionalTransactions, setAdditionalTransactions] = useState<
    PaymentTransaction[]
  >([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const overview = useResource(() =>
    api<OverviewMetrics>("/transactions/overview"),
  );
  const transactions = useResource(() => {
    const query = new URLSearchParams({ limit: "20" });
    if (statusFilter !== "all") query.set("status", statusFilter);
    return api<TransactionsPage>(`/transactions?${query.toString()}`);
  }, statusFilter);
  const profile = useResource(() =>
    api<MerchantProfile>("/merchants/profile"),
  );

  useLayoutEffect(() => {
    statusFilterRef.current = statusFilter;
  }, [statusFilter]);

  useEffect(() => {
    setAdditionalTransactions([]);
    setNextCursor(null);
    setLoadMoreError(null);
  }, [statusFilter]);

  useEffect(() => {
    if (transactions.status === "success") {
      setNextCursor(transactions.data.nextCursor);
    }
  }, [transactions]);

  const activeFilterLabel =
    transactionStatusFilters.find((filter) => filter.value === statusFilter)
      ?.label ?? "All statuses";

  async function handleLoadMore() {
    if (!nextCursor || isLoadingMore) return;

    const requestedFilter = statusFilter;
    setIsLoadingMore(true);
    setLoadMoreError(null);
    const query = new URLSearchParams({ limit: "20", cursor: nextCursor });
    if (statusFilter !== "all") query.set("status", statusFilter);
    try {
      const page = await api<TransactionsPage>(
        `/transactions?${query.toString()}`,
      );
      if (statusFilterRef.current === requestedFilter) {
        setAdditionalTransactions((current) => [...current, ...page.data]);
        setNextCursor(page.nextCursor);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
      } else if (statusFilterRef.current === requestedFilter) {
        setLoadMoreError("Couldn't load more transactions. Please try again.");
      }
    } finally {
      setIsLoadingMore(false);
    }
  }

  function handleExport() {
    if (transactions.status !== "success") return;
    const rows = [...transactions.data.data, ...additionalTransactions];
    const escapeCsv = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const csv = [
      ["Status", "Reference", "Description", "Amount", "Created"],
      ...rows.map((row) => [
        statusConfig[row.status].label,
        row.publicReference,
        row.description ?? row.merchantReference ?? "",
        formatPaymentAmount(row),
        formatDate(row.createdAt) ?? "",
      ]),
    ]
      .map((row) => row.map(escapeCsv).join(","))
      .join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `tallie-transactions-${statusFilter}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-8 px-4 py-6 md:px-8 md:py-10">
      {profile.status === "success" &&
      profile.data.accountStatus !== "APPROVED" ? (
        <section
          role="status"
          className="flex flex-col gap-4 border border-warning/40 bg-card px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-5"
        >
          <div className="flex items-start gap-4">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning"
            >
              <StatusWarningIcon className="size-5" />
            </span>
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-semibold tracking-tight">
                  Account not approved yet
                </h2>
                <StatusPill status={profile.data.accountStatus} />
              </div>
              <p className="max-w-2xl text-sm text-muted-foreground">
                {statusMeta(profile.data.accountStatus).summary} You can
                create payment links once your account is approved.
              </p>
            </div>
          </div>
          <DashboardLink
            href="/verification"
            className={buttonVariants({ size: "sm" })}
          >
            View verification
          </DashboardLink>
        </section>
      ) : null}

      <section className="flex flex-col gap-5 border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-2xl font-semibold tracking-tight text-primary">
            Overview
          </h2>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <Button
              size="sm"
              className="dark:bg-[#f1f0ee] dark:text-[#24211f] dark:hover:bg-[#e2e0dc]"
              onClick={() => setIsCreatePaymentOpen(true)}
            >
              <Plus />
              Create payment
            </Button>
          </div>
        </div>

        <ResourceBoundary
          resource={overview}
          errorTitle="Couldn't load overview metrics"
          loading={<OverviewMetricsLoading />}
        >
          {(data) => {
            const metrics = [
              {
                id: "fiat-balances",
                label: "Pending MWK balance",
                value:
                  data.fiatBalances.find((balance) => balance.currency === "MWK")
                    ?.amountMinorUnits ?? "0",
                icon: "fiat" as const,
                detail: "Pending settlement",
                detailLabel: "balance",
                valueClassName: "text-2xl",
              },
              {
                id: "crypto-balances",
                label: "Crypto balances",
                value:
                  data.cryptoBalances.length > 0
                    ? data.cryptoBalances
                        .map(
                          ({ amount, asset, network }) =>
                            `${amount} ${asset}${network ? ` · ${network}` : ""}`,
                        )
                        .join(", ")
                    : "—",
                icon: "crypto" as const,
                detail: data.cryptoBalances.length > 0 ? "Posted" : "No posted",
                detailLabel: "ledger balances",
                valueClassName: "text-base break-words",
              },
              {
                id: "total-payments",
                label: "Total payments",
                value: countFormatter.format(data.totalPayments),
                icon: "payments" as const,
                detail: "All-time",
                detailLabel: "payments",
                valueClassName: "text-2xl",
              },
              {
                id: "pending-payments",
                label: "Pending payments",
                value: countFormatter.format(data.pendingPayments),
                icon: "pending" as const,
                detail: "Created or in progress",
                detailLabel: "payments",
                valueClassName: "text-2xl",
              },
            ] as const;

            return (
              <div className="dashboard-overview-metrics grid gap-y-5 border-t pt-5 sm:grid-cols-2 xl:grid-cols-4">
                {metrics.map((metric) => {
                  const Icon = metricIcons[metric.icon];
                  return (
                    <div
                      key={metric.id}
                      className="dashboard-overview-metric relative flex min-w-0 flex-col gap-3 sm:px-4 sm:py-1 sm:first:pl-0 xl:border-l xl:first:border-l-0"
                    >
                      <div className="flex items-start gap-2">
                        <Icon className="size-5" />
                        <span className="text-sm font-medium tracking-tight">
                          {metric.label}
                        </span>
                      </div>
                      <div className="flex flex-col gap-2">
                        <p
                          className={cn(
                            "leading-tight font-medium",
                            metric.valueClassName,
                          )}
                        >
                          {metric.id === "fiat-balances"
                            ? formatAmountFromMinorUnits(metric.value, "MWK")
                            : metric.value}
                        </p>
                        <div className="flex items-center gap-1 text-xs">
                          <span>
                            <span className="font-medium">{metric.detail}</span>{" "}
                            <span className="text-muted-foreground">
                              {metric.detailLabel}
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          }}
        </ResourceBoundary>
      </section>

      <section className="flex flex-col gap-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-2">
            <h2 className="text-lg font-medium">Recent transactions</h2>
            <p className="text-sm text-muted-foreground">
              Payment activity for your merchant account
            </p>
          </div>
          <div className="flex w-full items-center justify-between md:w-auto md:justify-start md:gap-2">
            <DashboardLink
              href="/transactions"
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              View all
            </DashboardLink>
            <DropdownMenu>
              <DropdownMenuTrigger
                type="button"
                className={cn(
                  buttonVariants({
                    size: "sm",
                  }),
                )}
              >
                {statusFilter === "all" ? "Filter" : activeFilterLabel}
                <FadersHorizontalIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="tallie-dashboard w-48"
              >
                <DropdownMenuRadioGroup
                  value={statusFilter}
                  onValueChange={(value) => {
                    if (isTransactionStatusFilter(value)) {
                      setStatusFilter(value);
                    }
                  }}
                >
                  {transactionStatusFilters.map((filter) => (
                    <DropdownMenuRadioItem
                      key={filter.value}
                      value={filter.value}
                      className="gap-2 text-muted-foreground data-[state=checked]:font-medium data-[state=checked]:text-foreground"
                    >
                      {filter.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              size="sm"
              onClick={handleExport}
              disabled={transactions.status !== "success"}
            >
              Export
              <FileArrowUpIcon />
            </Button>
          </div>
        </div>

        <ResourceBoundary
          resource={transactions}
          errorTitle="Couldn't load transactions"
          loading={
            <div
              role="status"
              aria-live="polite"
              className="border bg-card px-4 py-8 text-center text-sm text-muted-foreground"
            >
              Loading transactions…
            </div>
          }
        >
          {(page) => {
            const normalizedSearch = searchQuery.trim().toLowerCase();
            const rows = [...page.data, ...additionalTransactions].filter(
              (row) => {
                if (!normalizedSearch) return true;
                return [
                  row.publicReference,
                  row.description,
                  row.merchantReference,
                  row.currency,
                  row.asset,
                  row.network,
                  row.amount,
                  row.amountTambala !== undefined
                    ? String(row.amountTambala)
                    : null,
                  statusConfig[row.status].label,
                ].some(
                  (value) =>
                    typeof value === "string" &&
                    value.toLowerCase().includes(normalizedSearch),
                );
              },
            );
            return (
              <>
                <div className="overflow-hidden border bg-card">
                  <Table
                    aria-label="Recent transactions"
                    className="min-w-[44rem]"
                  >
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className={cn(tableHeadClassName, "px-4")}>
                          Status
                        </TableHead>
                        <TableHead className={cn(tableHeadClassName, "px-0")}>
                          Payment reference
                        </TableHead>
                        <TableHead className={cn(tableHeadClassName, "px-0")}>
                          Details
                        </TableHead>
                        <TableHead className={cn(tableHeadClassName, "px-0")}>
                          Amount
                        </TableHead>
                        <TableHead className={cn(tableHeadClassName, "px-0")}>
                          Date
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.length === 0 ? (
                        <TableRow className="hover:bg-transparent">
                          <TableCell
                            colSpan={5}
                            className="h-24 px-4 text-center text-muted-foreground"
                          >
                            {searchQuery.trim()
                              ? "No payments match your search."
                              : "No payments found."}
                          </TableCell>
                        </TableRow>
                      ) : (
                        rows.map((row) => {
                          const status = statusConfig[row.status];
                          const StatusIcon = status.Icon;
                          return (
                            <TableRow
                              key={row.publicReference}
                              className="h-16"
                            >
                              <TableCell className="px-4 py-3">
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs font-medium",
                                    status.className,
                                  )}
                                >
                                  <StatusIcon
                                    className={cn(
                                      "size-3.5",
                                      row.status === "PROCESSING" &&
                                        "animate-spin",
                                    )}
                                  />
                                  {status.label}
                                </span>
                              </TableCell>
                              <TableCell className="px-0 py-3 font-medium tracking-tight">
                                <DashboardLink
                                  href={`/transactions/${encodeURIComponent(row.publicReference)}`}
                                  className="text-primary underline-offset-4 hover:underline"
                                >
                                  {row.publicReference}
                                </DashboardLink>
                              </TableCell>
                              <TableCell className="max-w-64 px-0 py-3">
                                <div className="flex flex-col gap-1">
                                  <span className="truncate">
                                    {row.description ||
                                      row.merchantReference ||
                                      "Payment"}
                                  </span>
                                  {row.description && row.merchantReference ? (
                                    <span className="truncate text-xs text-muted-foreground">
                                      {row.merchantReference}
                                    </span>
                                  ) : null}
                                </div>
                              </TableCell>
                              <TableCell className="whitespace-nowrap px-0 py-3 font-mono font-medium">
                                {formatPaymentAmount(row)}
                              </TableCell>
                              <TableCell className="whitespace-nowrap px-0 py-3 text-sm text-muted-foreground">
                                {formatDate(row.createdAt) ?? "—"}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
                {loadMoreError ? (
                  <p role="alert" className="text-sm text-destructive">
                    {loadMoreError}
                  </p>
                ) : null}
                {nextCursor ? (
                  <div className="flex justify-center">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isLoadingMore}
                      onClick={handleLoadMore}
                    >
                      {isLoadingMore ? "Loading…" : "Load more"}
                    </Button>
                  </div>
                ) : null}
              </>
            );
          }}
        </ResourceBoundary>
      </section>
      {isCreatePaymentOpen ? (
        <CreatePaymentDialog
          onOpenChange={setIsCreatePaymentOpen}
          onCreated={() => {
            setAdditionalTransactions([]);
            setNextCursor(null);
            overview.reload();
            transactions.reload();
          }}
        />
      ) : null}
    </div>
  );
}

function OverviewMetricsLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid gap-y-5 border-t pt-5 sm:grid-cols-2 xl:grid-cols-4"
    >
      <span className="sr-only">Loading overview metrics…</span>
      {Array.from({ length: 4 }, (_, index) => (
        <div
          key={index}
          className="flex flex-col gap-3 sm:px-4 sm:py-1 sm:first:pl-0"
        >
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-7 w-24" />
          <Skeleton className="h-4 w-32" />
        </div>
      ))}
    </div>
  );
}
