import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { Button } from "@/components/ui/button";

const styles = readFileSync(path.resolve(__dirname, "../styles.css"), "utf8");

describe("button radius", () => {
  it("defines the tight button radius once, at 5px, matching the hero buttons", () => {
    expect(styles).toMatch(/--button-radius:\s*5px;/);
  });

  it("gives every size and variant of the shared Button the same radius token", () => {
    for (const size of ["default", "sm", "lg", "icon"] as const) {
      const { unmount } = render(<Button size={size}>Go</Button>);
      expect(screen.getByRole("button", { name: "Go" }).className).toContain("rounded-button");
      expect(screen.getByRole("button", { name: "Go" }).className).not.toMatch(/\brounded-(md|lg|xl|2xl|full)\b/);
      unmount();
    }
  });

  it("keeps the rounded-button utility registered in the theme", () => {
    expect(styles).toMatch(/--radius-button:\s*var\(--button-radius\);/);
  });
});
