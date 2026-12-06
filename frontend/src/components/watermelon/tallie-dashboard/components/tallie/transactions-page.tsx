import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Search } from "lucide-react";
import { ResourceBoundary, Skeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiError, api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import {
  formatMerchantPaymentAmount,
  formatTransactionDate,
  formatTransactionStatus,
  type MerchantPaymentStatus,
  type MerchantTransactionDetails,
  type MerchantTransactionsPage,
} from "@/lib/merchant-transactions";
import { useAuth } from "@/lib/auth";
import { useResource } from "@/lib/use-resource";
import { DashboardLink, useDashboardNavigation } from "./navigation";

type PaymentTypeFilter = "all" | "MWK" | "CRYPTO";
type StatusFilter = "all" | MerchantPaymentStatus;

type TransactionFilters = {
  reference: string;
  status: StatusFilter;
  paymentType: PaymentTypeFilter;
  from: string;
  to: string;
};

const EMPTY_FILTERS: TransactionFilters = {
  reference: "",
  status: "all",
  paymentType: "all",
  from: "",
  to: "",
};

const STATUS_OPTIONS: MerchantPaymentStatus[] = [
  "CREATED",
  "PROCESSING",
  "SUCCEEDED",
  "FAILED",
  "PENDING_RECONCILIATION",
  "REVERSED",
];

const statusClassName: Record<MerchantPaymentStatus, string> = {
  CREATED: "bg-muted text-muted-foreground",
  PROCESSING: "bg-accent/15 text-accent-foreground",
  SUCCEEDED: "bg-success/10 text-success",
  FAILED: "bg-destructive/10 text-destructive",
  PENDING_RECONCILIATION: "bg-warning/15 text-warning-foreground",
  REVERSED: "bg-muted text-muted-foreground",
};

function getQuery(filters: TransactionFilters, cursor?: string) {
  const query = new URLSearchParams({ limit: "20" });
  if (filters.reference.trim()) query.set("reference", filters.reference.trim());
  if (filters.status !== "all") query.set("status", filters.status);
  if (filters.paymentType !== "all") {
    query.set("paymentMethod", filters.paymentType);
  }
  if (filters.from) {
    query.set("from", new Date(`${filters.from}T00:00:00.000Z`).toISOString());
  }
  if (filters.to) {
    query.set("to", new Date(`${filters.to}T23:59:59.999Z`).toISOString());
  }
  if (cursor) query.set("cursor", cursor);
  return query.toString();
}

function TransactionList() {
  const { expireSession } = useAuth();
  const { searchQuery } = useDashboardNavigation();
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [additional, setAdditional] = useState<
    MerchantTransactionsPage["data"]
  >([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [filterError, setFilterError] = useState<string | null>(null);
  const filterKey = JSON.stringify(filters);
  const activeFilterKey = useRef(filterKey);
  const transactions = useResource(
    () => api<MerchantTransactionsPage>(`/transactions?${getQuery(filters)}`),
    filterKey,
  );

  // Header search drives the reference filter so ⌘K works on this page too.
  useEffect(() => {
    const reference = searchQuery.trim();
    setDraft((current) =>
      current.reference === reference ? current : { ...current, reference },
    );
    setFilters((current) =>
      current.reference === reference ? current : { ...current, reference },
    );
  }, [searchQuery]);

  useEffect(() => {
    setAdditional([]);
    setLoadMoreError(null);
    setNextCursor(
      transactions.status === "success" ? transactions.data.nextCursor : null,
    );
  }, [filterKey, transactions]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setFilterError("The start date must be on or before the end date.");
      return;
    }
    setFilterError(null);
    const nextFilters = { ...draft, reference: draft.reference.trim() };
    activeFilterKey.current = JSON.stringify(nextFilters);
    setFilters(nextFilters);
  }

  async function loadMore() {
    if (
      transactions.status !== "success" ||
      !nextCursor ||
      isLoadingMore
    ) {
      return;
    }

    setIsLoadingMore(true);
    setLoadMoreError(null);
    const requestedFilterKey = filterKey;
    try {
      const page = await api<MerchantTransactionsPage>(
        `/transactions?${getQuery(filters, nextCursor)}`,
      );
      if (activeFilterKey.current === requestedFilterKey) {
        setAdditional((current) => [...current, ...page.data]);
        setNextCursor(page.nextCursor);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
      } else if (activeFilterKey.current === requestedFilterKey) {
        setLoadMoreError(
          error instanceof Error
            ? error.message
            : "Couldn't load more transactions. Please try again.",
        );
      }
    } finally {
      setIsLoadingMore(false);
    }
  }

  const rows =
    transactions.status === "success"
      ? [...transactions.data.data, ...additional]
      : [];

  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={applyFilters}
        className="grid gap-4 border bg-card px-4 py-4 sm:grid-cols-2 sm:px-5 sm:py-5 xl:grid-cols-4"
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium xl:col-span-2">
          Transaction or merchant reference
          <Input
            value={draft.reference}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                reference: event.currentTarget.value,
              }))
            }
            placeholder="Search by reference"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Status
          <select
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            value={draft.status}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                status: event.currentTarget.value as StatusFilter,
              }))
            }
          >
            <option value="all">All statuses</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {formatTransactionStatus(status)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Payment type
          <select
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            value={draft.paymentType}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                paymentType: event.currentTarget.value as PaymentTypeFilter,
              }))
            }
          >
            <option value="all">All types</option>
            <option value="MWK">MWK</option>
            <option value="CRYPTO">Crypto</option>
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3 sm:col-span-2 xl:col-span-4 xl:grid-cols-[1fr_1fr_auto]">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            From
            <Input
              type="date"
              value={draft.from}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  from: event.currentTarget.value,
                }))
              }
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            To
            <Input
              type="date"
              value={draft.to}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  to: event.currentTarget.value,
                }))
              }
            />
          </label>
          <Button type="submit" size="sm" className="self-end">
            <Search />
            Apply filters
          </Button>
        </div>
        {filterError ? (
          <p role="alert" className="text-sm text-destructive sm:col-span-2">
            {filterError}
          </p>
        ) : null}
      </form>

      <ResourceBoundary
        resource={transactions}
        errorTitle="Couldn't load transactions"
        loading={
          <div role="status" aria-live="polite" className="space-y-3 border bg-card px-4 py-5 sm:px-5">
            <span className="sr-only">Loading transactions…</span>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        }
        isEmpty={(page) => page.data.length === 0 && additional.length === 0}
        empty={
          <div className="border bg-card px-4 py-8 text-center sm:px-5">
            <p className="font-medium">No transactions found</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Try different filters or create a payment link.
            </p>
            <DashboardLink
              href="/payment-links"
              className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Create a payment link
            </DashboardLink>
          </div>
        }
      >
        {(page) => (
          <>
            <div className="overflow-auto border bg-card px-4 sm:px-5">
              <Table aria-label="Transactions" className="min-w-[48rem]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="h-11">Status</TableHead>
                    <TableHead className="h-11">Payment reference</TableHead>
                    <TableHead className="h-11">Details</TableHead>
                    <TableHead className="h-11">Amount</TableHead>
                    <TableHead className="h-11">Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.publicReference}>
                      <TableCell>
                        <span
                          className={`inline-flex whitespace-nowrap px-2.5 py-1 text-xs font-medium ${statusClassName[row.status]}`}
                        >
                          {formatTransactionStatus(row.status)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <DashboardLink
                          href={`/transactions/${encodeURIComponent(row.publicReference)}`}
                          className="font-medium text-primary underline-offset-4 hover:underline"
                        >
                          {row.publicReference}
                        </DashboardLink>
                      </TableCell>
                      <TableCell className="max-w-56">
                        <div className="flex flex-col">
                          <span className="truncate">
                            {row.description || "Payment"}
                          </span>
                          {row.merchantReference ? (
                            <span className="truncate text-xs text-muted-foreground">
                              {row.merchantReference}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-sm">
                        {formatMerchantPaymentAmount(row)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {formatDate(row.createdAt) ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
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
                  type="button"
                  variant="outline"
                  disabled={isLoadingMore}
                  onClick={() => void loadMore()}
                >
                  {isLoadingMore ? "Loading…" : "Load more"}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </ResourceBoundary>
    </div>
  );
}

export function TransactionsPage() {
  const { pathname } = useDashboardNavigation();
  const reference = pathname.startsWith("/transactions/")
    ? decodeURIComponent(pathname.slice("/transactions/".length))
    : null;

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
      <header className="flex flex-col gap-2">
        <DashboardLink
          href="/"
          className="flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Dashboard
        </DashboardLink>
        <h1 className="text-2xl font-semibold tracking-tight">
          {reference ? "Transaction details" : "Transactions"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {reference
            ? "Payment information returned by Solaris."
            : "Search and review payments processed through Solaris."}
        </p>
      </header>
      {reference ? (
        <TransactionDetails reference={reference} />
      ) : (
        <TransactionList />
      )}
    </div>
  );
}

function TransactionDetails({ reference }: { reference: string }) {
  const transaction = useResource(
    () =>
      api<MerchantTransactionDetails>(
        `/transactions/${encodeURIComponent(reference)}`,
      ),
    reference,
  );

  return (
    <ResourceBoundary
      resource={transaction}
      errorTitle="Couldn't load transaction"
      loading={
        <div role="status" aria-live="polite" className="space-y-3">
          <span className="sr-only">Loading transaction…</span>
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-32 w-full" />
        </div>
      }
    >
      {(data) => (
        <div className="flex flex-col gap-6">
          <section className="border bg-card px-4 py-4 sm:px-5 sm:py-5">
            <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2 className="break-all font-semibold">{data.publicReference}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {data.description || "Payment"}
                </p>
              </div>
              <span
                className={`w-fit px-2.5 py-1 text-xs font-medium ${statusClassName[data.status]}`}
              >
                {formatTransactionStatus(data.status)}
              </span>
            </div>
            <dl className="grid gap-x-6 gap-y-5 pt-4 sm:grid-cols-2 lg:grid-cols-3">
              <TransactionDetail label="Amount" value={formatMerchantPaymentAmount(data)} />
              <TransactionDetail
                label="Payment type"
                value={"asset" in data ? "Cryptocurrency" : data.currency}
              />
              <TransactionDetail
                label="Provider"
                value={data.provider ? formatTransactionStatus(data.provider) : "Not assigned"}
              />
              <TransactionDetail
                label="Merchant reference"
                value={data.merchantReference || "Not provided"}
              />
              <TransactionDetail
                label="Created"
                value={formatTransactionDate(data.createdAt)}
              />
              <TransactionDetail
                label="Processed"
                value={formatTransactionDate(data.processedAt)}
              />
              {"asset" in data ? (
                <>
                  <TransactionDetail label="Asset" value={data.asset} />
                  <TransactionDetail
                    label="Network"
                    value={data.network || "Native"}
                  />
                </>
              ) : null}
            </dl>
          </section>
          <p className="text-xs text-muted-foreground">
            Customer, fee, provider-event, and webhook details are not returned
            by the current transaction endpoint.
          </p>
        </div>
      )}
    </ResourceBoundary>
  );
}

function TransactionDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium">{value}</dd>
    </div>
  );
}
