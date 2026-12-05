// Checking a host's GST details against the GST registry. Off unless GSTIN_LOOKUP_PROVIDER names a provider whose keys
// are set. No provider is wired yet: the registry's own search needs a captcha, so a lookup goes through a paid GST
// API (a GSP), and which one, with what contract, is the owner's choice. Until then a GSTIN is checked for its format
// and check character only (isValidGstin), exactly as before.

/** What the registry holds for a GSTIN. */
export interface RegisteredGstin {
  status: "active" | "cancelled" | "suspended" | "unknown";
  legalName: string;
  tradeName?: string;
  stateCode: string;
  address?: string;
}

/** A GST registry lookup. Returns null when the GSTIN isn't registered. */
export interface GstinLookup {
  lookup(gstin: string, signal?: AbortSignal): Promise<RegisteredGstin | null>;
}

/** Providers this build can talk to, by the value of GSTIN_LOOKUP_PROVIDER. Each adds its own key variables. */
const PROVIDERS: Record<string, (env: Record<string, string | undefined>) => GstinLookup | null> = {};

/** The configured lookup, or null when GSTIN_LOOKUP_PROVIDER is blank, unknown, or missing its keys. */
export function gstinLookupFromEnv(env: Record<string, string | undefined> = process.env): GstinLookup | null {
  const name = (env.GSTIN_LOOKUP_PROVIDER ?? "").trim().toLowerCase();
  const make = name ? PROVIDERS[name] : undefined;
  return make ? make(env) : null;
}

/** "M/S. Priya Sharma Coaching L.L.P." and "priya sharma coaching llp" are the same name. */
const normalName = (s: string) => s.toUpperCase().replace(/^M\/S\.?\s*/, "").replace(/[^A-Z0-9]+/g, "");
const words = (s: string) => new Set(s.toUpperCase().split(/[^A-Z0-9]+/).filter((w) => w.length >= 3));

export interface GstinMatch { legalName: boolean; state: boolean; address: "matches" | "differs" | "unchecked" }

/**
 * Compares what the host typed with the registry. The legal name may match the registered legal name or trade name,
 * ignoring case, spacing, punctuation and a leading "M/S". The state must be the same code. The address is only
 * flagged when both are there and fewer than half the typed address's words (3+ letters) appear in the registered one:
 * registry addresses are written in many ways, so this is a hint, never a reason to refuse.
 */
export function matchGstinDetails(entered: { legalName: string; address: string; stateCode: string }, registered: RegisteredGstin): GstinMatch {
  const name = normalName(entered.legalName);
  const legalName = name !== "" && (name === normalName(registered.legalName) || (!!registered.tradeName && name === normalName(registered.tradeName)));
  const state = entered.stateCode === registered.stateCode;
  let address: GstinMatch["address"] = "unchecked";
  if (registered.address && entered.address.trim()) {
    const typed = [...words(entered.address)];
    const theirs = words(registered.address);
    const shared = typed.filter((w) => theirs.has(w)).length;
    address = typed.length === 0 || shared * 2 >= typed.length ? "matches" : "differs";
  }
  return { legalName, state, address };
}

export type GstinOutcome =
  | { kind: "not_found" }
  | { kind: "error" }
  | { kind: "found"; registered: RegisteredGstin };

export type GstinDecision =
  | { save: true; notice?: "address_differs" | "registry_unreachable" }
  | { save: false; reason: "not_registered" | "not_active" | "name_differs" | "state_differs"; registered?: RegisteredGstin };

/** Whether to save the details: refuse what the registry contradicts, save with a note when it couldn't be asked. */
export function decideGstinSave(entered: { legalName: string; address: string; stateCode: string }, outcome: GstinOutcome): GstinDecision {
  if (outcome.kind === "error") return { save: true, notice: "registry_unreachable" };
  if (outcome.kind === "not_found") return { save: false, reason: "not_registered" };
  const r = outcome.registered;
  if (r.status !== "active") return { save: false, reason: "not_active", registered: r };
  const m = matchGstinDetails(entered, r);
  if (!m.legalName) return { save: false, reason: "name_differs", registered: r };
  if (!m.state) return { save: false, reason: "state_differs", registered: r };
  return m.address === "differs" ? { save: true, notice: "address_differs" } : { save: true };
}

/** Asks the registry, giving up after `timeoutMs`. Any failure is an "error" outcome: the save goes ahead on the checksum. */
export async function lookupGstin(lookup: GstinLookup, gstin: string, timeoutMs = 5_000): Promise<GstinOutcome> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const timeout = new Promise<never>((_, reject) => ctrl.signal.addEventListener("abort", () => reject(new Error("timeout")), { once: true }));
    const r = await Promise.race([lookup.lookup(gstin, ctrl.signal), timeout]);
    return r ? { kind: "found", registered: r } : { kind: "not_found" };
  } catch {
    return { kind: "error" };
  } finally {
    clearTimeout(timer);
  }
}
