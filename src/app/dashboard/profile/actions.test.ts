// B35: the "List me in Hourhand search" switch writes only the signed-in host's own row, whatever the form says.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HOST_CATALOGS } from "@/lib/i18n/host";
import { LISTING_MESSAGES } from "@/lib/marketplace/marketplace";

const priya = { id: "00000000-0000-4000-8000-000000000001", email: "priya@example.in", name: "Priya", slug: "priya", timezone: "Asia/Kolkata", locale: "en" };
const queries: { sql: string; params: unknown[] }[] = [];
const owner = { ...priya, id: "00000000-0000-4000-8000-000000000003", email: "owner@example.in", name: "Owner", slug: "owner" };
let signedIn = true;
// Set while Priya, as a Duo second person, manages the owner's account: requireHost then returns the owner.
let acting = false;

vi.mock("@/lib/auth/session", () => ({
  requireHost: async () => { if (!signedIn) throw new Error("NEXT_REDIRECT /sign-in"); return acting ? owner : priya; },
  requireOwnAccount: async () => {
    if (!signedIn) throw new Error("NEXT_REDIRECT /sign-in");
    if (acting) throw new Error("NEXT_REDIRECT /dashboard/bookings");
    return priya;
  },
}));
vi.mock("@/lib/auth/auth", () => ({ authEnabled: () => true }));
vi.mock("@/lib/data/pg-store", () => ({ getPool: () => ({ query: async (sql: string, params: unknown[]) => { queries.push({ sql, params }); return { rows: [] }; } }) }));
vi.mock("@/lib/i18n/host/server", () => ({ getHostI18n: async () => ({ t: (key: string) => `[${key}]` }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { saveListingAction } = await import("./actions");
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("saveListingAction", () => {
  beforeEach(() => { queries.length = 0; signedIn = true; acting = false; });

  it("switches the listing on for the signed-in host only, ignoring any id in the form", async () => {
    const other = "00000000-0000-4000-8000-000000000002";
    expect(await saveListingAction({ status: "idle" }, form({ listed: "on", field: "career", userId: other, user_id: other }))).toEqual({ status: "saved" });
    expect(queries).toHaveLength(1);
    expect(queries[0].params).toEqual([priya.id, true, "career"]);
  });

  it("switches it off, keeping the field", async () => {
    expect(await saveListingAction({ status: "idle" }, form({ field: "tech" }))).toEqual({ status: "saved" });
    expect(queries[0].params).toEqual([priya.id, false, "tech"]);
  });

  it("asks for a field from the list before listing, in the host's language, and writes nothing", async () => {
    for (const field of ["", "crypto"]) {
      expect(await saveListingAction({ status: "idle" }, form({ listed: "on", field }))).toEqual({ status: "error", errors: { field: "[profile.errListingField]" } });
    }
    expect(queries).toEqual([]);
    expect(HOST_CATALOGS.en["profile.errListingField"]).toBe(LISTING_MESSAGES.field);
  });

  it("writes nothing for someone who isn't signed in", async () => {
    signedIn = false;
    await expect(saveListingAction({ status: "idle" }, form({ listed: "on", field: "career" }))).rejects.toThrow();
    expect(queries).toEqual([]);
  });

  it("refuses a second person managing someone else's account, so they can't list the owner", async () => {
    acting = true;
    await expect(saveListingAction({ status: "idle" }, form({ listed: "on", field: "career" }))).rejects.toThrow();
    expect(queries).toEqual([]);
  });
});
