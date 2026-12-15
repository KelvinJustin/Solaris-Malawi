import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import CTA1 from "@/components/ui/cta-1";

describe("landing call to action", () => {
  it("shows the approved heading, copy and both buttons", () => {
    render(<CTA1 />);

    expect(screen.getByText("Ready to get started?")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Payments, without the complexity." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Connect your business to a unified payment infrastructure\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Get started/ })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(screen.getByRole("link", { name: /Talk to our team/ })).toHaveAttribute(
      "href",
      "/contact",
    );
  });

  it("no longer shows the previous copy", () => {
    render(<CTA1 />);

    expect(screen.queryByText("Try our platform today!")).not.toBeInTheDocument();
    expect(screen.queryByText(/Jump on a call/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sign up here/)).not.toBeInTheDocument();
  });
});
