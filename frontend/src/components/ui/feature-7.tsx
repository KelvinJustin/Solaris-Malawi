import {
  ArrowLeftRight,
  ChartNoAxesCombined,
  Code2,
  CreditCard,
  Link2,
  ListChecks,
  Settings2,
  Smartphone,
} from "lucide-react";
import SectionLabel from "@/components/ui/section-label";
import "./feature-rows.css";

const platformFeatures = [
  {
    title: "One integration. Multiple payment rails.",
    description:
      "Connect to mobile money, banking and digital payment providers through a single integration. No need to build and maintain separate connections.",
    Icon: Link2,
  },
  {
    title: "Payments, your way.",
    description:
      "Give customers a familiar way to pay, whether through Airtel Money, TNM Mpamba, bank-supported payment methods or cryptocurrency.",
    Icon: CreditCard,
  },
  {
    title: "A checkout that just works.",
    description:
      "A hosted payment experience that takes customers from payment initiation to completion without requiring merchants to build their own payment infrastructure.",
    Icon: Smartphone,
  },
  {
    title: "Built for your business.",
    description:
      "Integrate Solaris into your existing website, application or platform using straightforward APIs. Keep your own customer experience while Solaris handles the payment infrastructure.",
    Icon: Code2,
  },
  {
    title: "Every transaction, accounted for.",
    description:
      "Track payment attempts, monitor transaction statuses and maintain a clear record of payment activity from a central dashboard.",
    Icon: ListChecks,
  },
  {
    title: "Know what's happening.",
    description:
      "Get a clearer view of your payment activity, transaction volumes and collection performance without piecing information together from different providers.",
    Icon: ChartNoAxesCombined,
  },
  {
    title: "Designed around merchants.",
    description:
      "Manage your business profile, integration credentials and payment settings from one place, with tools designed to support your day-to-day operations.",
    Icon: Settings2,
  },
  {
    title: "From initiation to confirmation.",
    description:
      "Payments move through a structured processing lifecycle, with provider responses, transaction updates and payment confirmations handled by Solaris.",
    Icon: ArrowLeftRight,
  },
];

export default function Feature7() {
  return (
    <section className="feature-row feature-row--cream">
      <div className="container mx-auto">
        <div className="flex flex-col gap-10">
          <div className="flex flex-col items-start gap-4">
            <SectionLabel>PLATFORM</SectionLabel>
            <div className="flex flex-col gap-2">
              <h2 className="max-w-3xl text-left text-3xl font-bold tracking-tighter md:text-5xl">
                Everything you need to{" "}
                <span className="text-[#e8560a]">move money.</span>
              </h2>
              <p className="max-w-3xl text-left text-lg leading-relaxed tracking-tight text-muted-foreground">
                Payments shouldn&apos;t be complicated. Solaris brings payment
                collection, processing and transaction management together in
                one platform, giving businesses a simpler way to accept and
                manage payments.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {platformFeatures.map(({ title, description, Icon }, index) => (
              <article
                className={`flex min-h-64 flex-col justify-between rounded-md border border-black/5 bg-muted p-6 ${
                  index === 0
                    ? "lg:col-span-2 lg:row-span-2 lg:min-h-[33rem]"
                    : index === platformFeatures.length - 1
                      ? "min-h-64 lg:col-span-2"
                      : ""
                }`}
                key={title}
              >
                <Icon
                  aria-hidden="true"
                  className="h-8 w-8 stroke-[1.6] text-[#e8560a]"
                />
                <div className="flex flex-col gap-2">
                  <h3 className="text-lg font-semibold tracking-tight">
                    {title}
                  </h3>
                  <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
                    {description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
