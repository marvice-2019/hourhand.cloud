import type pg from "pg";
import { GRAPH_VERSION, TEMPLATES, type TemplateName, type WhatsAppConfig } from "../whatsapp-cloud";
import { bodyParamCount, credsFor, graph, MarketingError, termsAccepted } from "./marketing";

// B36 (docs/specs/B27-whatsapp-campaigns.md, "Booking messages from the host's number"): a host who connected their own
// WhatsApp Business number (B27) can send their guests' booking messages from it, on their own Meta bill. Meta only
// sends templates approved on the sending number's own account, so the host creates Hourhand's three booking
// templates there under the same names; Hourhand checks they are approved before the switch can be turned on.
// Hourhand's own number stays the fallback.

type Db = Pick<pg.Pool, "query">;

/** The guest booking templates a host's number needs. The host's calendar alert always comes from Hourhand's number. */
export const BOOKING_TEMPLATES = ["hh_booking_confirmed", "hh_booking_reminder", "hh_booking_changed"] as const satisfies readonly TemplateName[];
export type BookingTemplate = (typeof BOOKING_TEMPLATES)[number];
export const BOOKING_LANGUAGES = ["en", "hi"] as const;
export type BookingLanguage = (typeof BOOKING_LANGUAGES)[number];

/** Every booking template takes four body values and a link button that ends in the booking's manage token. */
const BODY_PARAMS = 4;

/** Where one template stands on the host's account: approved and the right shape, not there (or not approved yet), or the wrong shape. */
export type TemplateState = "ok" | "missing" | "pending" | "wrong_shape";
export type TemplateCheck = Record<BookingTemplate, Record<BookingLanguage, TemplateState>>;

/** The languages in which all three templates are ready. English must be one of them before the switch turns on. */
export const readyLanguages = (check: TemplateCheck): BookingLanguage[] =>
  BOOKING_LANGUAGES.filter((lang) => BOOKING_TEMPLATES.every((name) => check[name][lang] === "ok"));

interface MetaTemplate {
  name?: unknown; language?: unknown; status?: unknown;
  components?: { type?: unknown; text?: unknown; buttons?: { type?: unknown; url?: unknown }[] }[];
}

/** True when the template's body takes the four values and its first button is a link whose end is filled in. */
function rightShape(t: MetaTemplate): boolean {
  const parts = t.components ?? [];
  const body = parts.find((p) => p.type === "BODY");
  if (typeof body?.text !== "string" || bodyParamCount(body.text) !== BODY_PARAMS) return false;
  const first = parts.find((p) => p.type === "BUTTONS")?.buttons?.[0];
  return first?.type === "URL" && typeof first.url === "string" && /\{\{1\}\}$/.test(first.url);
}

/** Reads the host's templates from Meta and says where each booking template stands, per language. */
export async function checkBookingTemplates(db: Db, key: Buffer, hostId: string, fetchFn: typeof fetch = fetch, baseUrl?: string): Promise<TemplateCheck> {
  const c = await credsFor(db, key, hostId);
  if (!c) throw new MarketingError("not_connected", "No WhatsApp number connected");
  let res: Response;
  try {
    res = await fetchFn(`${graph(baseUrl)}/${GRAPH_VERSION}/${c.wabaId}/message_templates?fields=name,language,status,components&limit=200`, {
      headers: { authorization: `Bearer ${c.accessToken}` }, signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new MarketingError("meta", "Meta could not be reached");
  }
  if (!res.ok) throw new MarketingError("meta", `Meta answered ${res.status}`);
  const json = (await res.json().catch(() => ({}))) as { data?: MetaTemplate[] };
  const check = Object.fromEntries(BOOKING_TEMPLATES.map((name) => [name, { en: "missing", hi: "missing" }])) as TemplateCheck;
  for (const t of json.data ?? []) {
    if (!(BOOKING_TEMPLATES as readonly unknown[]).includes(t.name) || typeof t.language !== "string") continue;
    // Meta names English "en", "en_US" or "en_GB"; any of them serves an English guest.
    const lang = t.language === "hi" ? "hi" : /^en(_[A-Z]{2})?$/.test(t.language) ? "en" : null;
    if (!lang) continue;
    const state: TemplateState = t.status !== "APPROVED" ? "pending" : rightShape(t) ? "ok" : "wrong_shape";
    const slot = check[t.name as BookingTemplate];
    // One good copy is enough when Meta lists the same name twice (en and en_US).
    if (slot[lang] !== "ok") slot[lang] = state;
  }
  return check;
}

/**
 * Turns booking messages from the host's own number on or off. On needs the WhatsApp terms, a connected number and
 * the three English templates approved; it rechecks them now and records the languages that are ready.
 */
export async function setBookingsEnabled(
  db: Db, key: Buffer, hostId: string, on: boolean, now: Date, fetchFn: typeof fetch = fetch, baseUrl?: string,
): Promise<{ enabled: boolean; check: TemplateCheck | null }> {
  if (!on) {
    await db.query("update wa_marketing_accounts set bookings_enabled = false, updated_at = $2 where host_id = $1", [hostId, now]);
    return { enabled: false, check: null };
  }
  if (!(await termsAccepted(db, hostId))) throw new MarketingError("terms", "Agree to the WhatsApp terms first");
  const check = await checkBookingTemplates(db, key, hostId, fetchFn, baseUrl);
  const languages = readyLanguages(check);
  const enabled = languages.includes("en");
  await db.query(
    "update wa_marketing_accounts set bookings_enabled = $2, bookings_languages = $3, bookings_checked_at = $4, updated_at = $4 where host_id = $1",
    [hostId, enabled, languages, now]);
  return { enabled, check };
}

export interface BookingSettings { enabled: boolean; languages: BookingLanguage[]; checkedAt: Date | null }

/** What the dashboard shows: whether booking messages go from the host's number, and in which languages. */
export async function bookingSettings(db: Db, hostId: string): Promise<BookingSettings | null> {
  const { rows: [r] } = await db.query("select bookings_enabled, bookings_languages, bookings_checked_at from wa_marketing_accounts where host_id = $1", [hostId]);
  return r ? { enabled: r.bookings_enabled === true, languages: (r.bookings_languages ?? []) as BookingLanguage[], checkedAt: r.bookings_checked_at ?? null } : null;
}

/** Whether a host's guests' booking messages go from the host's own number. Cheap: no unsealing. */
export async function hostBookingsOn(db: Db, hostId: string): Promise<boolean> {
  const { rowCount } = await db.query("select 1 from wa_marketing_accounts where host_id = $1 and bookings_enabled", [hostId]);
  return (rowCount ?? 0) > 0;
}

/** The host's number as a sender, with the languages its templates are ready in; null when switched off or unreadable. */
export async function hostBookingSender(db: Db, key: Buffer, hostId: string, baseUrl?: string): Promise<{ cfg: WhatsAppConfig; languages: BookingLanguage[] } | null> {
  const { rows: [r] } = await db.query("select bookings_languages from wa_marketing_accounts where host_id = $1 and bookings_enabled", [hostId]);
  if (!r) return null;
  // A sealed value that no longer opens (a changed encryption key) means sending from Hourhand's number instead.
  const c = await credsFor(db, key, hostId).catch(() => null);
  if (!c) return null;
  return {
    cfg: { phoneNumberId: c.phoneNumberId, accessToken: c.accessToken, appSecret: c.appSecret, verifyToken: c.verifyToken, baseUrl: graph(baseUrl) },
    languages: (r.bookings_languages ?? []) as BookingLanguage[],
  };
}

/** Whether this person opted out of this host's WhatsApp messages (STOP to the host's number, or their unsubscribe link). */
export async function optedOutOfHost(db: Db, hostId: string, phone: string): Promise<boolean> {
  const { rowCount } = await db.query("select 1 from wa_marketing_contacts where host_id = $1 and phone = $2 and opted_out_at is not null", [hostId, phone]);
  return (rowCount ?? 0) > 0;
}

/** Messages the host's number sent in the 24 hours before `now`: booking messages and campaign messages together. */
export async function sentFromHostNumber(db: Db, hostId: string, now: Date): Promise<number> {
  const since = new Date(now.getTime() - 86_400_000);
  const { rows: [r] } = await db.query(
    `select (select count(*) from notifications where user_id = $1 and channel = 'whatsapp' and sent_from = 'host' and sent_at > $2)
          + (select count(*) from wa_campaign_messages where host_id = $1 and sent_at > $2) as n`, [hostId, since]);
  return Number(r.n);
}

/** The templates as the host creates them in Meta: name, language, body and button text, from what Hourhand sends. */
export const TEMPLATE_GUIDE = BOOKING_TEMPLATES.map((name) => ({ name, en: TEMPLATES[name].en, hi: TEMPLATES[name].hi }));
