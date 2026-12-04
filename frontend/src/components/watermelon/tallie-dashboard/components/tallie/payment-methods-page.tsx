import { ResourceBoundary, Skeleton } from "@/components/states";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

type CryptoPaymentOption = {
  currency: string;
  asset: string;
  network: string | null;
};

type PaymentOptionsResponse = {
  crypto: CryptoPaymentOption[];
};

export function PaymentMethodsPage() {
  const options = useResource(() =>
    api<PaymentOptionsResponse>("/transactions/payment-options"),
  );

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
      <header>
        <p className="text-sm font-medium text-primary">Collect payments</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Payment methods
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Payment options returned by the Solaris merchant API. Provider
          credentials are managed by Solaris.
        </p>
      </header>

      <section className="border bg-card px-4 py-4 sm:px-5 sm:py-5">
        <h2 className="font-semibold">Cryptocurrency</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Supported asset and network pairs configured by the current API.
        </p>
        <ResourceBoundary
          resource={options}
          errorTitle="Couldn't load payment methods"
          loading={
            <div role="status" aria-live="polite" className="mt-5 space-y-3">
              <span className="sr-only">Loading payment methods…</span>
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          }
          isEmpty={(data) => data.crypto.length === 0}
          empty={
            <p className="mt-4 border-y py-5 text-sm text-muted-foreground">
              No cryptocurrency options are returned by the API.
            </p>
          }
        >
          {(data) => (
            <div className="mt-4 overflow-auto border-y">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <caption className="sr-only">
                  Configured cryptocurrency options
                </caption>
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th scope="col" className="py-3 pr-4 font-medium">
                      Asset
                    </th>
                    <th scope="col" className="py-3 pr-4 font-medium">
                      Network
                    </th>
                    <th scope="col" className="py-3 font-medium">
                      API currency code
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.crypto.map((option) => (
                    <tr key={option.currency}>
                      <td className="py-3 pr-4 font-medium">{option.asset}</td>
                      <td className="py-3 pr-4">
                        {option.network || "Native"}
                      </td>
                      <td className="py-3 font-mono text-xs text-muted-foreground">
                        {option.currency}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ResourceBoundary>
      </section>

      <p className="text-xs text-muted-foreground">
        The endpoint returns configured crypto options only. It does not expose
        merchant-specific availability for other payment methods.
      </p>
    </div>
  );
}
