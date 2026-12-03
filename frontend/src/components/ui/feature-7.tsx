import { User } from "lucide-react";
import SectionLabel from "@/components/ui/section-label";
import "./feature-rows.css";

export default function Feature7() {
  return (
    <section className="feature-row feature-row--cream">
      <div className="container mx-auto">
        <div className="flex flex-col gap-10">
          <div className="flex flex-col items-start gap-4">
            <div>
              <SectionLabel>Platform</SectionLabel>
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="max-w-xl text-left text-3xl tracking-tighter md:text-5xl">
                Something new!
              </h2>
              <p className="max-w-xl text-left text-lg leading-relaxed tracking-tight text-muted-foreground lg:max-w-lg">
                Managing a small business today is already tough.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, index) => (
              <article
                className={`flex aspect-square h-full w-full flex-col justify-between rounded-md bg-muted p-6 ${
                  index === 0
                    ? "lg:col-span-2 lg:row-span-2"
                    : index === 7
                      ? "min-h-60 lg:col-span-2 lg:aspect-auto"
                      : ""
                }`}
                key={index}
              >
                <User aria-hidden="true" className="h-8 w-8 stroke-1" />
                <div className="flex flex-col">
                  <h3 className="text-xl tracking-tight">Pay supplier invoices</h3>
                  <p className="max-w-xs text-base text-muted-foreground">
                    Our goal is to streamline SMB trade, making it easier and
                    faster than ever.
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
