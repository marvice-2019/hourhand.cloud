import { describe, expect, it } from "vitest";
import { SALE_COMMISSION, saleCommissionMinor, saleCommissionWords } from "./commission";

describe("saleCommissionMinor", () => {
  it("takes 10% up to ₹5,000", () => {
    expect(saleCommissionMinor(100_000)).toBe(10_000); // ₹1,000 → ₹100
    expect(saleCommissionMinor(500_000)).toBe(50_000); // ₹5,000 → ₹500
  });
  it("takes 6.5% only on the part above ₹5,000 (marginal)", () => {
    expect(saleCommissionMinor(800_000)).toBe(69_500); // ₹8,000 → ₹500 + ₹195
    expect(saleCommissionMinor(500_100)).toBe(50_006); // ₹5,001 → ₹500 + 6.5 paise, rounded down
  });
  it("can switch to a flat rate picked by the price", () => {
    const flat = { ...SALE_COMMISSION, mode: "flat" as const };
    expect(saleCommissionMinor(500_000, flat)).toBe(50_000);
    expect(saleCommissionMinor(800_000, flat)).toBe(52_000); // ₹8,000 → 6.5% of all of it
  });
  it("is zero for free or invalid amounts", () => {
    expect(saleCommissionMinor(0)).toBe(0);
    expect(saleCommissionMinor(-5)).toBe(0);
    expect(saleCommissionMinor(Number.NaN)).toBe(0);
  });
  it("describes the rule", () => {
    expect(saleCommissionWords()).toBe("10% of the first ₹5,000 of each sale and 6.5% of anything above");
  });
});
