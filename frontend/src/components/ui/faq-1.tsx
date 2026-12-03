import { ChevronDown } from "lucide-react";
import SectionLabel from "@/components/ui/section-label";
import "./faq-1.css";

const questions = Array.from({ length: 8 }, (_, index) => index);

export default function FAQ1() {
  return (
    <section className="faq-1" id="faq">
      <div className="container mx-auto">
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="flex flex-col gap-10">
            <div className="flex flex-col gap-4">
              <SectionLabel>FAQ</SectionLabel>
              <div className="flex flex-col gap-2">
                <h2 className="max-w-xl text-left text-3xl tracking-tighter md:text-5xl">
                  This is the start of something new
                </h2>
                <p className="max-w-xl text-left text-lg leading-relaxed tracking-tight text-muted-foreground lg:max-w-lg">
                  Managing a small business today is already tough. Avoid
                  further complications by ditching outdated, tedious trade
                  methods. Our goal is to streamline SMB trade, making it easier
                  and faster than ever.
                </p>
              </div>
            </div>
          </div>
          <div className="faq-1__list">
            {questions.map((index) => (
              <details className="faq-1__item" key={index}>
                <summary className="faq-1__trigger">
                  <span>This is the start of something new</span>
                  <ChevronDown
                    aria-hidden="true"
                    className="faq-1__icon h-4 w-4 shrink-0"
                  />
                </summary>
                <div className="faq-1__content">
                  Managing a small business today is already tough. Avoid
                  further complications by ditching outdated, tedious trade
                  methods. Our goal is to streamline SMB trade, making it easier
                  and faster than ever.
                </div>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
