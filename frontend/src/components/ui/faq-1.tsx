import { ChevronDown } from "lucide-react";
import SectionLabel from "@/components/ui/section-label";
import "./faq-1.css";

const questions = [
  {
    question: "What is Solaris?",
    answer:
      "Solaris is a payment gateway that helps businesses accept and manage digital payments through a unified platform. It connects merchants to supported payment providers through a single integration.",
  },
  {
    question: "Which payment methods does Solaris support?",
    answer:
      "Solaris is designed to support multiple payment methods, including Airtel Money, TNM Mpamba, supported banking channels and cryptocurrency payments. Available methods depend on the merchant's enabled integrations.",
  },
  {
    question: "How do I start accepting payments?",
    answer:
      "Create a merchant account, complete the required verification process and configure your payment integration. You can then integrate using our APIs or use Solaris-hosted checkout to collect payments.",
  },
  {
    question: "Do I need technical knowledge to use Solaris?",
    answer:
      "Not necessarily. Merchants can use hosted checkout and payment links without building their own payment interface. Developers can also integrate directly using our APIs.",
  },
  {
    question: "How does payment confirmation work?",
    answer:
      "Solaris processes payment requests through the selected provider and updates the transaction as payment information becomes available. Merchants can track outcomes through transaction statuses in the dashboard or server-side API.",
  },
  {
    question: "How much does Solaris charge?",
    answer:
      "Fees depend on the payment method and applicable pricing arrangements. Contact our team or consult our pricing information for the latest applicable charges.",
  },
  {
    question: "Can I integrate Solaris into my existing website or application?",
    answer:
      "Yes. Solaris provides API-based integration, allowing businesses to incorporate payment functionality into existing websites, applications and platforms.",
  },
  {
    question: "Is Solaris secure?",
    answer:
      "Solaris is designed with security controls around merchant authentication, payment processing and transaction verification. Sensitive integration credentials should always be kept server-side and never exposed in public-facing applications.",
  },
  {
    question: "Can I monitor my payments?",
    answer:
      "Yes. Your merchant dashboard provides access to transaction activity and payment statuses, helping you keep track of collections from one place.",
  },
  {
    question: "What happens if a payment fails or remains pending?",
    answer:
      "Transactions may fail, remain pending or require further reconciliation depending on the provider's response. Solaris maintains transaction records and status updates so merchants can identify and investigate payment issues.",
  },
];

export default function FAQ1() {
  return (
    <section className="faq-1" id="faq">
      <div className="container mx-auto">
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="flex flex-col gap-10">
            <div className="flex flex-col gap-4">
              <SectionLabel>FREQUENTLY ASKED QUESTIONS</SectionLabel>
              <div className="flex flex-col gap-2">
                <h2 className="max-w-xl text-left text-3xl tracking-tighter md:text-5xl">
                  Got questions? We&apos;ve got answers.
                </h2>
                <p className="max-w-xl text-left text-lg leading-relaxed tracking-tight text-muted-foreground lg:max-w-lg">
                  Everything you need to know about accepting payments with
                  Solaris, integrating with your platform and managing your
                  transactions.
                </p>
              </div>
            </div>
          </div>
          <div className="faq-1__list">
            {questions.map(({ question, answer }) => (
              <details className="faq-1__item" key={question}>
                <summary className="faq-1__trigger">
                  <span>{question}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className="faq-1__icon h-4 w-4 shrink-0"
                  />
                </summary>
                <div className="faq-1__content">{answer}</div>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
