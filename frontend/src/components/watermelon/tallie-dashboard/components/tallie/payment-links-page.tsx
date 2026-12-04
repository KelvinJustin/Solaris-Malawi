import { useState } from "react";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreatePaymentDialog } from "./create-payment-dialog";

export function PaymentLinksPage() {
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
      <header>
        <p className="text-sm font-medium text-primary">Collect payments</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Payment links
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Create a secure hosted checkout link to share with a customer. The
          link expiry is set by Solaris and shown after creation.
        </p>
      </header>

      <section className="flex flex-col items-start gap-4 border bg-card px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <h2 className="font-semibold">Create a checkout link</h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Set an amount and description. Your customer completes payment on
            Solaris-hosted checkout.
          </p>
        </div>
        <Button type="button" onClick={() => setIsCreateOpen(true)}>
          <Link2 />
          Create payment link
        </Button>
      </section>

      <p className="text-xs text-muted-foreground">
        The current API creates checkout links but does not provide a separate
        link-history, disable, or expiry-management endpoint.
      </p>

      {isCreateOpen ? (
        <CreatePaymentDialog
          onOpenChange={setIsCreateOpen}
        />
      ) : null}
    </div>
  );
}
