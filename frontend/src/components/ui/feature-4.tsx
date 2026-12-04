import SectionLabel from "@/components/ui/section-label";
import platformAnalytics from "@/assets/platform-analytics.jpg";
import "./feature-rows.css";

export default function Feature4() {
  return (
    <section className="feature-row feature-row--cream feature-row--plain">
      <div className="container mx-auto">
        <div className="flex flex-col gap-10 lg:flex-row lg:items-center">
          <div className="flex flex-1 flex-col gap-4">
            <div>
              <SectionLabel>THE SOLARIS GATEWAY</SectionLabel>
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="text-left text-xl tracking-tighter md:text-5xl lg:max-w-xl">
                A simpler way to accept digital payments.
              </h2>
              <p className="max-w-xl text-left text-lg leading-relaxed tracking-tight text-muted-foreground">
                Solaris brings payment acceptance together in one place,
                connecting businesses to multiple payment providers through a
                single gateway. We make it easier for merchants to accept
                digital payments without navigating the complexity of
                individual provider integrations.
              </p>
              <a
                href="/platform"
                className="group inline-flex w-fit items-center gap-1 text-sm font-bold text-[#e8560a] underline underline-offset-4 transition-colors hover:text-[#bd3f08]"
              >
                Discover Solaris
                <span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
          <img
            src={platformAnalytics}
            alt="Payment analytics dashboard displayed on a laptop"
            loading="lazy"
            decoding="async"
            className="aspect-video w-full min-w-0 flex-1 rounded-md object-cover"
          />
        </div>
      </div>
    </section>
  );
}
