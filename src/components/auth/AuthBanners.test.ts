import { describe, expect, it } from "vitest";
import { authNotices, microsoftMessage, withPlan } from "./AuthBanners";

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

describe("Microsoft sign-in reasons", () => {
  it("keeps the provider code and Microsoft's AADSTS number as a short reason", () => {
    expect(authNotices({ error: ["microsoft", "invalid_request"], error_description: "AADSTS50020: User account from identity provider does not exist" }))
      .toEqual({ closed: false, errors: ["microsoft", "invalid_request"], detail: "invalid_request AADSTS50020" });
  });

  it("drops anything that isn't a plain code", () => {
    const notices = authNotices({ error: ["microsoft", "Call 555 now"], error_description: "<b>visit evil.example</b>" });
    expect(notices.detail).toBeUndefined();
    expect(authNotices({ error: "link" }).detail).toBeUndefined();
  });

  it("names the reason in fixed words", () => {
    expect(microsoftMessage(["microsoft", "account_not_linked"])).toMatch(/already has a Hourhand account/);
    expect(microsoftMessage(["microsoft", "unable_to_create_user"])).toMatch(/didn't confirm/);
    expect(microsoftMessage(["microsoft", "access_denied"])).toMatch(/admin/);
    expect(microsoftMessage(["microsoft", "whatever"])).toMatch(/Try again/);
  });
});
