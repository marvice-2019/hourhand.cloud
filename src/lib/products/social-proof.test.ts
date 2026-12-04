// B33: the sales count and saving shown on products (pure, no database).
import { describe, expect, it } from "vitest";
import { MIN_SALES_SHOWN, salesShown, savingPercent } from "./social-proof";

describe("salesShown", () => {
  it("hides a small count", () => {
    expect(salesShown(0)).toBeNull();
    expect(salesShown(MIN_SALES_SHOWN - 1)).toBeNull();
    expect(salesShown(-3)).toBeNull();
    expect(salesShown(2.5)).toBeNull();
  });
  it("shows the exact count up to 99", () => {
    expect(salesShown(MIN_SALES_SHOWN)).toBe("5");
    expect(salesShown(99)).toBe("99");
  });
  it("rounds down above that, so it never overstates", () => {
    expect(salesShown(100)).toBe("100+");
    expect(salesShown(137)).toBe("130+");
    expect(salesShown(999)).toBe("990+");
    expect(salesShown(1_250)).toBe("1,200+");
    expect(salesShown(123_456)).toBe("1,23,400+");
  });
});

describe("savingPercent", () => {
  it("rounds the saving down", () => {
    expect(savingPercent(49_900, 99_900)).toBe(50);
    expect(savingPercent(66_700, 1_00_000)).toBe(33);
    expect(savingPercent(0, 49_900)).toBe(100);
  });
  it("shows nothing without a real saving", () => {
    expect(savingPercent(49_900, null)).toBeNull();
    expect(savingPercent(49_900, 49_900)).toBeNull();
    expect(savingPercent(49_900, 10_000)).toBeNull();
    // Under 1% isn't worth a label.
    expect(savingPercent(99_950, 1_00_000)).toBeNull();
  });
});
