import React from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export interface FooterLink {
  label: string;
  href: string;
}

export interface FooterLinkGroup {
  title: string;
  links: FooterLink[];
}

export interface Footer1Props {
  logo: React.ReactNode;
  brandName: string;
  newsletterTitle: string;
  newsletterDescription: string;
  newsletterPlaceholder?: string;
  newsletterButtonText?: string;
  linkGroups: FooterLinkGroup[];
  copyright: string;
}

export function Footer1({
  logo,
  brandName,
  newsletterTitle,
  newsletterDescription,
  newsletterPlaceholder = "Enter your email",
  newsletterButtonText = "Subscribe",
  linkGroups,
  copyright,
}: Footer1Props) {
  return (
    <footer className="w-full bg-foreground px-5 pt-16 pb-8 text-background sm:px-8 sm:pb-10 lg:pt-24 lg:pb-12">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_2fr] lg:gap-16">
          <div className="space-y-8">
            <div className="flex items-center gap-2">
              <div>{logo}</div>
              <span className="text-xl font-semibold text-background">{brandName}</span>
            </div>

            <div className="space-y-4">
              <h3 className="font-medium text-background">{newsletterTitle}</h3>
              <form
                className="relative flex max-w-sm items-center"
                onSubmit={(e) => e.preventDefault()}
              >
                <Input
                  type="email"
                  placeholder={newsletterPlaceholder}
                  className="w-full rounded-md border border-background/20 bg-background/10 py-6 pl-4 pr-32 text-background shadow-none outline-none placeholder:text-background/50 focus-visible:border-[#e8560a] focus-visible:ring-1 focus-visible:ring-[#e8560a]"
                />
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  className="absolute right-1.5 bg-white text-neutral-950 hover:bg-[#e8560a] hover:text-neutral-950 focus-visible:ring-[#e8560a]"
                >
                  {newsletterButtonText}
                </Button>
              </form>
              <p className="max-w-sm text-xs leading-relaxed text-background/70">
                {newsletterDescription}
              </p>
            </div>
          </div>

          <nav
            aria-label="Footer navigation"
            className="grid grid-cols-2 content-start gap-x-6 gap-y-10 sm:gap-x-10 lg:grid-cols-4"
          >
            {linkGroups.map((group) => (
              <div key={group.title} className="space-y-5">
                <h4 className="text-sm font-medium text-background">
                  {group.title}
                </h4>
                <ul className="space-y-4">
                  {group.links.map((link) => (
                    <li key={link.label}>
                      <a
                        href={link.href}
                        className="text-sm text-background/70 transition-colors hover:text-background"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-14 flex items-center justify-center border-t border-background/20 pt-6">
          <p className="text-center text-xs text-background/60">
            {copyright}
          </p>
        </div>
      </div>
    </footer>
  );
}
