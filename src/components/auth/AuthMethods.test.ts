import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthMethods } from "./AuthMethods";

const flags = vi.hoisted(() => ({ auth: true, google: true, microsoft: true, phone: true }));

vi.mock("@/lib/auth/auth", () => ({
  authEnabled: () => flags.auth,
  googleEnabled: () => flags.google,
  microsoftEnabled: () => flags.microsoft,
  phoneEnabled: () => flags.phone,
}));
vi.mock("@/lib/auth/phone", () => ({ otpChannels: () => ["sms"] }));
vi.mock("@/app/sign-in/actions", () => ({
  requestMagicLink: vi.fn(),
  signInWithGoogle: vi.fn(),
  signInWithMicrosoft: vi.fn(),
  requestPhoneCode: vi.fn(),
  verifyPhoneCode: vi.fn(),
}));

const render = (mode: "sign-in" | "sign-up") => renderToStaticMarkup(createElement(AuthMethods, { mode }));

beforeEach(() => Object.assign(flags, { auth: true, google: true, microsoft: true, phone: true }));

describe("AuthMethods", () => {
  it("sign-up offers every switched-on way in", () => {
    const html = render("sign-up");
    for (const label of ["Continue with Google", "Continue with Microsoft", "Continue with email", "Continue with phone"]) expect(html).toContain(label);
    expect(html).toContain("Email me a sign-in link");
    expect(html).toContain('id="phone"');
  });

  it("sign-in shows the email form with an or divider under the providers", () => {
    const html = render("sign-in");
    expect(html).toContain("Sign in with Google");
    expect(html).toContain("Sign in with Microsoft");
    expect(html).toContain('aria-label="or"');
    expect(html).toContain('id="email"');
    expect(html).toContain("Use your mobile number instead");
    expect(html).not.toContain("Continue with");
  });

  it("leaves out Google when it is off", () => {
    flags.google = false;
    for (const mode of ["sign-in", "sign-up"] as const) expect(render(mode)).not.toContain("Google");
    expect(render("sign-up")).toContain("Continue with Microsoft");
  });

  it("leaves out Microsoft when it is off", () => {
    flags.microsoft = false;
    for (const mode of ["sign-in", "sign-up"] as const) expect(render(mode)).not.toContain("Microsoft");
  });

  it("leaves out the phone option when it is off", () => {
    flags.phone = false;
    expect(render("sign-up")).not.toContain("Continue with phone");
    expect(render("sign-in")).not.toContain("mobile number");
    expect(render("sign-in")).not.toContain('id="phone"');
  });

  it("drops the or divider when email is the only way in", () => {
    Object.assign(flags, { google: false, microsoft: false, phone: false });
    const html = render("sign-in");
    expect(html).not.toContain('aria-label="or"');
    expect(html).toContain('id="email"');
  });

  it("shows only the demo note when accounts are off", () => {
    flags.auth = false;
    for (const mode of ["sign-in", "sign-up"] as const) {
      const html = render(mode);
      expect(html).toContain("running on demo data");
      expect(html).not.toContain("<form");
    }
  });
});
