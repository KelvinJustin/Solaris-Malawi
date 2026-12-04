import { describe, expect, it } from "vitest";
import { formatAmountFromMinorUnits } from "@/lib/merchant-transactions";

describe("formatAmountFromMinorUnits", () => {
  it("converts tambala to kwacha without losing the fractional part", () => {
    expect(formatAmountFromMinorUnits(5000, "MWK")).toBe("MWK 50.00");
    expect(formatAmountFromMinorUnits(500000, "MWK")).toBe("MWK 5,000.00");
    expect(formatAmountFromMinorUnits(3500000, "MWK")).toBe("MWK 35,000.00");
    expect(formatAmountFromMinorUnits(500050, "MWK")).toBe("MWK 5,000.50");
  });

  it("preserves negative balances", () => {
    expect(formatAmountFromMinorUnits(-105, "MWK")).toBe("-MWK 1.05");
  });
});
