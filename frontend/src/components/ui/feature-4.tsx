import SectionLabel from "@/components/ui/section-label";
import "./feature-rows.css";

export default function Feature4() {
  return (
    <section className="feature-row feature-row--cream feature-row--plain">
      <div className="container mx-auto">
        <div className="flex flex-col gap-10 lg:flex-row lg:items-center">
          <div className="flex flex-1 flex-col gap-4">
            <div>
              <SectionLabel>Platform</SectionLabel>
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="text-left text-xl tracking-tighter md:text-5xl lg:max-w-xl">
                This is the start of something new
              </h2>
              <p className="max-w-xl text-left text-lg leading-relaxed tracking-tight text-muted-foreground lg:max-w-sm">
                Managing a small business today is already tough. Avoid further
                complications by ditching outdated, tedious trade methods. Our
                goal is to streamline SMB trade, making it easier and faster
                than ever.
              </p>
            </div>
          </div>
          <div
            aria-hidden="true"
            className="aspect-video w-full flex-1 rounded-md bg-muted"
          />
        </div>
      </div>
    </section>
  );
}
