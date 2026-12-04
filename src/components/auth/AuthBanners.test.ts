import { describe, expect, it } from "vitest";
import { authNotices, withPlan } from "./AuthBanners";

describe("withPlan", () => {
  it("keeps the pricing page's plan choice", () => {
    expect(withPlan("/sign-up", { plan: "solo", billing: "yearly", currency: "INR" })).toBe("/sign-up?plan=solo&billing=yearly&currency=INR");
    expect(withPlan("/sign-in", { plan: ["duo", "solo"] })).toBe("/sign-in?plan=duo");
  });

  it("drops anything that isn't a plain word", () => {
    expect(withPlan("/sign-up", {})).toBe("/sign-up");
    expect(withPlan("/sign-up", { plan: "https://evil.example", billing: "" })).toBe("/sign-up");
  });
});

describe("authNotices", () => {
  it("flattens repeated error codes", () => {
    expect(authNotices({ error: ["link", "microsoft"], closed: "1" })).toEqual({ closed: true, errors: ["link", "microsoft"] });
    expect(authNotices({})).toEqual({ closed: false, errors: [] });
  });
});
