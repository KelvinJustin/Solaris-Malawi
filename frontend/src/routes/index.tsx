import { createFileRoute } from "@tanstack/react-router";
import logo from "@/assets/logo.png";
import Announcement5 from "@/components/ui/announcement-5";
import CTA1 from "@/components/ui/cta-1";
import Feature1 from "@/components/ui/feature-1";
import Feature3 from "@/components/ui/feature-3";
import Feature4 from "@/components/ui/feature-4";
import Feature7 from "@/components/ui/feature-7";
import FAQ1 from "@/components/ui/faq-1";
import { Footer1 } from "@/components/ui/footer-1";
import Hero70 from "@/components/originkit/hero-70";
import { SolarisWebsiteHeader } from "@/components/SolarisWebsiteHeader";
import LogoCarousel from "@/components/ui/logo-carousel";
import Stats1 from "@/components/ui/stats-1";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Home | Solaris" }] }),
  component: PublicHome,
});

function PublicHome() {
  return (
    <>
      <Announcement5 />
      <SolarisWebsiteHeader />
      <Hero70 />
      <LogoCarousel />
      <Feature4 />
      <Feature3 />
      <Stats1 />
      <Feature1 />
      <Feature7 />
      <FAQ1 />
      <CTA1 />
      <Footer1
        logo={<img src={logo} alt="" className="size-8 object-contain" />}
        brandName="Solaris"
        newsletterTitle="Stay in the loop"
        newsletterDescription="News about Solaris payment products, integrations, and payment rails."
        newsletterPlaceholder="Your email address"
        newsletterButtonText="Subscribe"
        linkGroups={[
          {
            title: "Platform",
            links: [
              { label: "Overview", href: "/platform" },
              { label: "Payment Processing", href: "/payments" },
              { label: "Hosted Checkout", href: "/checkout" },
              { label: "Payment Links", href: "/payment-links" },
              { label: "Pricing", href: "/pricing" },
            ],
          },
          {
            title: "Developers",
            links: [
              { label: "Documentation", href: "/platform" },
              { label: "API Reference", href: "/api-reference" },
              { label: "Integration Guides", href: "/integration-guides" },
              { label: "API Status", href: "/status" },
            ],
          },
          {
            title: "Company",
            links: [
              { label: "About Solaris", href: "/company" },
              { label: "Contact", href: "/contact" },
              { label: "Careers", href: "/careers" },
              { label: "Partners", href: "/partners" },
            ],
          },
          {
            title: "Resources & Support",
            links: [
              { label: "Help Centre", href: "/support" },
              { label: "FAQs", href: "/#faq" },
              { label: "Merchant Support", href: "/support" },
              { label: "Security", href: "/security" },
            ],
          },
        ]}
        copyright="© Solaris Malawi. All rights reserved."
      />
    </>
  );
}
