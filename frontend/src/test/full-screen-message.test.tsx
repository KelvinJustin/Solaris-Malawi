import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FullScreenMessage } from "@/components/FullScreenMessage";

describe("FullScreenMessage", () => {
  it("shows the animated loading status accessibly", () => {
    const { container } = render(<FullScreenMessage title="Loading…" loading />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(container.querySelectorAll(".loadingspinner__square")).toHaveLength(5);
  });

  it("keeps error messages as headings without the loading animation", () => {
    const { container } = render(<FullScreenMessage title="Can't reach Solaris" />);

    expect(screen.getByRole("heading", { name: "Can't reach Solaris" })).toBeInTheDocument();
    expect(container.querySelector(".loadingspinner")).not.toBeInTheDocument();
  });
});
