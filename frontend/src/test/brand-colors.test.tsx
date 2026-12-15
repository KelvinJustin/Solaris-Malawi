import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Auth9Field } from "@/components/ui/auth-09";
import CTA1 from "@/components/ui/cta-1";
import { Footer1 } from "@/components/ui/footer-1";
import { ME, installFakeApi, renderApp, routes, unauth } from "./harness";

installFakeApi();

describe("Solaris brand colours", () => {
  it("uses orange for login controls and field focus", async () => {
    routes[ME] = unauth;
    renderApp("/login");
    const login = await screen.findByRole("button", { name: "Log in" });
    expect(login).toHaveClass("bg-[#e8560a]", "text-neutral-950");
    expect(screen.getByLabelText("Email")).toHaveClass("focus:ring-[#e8560a]");
  });

  it("keeps the shared authentication field focus orange", () => {
    render(<Auth9Field label="Code" name="code" />);
    expect(screen.getByLabelText("Code")).toHaveClass("focus:border-[#e8560a]", "focus:ring-[#e8560a]");
  });

  it("uses orange hover and focus colours for the CTA buttons", () => {
    render(<CTA1 />);
    for (const name of [/Get started/, /Talk to our team/]) {
      expect(screen.getByRole("link", { name })).toHaveClass("hover:bg-[#e8560a]", "focus-visible:ring-[#e8560a]");
    }
  });

  it("keeps the newsletter button legible before hover and uses orange highlights", () => {
    render(<Footer1 logo={null} brandName="Solaris" newsletterTitle="News" newsletterDescription="Updates" linkGroups={[]} copyright="Solaris" />);
    expect(screen.getByRole("button", { name: "Subscribe" })).toHaveClass(
      "bg-white", "text-neutral-950", "hover:bg-[#e8560a]", "focus-visible:ring-[#e8560a]",
    );
    expect(screen.getByPlaceholderText("Enter your email")).toHaveClass("focus-visible:ring-[#e8560a]");
  });
});
