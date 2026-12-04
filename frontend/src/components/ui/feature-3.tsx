import SectionLabel from "@/components/ui/section-label";
import paymentInfrastructure from "@/assets/payment-infrastructure.jpg";
import "./feature-rows.css";

export default function Feature3() {
  return (
    <section className="feature-row feature-row--white">
      <div className="container mx-auto">
        <div className="flex flex-col-reverse gap-10 lg:flex-row lg:items-center">
          <img
            src={paymentInfrastructure}
            alt="Customer making a phone payment at a point-of-sale counter"
            loading="lazy"
            decoding="async"
            className="aspect-video w-full min-w-0 flex-1 rounded-md object-cover"
          />
          <div className="flex flex-1 flex-col gap-4 pl-0 lg:pl-20">
            <div>
              <SectionLabel>PAYMENT INFRASTRUCTURE</SectionLabel>
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="text-left text-xl tracking-tighter md:text-5xl lg:max-w-xl">
                One integration. Multiple ways to pay.
              </h2>
              <p className="max-w-xl text-left text-lg leading-relaxed tracking-tight text-muted-foreground lg:max-w-sm">
                Give your customers more flexibility at checkout. Solaris
                connects your business to supported payment channels through a
                unified integration, helping you accept payments without
                building and maintaining separate integrations for every
                provider.
              </p>
              <a
                href="/payments"
                className="group inline-flex w-fit items-center gap-1 text-sm font-bold text-[#e8560a] underline underline-offset-4 transition-colors hover:text-[#bd3f08]"
              >
                Explore payment methods
                <span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
