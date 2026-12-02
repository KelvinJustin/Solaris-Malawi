import { createFileRoute } from "@tanstack/react-router";
import { HostedCheckout } from "@/components/HostedCheckout";

export const Route = createFileRoute("/checkout/$token")({
  head: () => ({ meta: [{ title: "Checkout — Solaris Malawi" }] }),
  component: CheckoutRoute,
});

function CheckoutRoute() {
  const { token } = Route.useParams();
  return <HostedCheckout token={token} />;
}
