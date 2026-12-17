import { useEffect, useRef, useState } from "react";
import HSCollapse from "@preline/collapse/non-auto";
import HSDropdown from "@preline/dropdown/non-auto";
import {
  BookOpen,
  ChevronDown,
  CircleDollarSign,
  Code2,
  CreditCard,
} from "lucide-react";
import logo from "@/assets/logo.png";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import "./SolarisWebsiteHeader.css";

type DropdownItem = {
  label: string;
  href: string;
  description?: string;
};

type NavigationDropdownProps = {
  id: string;
  label: string;
  icon: typeof CreditCard;
  items: DropdownItem[];
  menuWidth: string;
};

const products: DropdownItem[] = [
  {
    label: "Payment Gateway",
    description: "Accept digital payments through one integration.",
    href: "/payments",
  },
  {
    label: "Hosted Checkout",
    description: "Ready-made checkout for your customers.",
    href: "/checkout",
  },
  {
    label: "Payment Methods",
    description: "Explore supported payment options.",
    href: "/payments",
  },
];

const developers: DropdownItem[] = [
  { label: "Documentation", href: "/platform" },
  { label: "API Reference", href: "/api-reference" },
  { label: "Integration Guides", href: "/integration-guides" },
  { label: "API Status", href: "/status" },
];

const resources: DropdownItem[] = [
  { label: "Frequently Asked Questions", href: "/#faq" },
  { label: "Contact Us", href: "/contact" },
  { label: "About Solaris", href: "/company" },
];

const dropdownLinkClass =
  "flex rounded-[5px] px-3 py-2 text-sm text-popover-foreground transition-[color,transform] hover:translate-x-1 hover:bg-transparent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function NavigationDropdown({
  id,
  label,
  icon: Icon,
  items,
  menuWidth,
}: NavigationDropdownProps) {
  const triggerId = `hs-header-${id}-trigger`;
  const menuId = `hs-header-${id}-menu`;

  return (
    <div className="hs-dropdown relative [--strategy:static] [--adaptive:none] [--is-collapse:true] md:[--strategy:fixed] md:[--adaptive:adaptive] md:[--is-collapse:false]">
      <button
        id={triggerId}
        type="button"
        aria-haspopup="menu"
        aria-expanded="false"
        aria-controls={menuId}
        aria-label={label}
        className="hs-dropdown-toggle ui-button flex w-full items-center p-2 text-sm text-foreground transition-[color,transform] hover:translate-x-1 hover:bg-transparent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hs-dropdown-open:text-primary"
      >
        <Icon
          aria-hidden="true"
          className="me-3 block size-4 shrink-0 md:me-2 md:hidden"
        />
        {label}
        <ChevronDown
          aria-hidden="true"
          className="ms-auto size-4 shrink-0 transition-transform duration-300 hs-dropdown-open:-rotate-180 md:ms-1 md:hs-dropdown-open:rotate-0"
        />
      </button>

      <div
        id={menuId}
        role="menu"
        aria-orientation="vertical"
        aria-labelledby={triggerId}
        className={cn(
          "hs-dropdown-menu relative top-full z-10 hidden w-full ps-7 opacity-0 transition-[opacity,margin] duration-[0.1ms] before:absolute before:-top-4 before:inset-s-0 before:h-5 before:w-full after:absolute after:top-1 after:inset-s-4.5 after:h-[calc(100%-4px)] after:border-s after:border-border md:ps-0 md:rounded-lg md:border md:border-border md:bg-popover md:p-1 md:shadow-md md:after:hidden md:duration-150",
          menuWidth,
        )}
      >
        <div className="space-y-0.5 py-1 md:py-0">
          {items.map((item) => (
            <a
              key={item.label}
              href={item.href}
              role="menuitem"
              className={cn(
                dropdownLinkClass,
                "group",
                item.description && "flex-col items-start gap-1.5 px-3 py-2.5",
              )}
            >
              <span
                className={cn(
                  item.description &&
                    "font-medium text-foreground transition-colors group-hover:text-primary group-focus-visible:text-primary",
                )}
              >
                {item.label}
              </span>
              {item.description ? (
                <span className="text-xs leading-relaxed text-muted-foreground">
                  {item.description}
                </span>
              ) : null}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SolarisWebsiteHeader() {
  const headerRef = useRef<HTMLElement>(null);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const updateScrollState = () => setIsScrolled(window.scrollY > 0);
    updateScrollState();
    window.addEventListener("scroll", updateScrollState, { passive: true });

    return () => window.removeEventListener("scroll", updateScrollState);
  }, []);

  useEffect(() => {
    HSCollapse.autoInit();
    HSDropdown.autoInit();

    return () => {
      const header = headerRef.current;
      if (!header) return;

      header.querySelectorAll<HTMLElement>(".hs-dropdown").forEach((element) => {
        HSDropdown.getInstance(element, true)?.destroy();
      });

      const collapseToggle =
        header.querySelector<HTMLElement>(".hs-collapse-toggle");
      if (collapseToggle) {
        HSCollapse.getInstance(collapseToggle, true)?.destroy();
      }
    };
  }, []);

  return (
    <header
      ref={headerRef}
      className={cn(
        "solaris-site-header sticky top-0 z-50 -mb-[53px] flex w-full flex-wrap border-b transition-all duration-200 md:-mb-[49px] md:flex-nowrap md:justify-start",
        isScrolled
          ? "border-border bg-card/95 shadow-sm backdrop-blur-md"
          : "border-transparent bg-transparent shadow-none",
      )}
    >
      <nav
        aria-label="Main"
        className="relative mx-auto w-full max-w-[1360px] px-4 py-2 sm:px-6 md:flex md:items-center md:justify-between md:gap-3 lg:px-8"
      >
        <div className="flex items-center justify-between gap-x-1">
          <a
            href="/"
            aria-label="Solaris home"
            aria-current="page"
            className="inline-flex flex-none items-center gap-2 focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img src={logo} alt="" className="h-8 w-auto object-contain" />
            <span className="text-lg font-semibold tracking-tight text-foreground">
              Solaris
            </span>
          </a>

          <button
            type="button"
            id="hs-header-base-collapse"
            aria-expanded="false"
            aria-controls="hs-header-base"
            aria-label="Toggle navigation"
            data-hs-collapse="#hs-header-base"
            className="hs-collapse-toggle ui-button solaris-hamburger flex size-9 items-center justify-center bg-transparent text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:hidden"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 32 32"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                className="solaris-hamburger__line solaris-hamburger__line-top-bottom"
                d="M27 10 13 10C10.8 10 9 8.2 9 6 9 3.5 10.8 2 13 2 15.2 2 17 3.8 17 6L17 26C17 28.2 18.8 30 21 30 23.2 30 25 28.2 25 26 25 23.8 23.2 22 21 22L7 22"
              />
              <path className="solaris-hamburger__line" d="M7 16 27 16" />
            </svg>
            <span className="sr-only">Toggle navigation</span>
          </button>
        </div>

        <div
          id="hs-header-base"
          role="region"
          aria-labelledby="hs-header-base-collapse"
          className={cn(
            "hs-collapse hidden max-h-[75vh] w-full basis-full grow overflow-hidden overflow-y-auto transition-[height] duration-300 md:block md:bg-transparent",
            isScrolled ? "bg-card" : "bg-background",
          )}
        >
          <div className="flex flex-col gap-0.5 py-2 md:flex-row md:items-center md:gap-1 md:py-0">
            <div className="grow">
              <div className="flex flex-col gap-0.5 md:flex-row md:items-center md:justify-end md:gap-1">
                <NavigationDropdown
                  id="products"
                  label="Products"
                  icon={CreditCard}
                  items={products}
                  menuWidth="md:w-80"
                />
                <NavigationDropdown
                  id="developers"
                  label="Developers"
                  icon={Code2}
                  items={developers}
                  menuWidth="md:w-56"
                />
                <a
                  href="/pricing"
                  className="flex items-center rounded-[5px] p-2 text-sm text-foreground transition-[color,transform] hover:translate-x-1 hover:bg-transparent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CircleDollarSign
                    aria-hidden="true"
                    className="me-3 block size-4 shrink-0 md:me-2 md:hidden"
                  />
                  Pricing
                </a>
                <NavigationDropdown
                  id="resources"
                  label="Resources"
                  icon={BookOpen}
                  items={resources}
                  menuWidth="md:w-64"
                />
              </div>
            </div>

            <div className="my-2 md:mx-2 md:my-0">
              <div className="h-px w-full bg-border md:h-4 md:w-px md:bg-transparent md:border-s md:border-border" />
            </div>

            <div className="flex flex-wrap items-center gap-x-1.5">
              <Button
                asChild
                variant="outline"
                size="sm"
                className={cn(
                  "h-9 min-h-9 px-3 py-2 text-sm leading-5 hover:text-primary",
                  isScrolled
                    ? "bg-card hover:bg-card"
                    : "bg-background hover:bg-background",
                )}
              >
                <a href="/signin">Sign in</a>
              </Button>
              <Button
                asChild
                variant="default"
                size="sm"
                className="h-9 min-h-9 bg-[#0b0b0b] px-3 py-2 text-sm leading-5 text-white hover:bg-[#0b0b0b] hover:text-white dark:bg-[#f1f0ee] dark:text-[#24211f] dark:hover:bg-[#e2e0dc] dark:hover:text-[#24211f]"
              >
                <a href="/register">Get started</a>
              </Button>
            </div>
          </div>
        </div>
      </nav>
    </header>
  );
}
