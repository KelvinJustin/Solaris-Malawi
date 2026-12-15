import { MoveRight, PhoneCall } from "lucide-react";
import { Button } from "@/components/ui/button";
import SectionLabel from "@/components/ui/section-label";

export default function CTA1() {
  return (
    <section className="relative isolate w-full overflow-hidden border-b border-foreground/10 bg-background">
      <div
        aria-hidden="true"
        className="absolute inset-0 z-0 bg-transparent [background-image:radial-gradient(circle_at_1px_1px,rgba(0,0,0,0.15)_1px,transparent_0)] [background-size:20px_20px] [mask-image:linear-gradient(to_bottom,black_60%,transparent)] dark:[background-image:radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.1)_1px,transparent_0)]"
      />
      <div className="relative z-10 mx-auto flex w-full max-w-3xl flex-col items-center gap-8 px-6 py-12 text-center sm:px-16 lg:py-24">
        <div>
          <SectionLabel>Ready to get started?</SectionLabel>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="max-w-xl text-3xl tracking-tighter md:text-5xl">
            Payments, without the complexity.
          </h2>
          <p className="max-w-xl text-lg leading-relaxed tracking-tight text-muted-foreground">
            Connect your business to a unified payment infrastructure.
            Integrate once, access multiple payment channels, and manage your
            transactions through one reliable gateway.
          </p>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row">
          <Button asChild className="gap-4 hover:bg-[#e8560a] hover:text-neutral-950 focus-visible:ring-[#e8560a]">
            <a href="/register">
              Get started <MoveRight aria-hidden="true" className="h-4 w-4" />
            </a>
          </Button>
          <Button asChild variant="outline" className="gap-4 hover:bg-[#e8560a] hover:text-neutral-950 focus-visible:ring-[#e8560a]">
            <a href="/contact">
              Talk to our team <PhoneCall aria-hidden="true" className="h-4 w-4" />
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
}
