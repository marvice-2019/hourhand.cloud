import { describe, expect, it } from "vitest";
import { guardDeposit, noShowCount, parseGuardRupees } from "./no-show-guard";

const b = (email: string, missed: boolean) => ({ invitee: { email, noShowAt: missed ? new Date() : null } }) as never;

describe("repeat no-show guard (B28)", () => {
  const bookings = [b("Meera@Example.com", true), b("meera@example.com ", true), b("meera@example.com", false), b("ravi@example.com", true)];

  it("counts a guest's missed sessions whatever the email's case", () => {
    expect(noShowCount(bookings, "MEERA@example.com")).toBe(2);
    expect(noShowCount(bookings, "asha@example.com")).toBe(0);
  });

  it("asks for the deposit only from the threshold up, and never when it's off", () => {
    const guard = { after: 2, depositMinor: 50_000 };
    expect(guardDeposit(guard, bookings, "meera@example.com")).toBe(50_000);
    expect(guardDeposit(guard, bookings, "ravi@example.com")).toBeNull();
    expect(guardDeposit({ after: 1, depositMinor: 50_000 }, bookings, "ravi@example.com")).toBe(50_000);
    expect(guardDeposit(null, bookings, "meera@example.com")).toBeNull();
  });

  it("reads the host's rupees into paise, within ₹1 to ₹1,00,000", () => {
    expect(parseGuardRupees("500")).toBe(50_000);
    expect(parseGuardRupees(" 249.5 ")).toBe(24_950);
    expect(parseGuardRupees("1")).toBe(100);
    expect(parseGuardRupees("100000")).toBe(10_000_000);
    for (const bad of ["0", "0.99", "100000.01", "abc", "-5", "1,000", "", null]) expect(parseGuardRupees(bad)).toBeNull();
  });
});
