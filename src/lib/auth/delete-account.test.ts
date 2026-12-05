// deleteMyAccount stops a paid plan, its add-ons and the clients' memberships renewing before it closes the account,
// and keeps the account open when that fails. Runs the real server action, with Next's request APIs, the session, billing and the store stubbed.
import { beforeEach, describe, expect, it, vi } from "vitest";

const HOST = { id: "11111111-1111-4111-8111-111111111111", email: "host@example.com", name: "Host", slug: "host", timezone: "Asia/Kolkata", timeFormat: "12h", locale: "en" };
const state = { plan: "cancelled" as "cancelled" | "nothing" | "failed", addons: "nothing" as "cancelled" | "nothing" | "failed", memberships: "nothing" as "cancelled" | "nothing" | "failed" | "no_razorpay" };
const calls: string[] = [];

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); } }));
vi.mock("@/lib/auth/auth", () => ({ authEnabled: () => true, getAuth: () => ({ api: {} }) }));
vi.mock("@/lib/auth/session", () => ({ requireUser: async () => HOST }));
vi.mock("@/lib/data/pg-store", () => ({ getPool: () => ({}) }));
vi.mock("@/lib/billing/account", () => ({
  cancelRenewalBeforeClose: async (_pool: unknown, userId: string) => { calls.push(`cancelRenewal:${userId}`); return state.plan; },
}));
vi.mock("@/lib/billing/addons", () => ({
  cancelAddonRenewalsBeforeClose: async (_pool: unknown, userId: string) => { calls.push(`cancelAddons:${userId}`); return state.addons; },
}));
vi.mock("@/lib/memberships/request-deps", () => ({ requestMembershipDeps: () => ({}) }));
vi.mock("@/lib/memberships/handlers", () => ({
  cancelMembershipsBeforeClose: async (_pool: unknown, _deps: unknown, hostId: string) => { calls.push(`cancelMemberships:${hostId}`); return state.memberships; },
}));
vi.mock("@/lib/data", () => ({ store: { deleteAccount: async (userId: string) => { calls.push(`deleteAccount:${userId}`); } } }));

const form = (email: string) => { const f = new FormData(); f.set("confirm-email", email); return f; };

describe("deleting an account with a paid plan", () => {
  beforeEach(() => { calls.length = 0; state.addons = "nothing"; state.memberships = "nothing"; });

  it("cancels the plan's renewal, then closes the account", async () => {
    const { deleteMyAccount } = await import("./actions");
    for (const plan of ["cancelled", "nothing"] as const) {
      calls.length = 0;
      state.plan = plan;
      await expect(deleteMyAccount({}, form(HOST.email))).rejects.toThrow("REDIRECT /sign-in?closed=1");
      expect(calls).toEqual([`cancelRenewal:${HOST.id}`, `cancelAddons:${HOST.id}`, `cancelMemberships:${HOST.id}`, `deleteAccount:${HOST.id}`]);
    }
  });

  it("stops the clients' memberships, then closes the account", async () => {
    state.plan = "nothing";
    state.memberships = "cancelled";
    const { deleteMyAccount } = await import("./actions");
    await expect(deleteMyAccount({}, form(HOST.email))).rejects.toThrow("REDIRECT /sign-in?closed=1");
    expect(calls).toEqual([`cancelRenewal:${HOST.id}`, `cancelAddons:${HOST.id}`, `cancelMemberships:${HOST.id}`, `deleteAccount:${HOST.id}`]);
  });

  it("keeps the account open when a client's membership can't be stopped", async () => {
    state.plan = "nothing";
    state.memberships = "failed";
    const { deleteMyAccount } = await import("./actions");
    const { DELETE_ACCOUNT_MESSAGES } = await import("./delete-account-messages");
    expect(await deleteMyAccount({}, form(HOST.email))).toEqual({ error: DELETE_ACCOUNT_MESSAGES.memberships });
    expect(calls).toEqual([`cancelRenewal:${HOST.id}`, `cancelAddons:${HOST.id}`, `cancelMemberships:${HOST.id}`]);
  });

  it("keeps the account open when clients' memberships still renew but Razorpay isn't connected", async () => {
    state.plan = "nothing";
    state.memberships = "no_razorpay";
    const { deleteMyAccount } = await import("./actions");
    const { DELETE_ACCOUNT_MESSAGES } = await import("./delete-account-messages");
    expect(await deleteMyAccount({}, form(HOST.email))).toEqual({ error: DELETE_ACCOUNT_MESSAGES.membershipsNoRazorpay });
    expect(DELETE_ACCOUNT_MESSAGES.membershipsNoRazorpay).toMatch(/Reconnect Razorpay in Integrations, or cancel them immediately \(not at the end of the billing cycle\) in your Razorpay Dashboard/);
    expect(calls).toEqual([`cancelRenewal:${HOST.id}`, `cancelAddons:${HOST.id}`, `cancelMemberships:${HOST.id}`]);
  });

  it("keeps the account open when the renewal can't be cancelled", async () => {
    state.plan = "failed";
    const { deleteMyAccount } = await import("./actions");
    const { DELETE_ACCOUNT_MESSAGES } = await import("./delete-account-messages");
    expect(await deleteMyAccount({}, form(HOST.email))).toEqual({ error: DELETE_ACCOUNT_MESSAGES.plan });
    expect(calls).toEqual([`cancelRenewal:${HOST.id}`]);
  });

  it("keeps the account open when an add-on's renewal can't be cancelled", async () => {
    state.plan = "nothing";
    state.addons = "failed";
    const { deleteMyAccount } = await import("./actions");
    const { DELETE_ACCOUNT_MESSAGES } = await import("./delete-account-messages");
    expect(await deleteMyAccount({}, form(HOST.email))).toEqual({ error: DELETE_ACCOUNT_MESSAGES.plan });
    expect(calls).toEqual([`cancelRenewal:${HOST.id}`, `cancelAddons:${HOST.id}`]);
  });

  it("touches no plan when the confirmation doesn't match", async () => {
    const { deleteMyAccount } = await import("./actions");
    expect(await deleteMyAccount({}, form("someone@else.com"))).toHaveProperty("error");
    expect(calls).toEqual([]);
  });
});
