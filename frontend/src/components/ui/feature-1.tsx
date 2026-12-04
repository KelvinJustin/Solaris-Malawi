import { Check } from "lucide-react";
import SectionLabel from "@/components/ui/section-label";
import "./feature-1.css";

const features = [
  {
    title: "Unified payment integration",
    description:
      "Connect to multiple payment providers through a single gateway, reducing the complexity of managing individual integrations.",
  },
  {
    title: "Multiple payment channels",
    description:
      "Give customers more ways to pay through supported digital payment methods and providers.",
  },
  {
    title: "Developer-friendly APIs",
    description:
      "Integrate payment functionality into your applications using straightforward APIs and comprehensive documentation.",
  },
];

export default function Feature1() {
  return (
    <section className="feature-1">
      <div className="container mx-auto">
        <div className="grid grid-cols-1 items-center gap-8 rounded-lg border bg-white p-8 lg:grid-cols-2">
          <div className="flex flex-col gap-4">
            <div>
              <SectionLabel>FEATURES</SectionLabel>
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="max-w-xl text-left text-3xl tracking-tighter lg:text-5xl">
                Everything you need to accept digital payments.
              </h2>
              <p className="max-w-xl text-left text-lg leading-relaxed tracking-tight text-muted-foreground">
                From seamless integrations to streamlined payment processing,
                Solaris provides the tools and infrastructure businesses need
                to accept payments across multiple channels.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 items-start gap-6 lg:pl-6">
            {features.map(({ title, description }) => (
              <div className="flex items-start gap-6" key={title}>
                <Check
                  aria-hidden="true"
                  className="mt-2 h-4 w-4 shrink-0 text-primary"
                />
                <div className="flex flex-col gap-1">
                  <h3 className="font-semibold">{title}</h3>
                  <p className="text-sm text-muted-foreground">{description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
