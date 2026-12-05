import { describe, expect, it } from "vitest";
import { decideGstinSave, gstinLookupFromEnv, lookupGstin, matchGstinDetails, type GstinLookup, type RegisteredGstin } from "./lookup";

const reg: RegisteredGstin = { status: "active", legalName: "PRIYA SHARMA COACHING LLP", tradeName: "Bright Path", stateCode: "29", address: "12, MG Road, Bengaluru, Karnataka, 560001" };
const typed = { legalName: "Priya Sharma Coaching L.L.P.", address: "12 MG Road, Bengaluru 560001", stateCode: "29" };

describe("GSTIN registry check", () => {
  it("is off unless a known provider is configured", () => {
    expect(gstinLookupFromEnv({})).toBeNull();
    expect(gstinLookupFromEnv({ GSTIN_LOOKUP_PROVIDER: "" })).toBeNull();
    expect(gstinLookupFromEnv({ GSTIN_LOOKUP_PROVIDER: "no-such-provider" })).toBeNull();
  });

  it("matches a legal name ignoring case, punctuation and M/S, or the trade name", () => {
    expect(matchGstinDetails(typed, reg)).toEqual({ legalName: true, state: true, address: "matches" });
    expect(matchGstinDetails({ ...typed, legalName: "M/s. Priya Sharma Coaching LLP" }, reg).legalName).toBe(true);
    expect(matchGstinDetails({ ...typed, legalName: "bright path" }, reg).legalName).toBe(true);
    expect(matchGstinDetails({ ...typed, legalName: "Priya Coaching" }, reg).legalName).toBe(false);
  });

  it("flags another state, and an address that shares little with the registry's", () => {
    expect(matchGstinDetails({ ...typed, stateCode: "27" }, reg).state).toBe(false);
    expect(matchGstinDetails({ ...typed, address: "44 Linking Road, Bandra, Mumbai" }, reg).address).toBe("differs");
    expect(matchGstinDetails(typed, { ...reg, address: undefined }).address).toBe("unchecked");
  });

  it("refuses what the registry contradicts and saves with a note otherwise", () => {
    const found = (r: Partial<RegisteredGstin> = {}) => ({ kind: "found" as const, registered: { ...reg, ...r } });
    expect(decideGstinSave(typed, found())).toEqual({ save: true });
    expect(decideGstinSave(typed, { kind: "not_found" })).toEqual({ save: false, reason: "not_registered" });
    expect(decideGstinSave(typed, found({ status: "cancelled" }))).toMatchObject({ save: false, reason: "not_active" });
    expect(decideGstinSave(typed, found({ legalName: "Someone Else Pvt Ltd", tradeName: undefined }))).toMatchObject({ save: false, reason: "name_differs" });
    expect(decideGstinSave(typed, found({ stateCode: "27" }))).toMatchObject({ save: false, reason: "state_differs" });
    expect(decideGstinSave({ ...typed, address: "44 Linking Road, Bandra, Mumbai" }, found())).toEqual({ save: true, notice: "address_differs" });
    expect(decideGstinSave(typed, { kind: "error" })).toEqual({ save: true, notice: "registry_unreachable" });
  });

  it("treats a slow or failing registry as unreachable", async () => {
    const slow: GstinLookup = { lookup: () => new Promise(() => {}) };
    const broken: GstinLookup = { lookup: async () => { throw new Error("502"); } };
    const missing: GstinLookup = { lookup: async () => null };
    expect(await lookupGstin(slow, "29AAPFU0939F1ZV", 20)).toEqual({ kind: "error" });
    expect(await lookupGstin(broken, "29AAPFU0939F1ZV")).toEqual({ kind: "error" });
    expect(await lookupGstin(missing, "29AAPFU0939F1ZV")).toEqual({ kind: "not_found" });
    expect(await lookupGstin({ lookup: async () => reg }, "29AAPFU0939F1ZV")).toEqual({ kind: "found", registered: reg });
  });
});
