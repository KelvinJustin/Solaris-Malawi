import { Check } from "lucide-react";
import SectionLabel from "@/components/ui/section-label";
import "./feature-1.css";

const features = [
  {
    title: "Easy to use",
    description: "We've made it easy to use and understand.",
  },
  {
    title: "Fast and reliable",
    description: "We've made it fast and reliable.",
  },
  {
    title: "Beautiful and modern",
    description: "We've made it beautiful and modern.",
  },
];

export default function Feature1() {
  return (
    <section className="feature-1">
      <div className="container mx-auto">
        <div className="grid grid-cols-1 items-center gap-8 rounded-lg border bg-white p-8 lg:grid-cols-2">
          <div className="flex flex-col gap-10">
            <div className="flex flex-col gap-4">
              <div>
                <SectionLabel>Platform</SectionLabel>
              </div>
              <div className="flex flex-col gap-2">
                <h2 className="max-w-xl text-left text-3xl tracking-tighter lg:text-5xl">
                  Something new!
                </h2>
                <p className="max-w-xl text-left text-lg leading-relaxed tracking-tight text-muted-foreground">
                  Managing a small business today is already tough.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-3 lg:grid-cols-1 lg:pl-6">
              {features.map(({ title, description }) => (
                <div className="flex items-start gap-6" key={title}>
                  <Check
                    aria-hidden="true"
                    className="mt-2 h-4 w-4 shrink-0 text-primary"
                  />
                  <div className="flex flex-col gap-1">
                    <p>{title}</p>
                    <p className="text-sm text-muted-foreground">{description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="aspect-video w-full max-w-[480px] justify-self-center rounded-md bg-muted"
          />
        </div>
      </div>
    </section>
  );
}
