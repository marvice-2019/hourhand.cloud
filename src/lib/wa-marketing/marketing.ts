import type pg from "pg";
import { seal, unseal } from "../crypto/seal";
import { GRAPH_VERSION, isStop, sendWhatsApp, verifyWebhookSignature, WhatsAppError } from "../whatsapp-cloud";
import { waNumber } from "../whatsapp";
import { queueSmsFallback } from "../sms/outbox";

// B27: WhatsApp campaigns (docs/specs/B27-whatsapp-campaigns.md). A Solo or Duo host connects their own WhatsApp Business
// number on Meta's Cloud API (their account, their Meta bill), keeps a list of people who agreed to hear from them, and
// sends one of their Meta-approved marketing templates to that list. Hourhand never sends marketing from its own number,
// and never through an unofficial WhatsApp client.

type Db = Pick<pg.Pool, "query">;

/** Messages a host's campaigns send per rolling 24 hours: Meta's starting limit for a new business number. */
export const DAILY_CAP = 250;
/** Messages per host per job run, so a campaign goes out in a steady trickle rather than a burst. */
export const PER_RUN = 20;
export const MAX_CONTACTS = 10_000;
export const MAX_IMPORT_LINES = 2_000;
const MAX_ATTEMPTS = 3;
const RETRY_MS = 5 * 60_000;
const DAY_MS = 86_400_000;

export const IMPORT_CONSENT = "Added by the host, who confirmed this person agreed to get WhatsApp messages from them";

export class MarketingError extends Error {
  constructor(readonly code: "terms" | "not_connected" | "invalid" | "no_contacts" | "meta", message: string) {
    super(message);
    this.name = "MarketingError";
  }
}

/** The wording the host agreed to. Changing the disclaimer means a new version, and every host agrees again. */
export const TERMS_VERSION = "2026-11-29";

/**
 * WhatsApp campaigns are on every plan. Before using them a host agrees that they send under their own number and
 * WhatsApp's rules, and that Hourhand isn't responsible if WhatsApp limits, blocks or bans the number.
 */
export async function termsAccepted(db: Db, hostId: string): Promise<boolean> {
  const { rowCount } = await db.query("select 1 from wa_marketing_terms where host_id = $1 and terms_version = $2", [hostId, TERMS_VERSION]);
  return (rowCount ?? 0) > 0;
}

export async function acceptTerms(db: Db, hostId: string, now: Date): Promise<void> {
  await db.query(
    `insert into wa_marketing_terms (host_id, terms_version, accepted_at) values ($1, $2, $3)
     on conflict (host_id) do update set terms_version = excluded.terms_version, accepted_at = excluded.accepted_at`,
    [hostId, TERMS_VERSION, now]);
}

const TERMS_NEEDED = "Agree to the WhatsApp terms first";

// ---------- The host's own Cloud API number ----------

interface Secrets { accessToken: string; appSecret: string }
const aad = (hostId: string) => `wa_marketing:${hostId}`;
export const graph = (baseUrl?: string) => (baseUrl ?? "https://graph.facebook.com").replace(/\/+$/, "");

export interface MarketingAccount {
  wabaId: string; phoneNumberId: string; displayNumber: string | null; verifiedName: string | null; webhookToken: string; verifyToken: string;
}

export interface AccountCreds extends MarketingAccount, Secrets {}

/**
 * Checks the number with Meta (the token must be able to read it) and saves it, with the token and app secret sealed.
 * Connecting again replaces the old details.
 */
export async function connectAccount(
  db: Db, key: Buffer, hostId: string,
  input: { wabaId: string; phoneNumberId: string; accessToken: string; appSecret: string },
  fetchFn: typeof fetch = fetch, baseUrl?: string,
): Promise<MarketingAccount> {
  if (!(await termsAccepted(db, hostId))) throw new MarketingError("terms", TERMS_NEEDED);
  const wabaId = input.wabaId.trim(), phoneNumberId = input.phoneNumberId.trim();
  const accessToken = input.accessToken.trim(), appSecret = input.appSecret.trim();
  if (!/^[0-9]{5,25}$/.test(wabaId)) throw new MarketingError("invalid", "wabaId");
  if (!/^[0-9]{5,25}$/.test(phoneNumberId)) throw new MarketingError("invalid", "phoneNumberId");
  if (!/^[A-Za-z0-9_-]{20,1000}$/.test(accessToken)) throw new MarketingError("invalid", "accessToken");
  if (!/^[A-Za-z0-9]{16,100}$/.test(appSecret)) throw new MarketingError("invalid", "appSecret");
  let res: Response;
  try {
    res = await fetchFn(`${graph(baseUrl)}/${GRAPH_VERSION}/${phoneNumberId}?fields=display_phone_number,verified_name`, {
      headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new MarketingError("meta", "Meta could not be reached");
  }
  const body = (await res.json().catch(() => ({}))) as { display_phone_number?: unknown; verified_name?: unknown };
  if (!res.ok) throw new MarketingError("meta", `Meta answered ${res.status}`);
  const displayNumber = typeof body.display_phone_number === "string" ? body.display_phone_number.slice(0, 40) : null;
  const verifiedName = typeof body.verified_name === "string" ? body.verified_name.slice(0, 200) : null;
  const sealed = seal(key, { accessToken, appSecret } satisfies Secrets, aad(hostId));
  const { rows: [r] } = await db.query(
    `insert into wa_marketing_accounts (host_id, waba_id, phone_number_id, display_number, verified_name, credentials_sealed)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (host_id) do update set waba_id = excluded.waba_id, phone_number_id = excluded.phone_number_id,
       display_number = excluded.display_number, verified_name = excluded.verified_name, credentials_sealed = excluded.credentials_sealed, updated_at = now()
     returning webhook_token, verify_token`,
    [hostId, wabaId, phoneNumberId, displayNumber, verifiedName, sealed]);
  return { wabaId, phoneNumberId, displayNumber, verifiedName, webhookToken: r.webhook_token, verifyToken: r.verify_token };
}

const toAccount = (r: Record<string, unknown>): MarketingAccount => ({
  wabaId: r.waba_id as string, phoneNumberId: r.phone_number_id as string, displayNumber: (r.display_number as string | null) ?? null,
  verifiedName: (r.verified_name as string | null) ?? null, webhookToken: r.webhook_token as string, verifyToken: r.verify_token as string,
});

export async function getAccount(db: Db, hostId: string): Promise<MarketingAccount | null> {
  const { rows: [r] } = await db.query("select * from wa_marketing_accounts where host_id = $1", [hostId]);
  return r ? toAccount(r) : null;
}

export async function credsFor(db: Db, key: Buffer, hostId: string): Promise<AccountCreds | null> {
  const { rows: [r] } = await db.query("select * from wa_marketing_accounts where host_id = $1", [hostId]);
  return r ? { ...toAccount(r), ...unseal<Secrets>(key, r.credentials_sealed as Buffer, aad(hostId)) } : null;
}

/** Removes the number and its sealed token; campaigns still sending stop. Contacts and history stay. */
export async function disconnectAccount(db: Db, hostId: string, now: Date): Promise<void> {
  await db.query("delete from wa_marketing_accounts where host_id = $1", [hostId]);
  await db.query("update wa_campaign_messages set status = 'skipped', last_error = 'WhatsApp number disconnected', updated_at = $2 where host_id = $1 and status = 'queued'", [hostId, now]);
  await db.query("update wa_campaigns set status = 'cancelled', finished_at = $2 where host_id = $1 and status = 'sending'", [hostId, now]);
}

// ---------- Templates ----------

export interface MarketingTemplate { name: string; language: string; body: string; params: number }

/** Highest {{n}} in a template body: how many values a send must fill in. */
export function bodyParamCount(text: string): number {
  return Math.max(0, ...[...text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
}

/**
 * The host's approved marketing templates. Only templates whose variables are all in the body are offered: a header or
 * button that needs a value (an image, a link) can't be filled from this page.
 */
export async function listTemplates(db: Db, key: Buffer, hostId: string, fetchFn: typeof fetch = fetch, baseUrl?: string): Promise<MarketingTemplate[]> {
  const c = await credsFor(db, key, hostId);
  if (!c) throw new MarketingError("not_connected", "No WhatsApp number connected");
  let res: Response;
  try {
    res = await fetchFn(`${graph(baseUrl)}/${GRAPH_VERSION}/${c.wabaId}/message_templates?fields=name,language,status,category,components&limit=200`, {
      headers: { authorization: `Bearer ${c.accessToken}` }, signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new MarketingError("meta", "Meta could not be reached");
  }
  if (!res.ok) throw new MarketingError("meta", `Meta answered ${res.status}`);
  const json = (await res.json().catch(() => ({}))) as { data?: { name?: unknown; language?: unknown; status?: unknown; category?: unknown; components?: { type?: unknown; text?: unknown; format?: unknown; buttons?: { type?: unknown; url?: unknown }[] }[] }[] };
  const out: MarketingTemplate[] = [];
  for (const t of json.data ?? []) {
    if (t.status !== "APPROVED" || t.category !== "MARKETING" || typeof t.name !== "string" || typeof t.language !== "string") continue;
    const parts = t.components ?? [];
    const body = parts.find((p) => p.type === "BODY");
    if (typeof body?.text !== "string") continue;
    const header = parts.find((p) => p.type === "HEADER");
    const headerNeedsValue = header && (header.format !== "TEXT" || (typeof header.text === "string" && /\{\{\d+\}\}/.test(header.text)));
    const buttonNeedsValue = parts.some((p) => p.type === "BUTTONS" && (p.buttons ?? []).some((b) => typeof b.url === "string" && /\{\{\d+\}\}/.test(b.url)));
    if (headerNeedsValue || buttonNeedsValue) continue;
    out.push({ name: t.name, language: t.language, body: body.text, params: bodyParamCount(body.text) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- Contacts ----------

export interface ImportResult { added: number; already: number; invalid: number }

/**
 * Adds people the host says agreed to get WhatsApp messages from them, one per line: "name, phone" or just "phone".
 * A number already on the list is left as it is: someone who opted out stays out.
 */
export async function importContacts(db: Db, hostId: string, text: string, consentConfirmed: boolean, now: Date): Promise<ImportResult> {
  if (!(await termsAccepted(db, hostId))) throw new MarketingError("terms", TERMS_NEEDED);
  if (!consentConfirmed) throw new MarketingError("invalid", "consent");
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) throw new MarketingError("invalid", "empty");
  if (lines.length > MAX_IMPORT_LINES) throw new MarketingError("invalid", "tooMany");
  const { rows: [{ n }] } = await db.query("select count(*)::int as n from wa_marketing_contacts where host_id = $1", [hostId]);
  const result: ImportResult = { added: 0, already: 0, invalid: 0 };
  let room = MAX_CONTACTS - n;
  for (const line of lines) {
    const cells = line.split(/[,;\t]/).map((c) => c.trim()).filter(Boolean);
    const phoneCell = cells.findLast((c) => /\d{6,}/.test(c.replace(/[\s()-]/g, "")));
    const phone = phoneCell ? waNumber(phoneCell) : null;
    const name = cells.filter((c) => c !== phoneCell).join(" ").slice(0, 100) || null;
    if (!phone) { result.invalid++; continue; }
    if (room <= 0) throw new MarketingError("invalid", "full");
    const ins = await db.query(
      `insert into wa_marketing_contacts (host_id, phone, name, consent, opted_in_at) values ($1, $2, $3, $4, $5)
       on conflict (host_id, phone) do nothing`, [hostId, phone, name, IMPORT_CONSENT, now]);
    if (ins.rowCount) { result.added++; room--; } else result.already++;
  }
  return result;
}

export async function contactCounts(db: Db, hostId: string): Promise<{ live: number; optedOut: number }> {
  const { rows: [r] } = await db.query(
    "select count(*) filter (where opted_out_at is null)::int as live, count(*) filter (where opted_out_at is not null)::int as out from wa_marketing_contacts where host_id = $1",
    [hostId]);
  return { live: r.live, optedOut: r.out };
}

export interface LiveContact { id: string; phone: string; name: string | null; unsubscribeToken: string }

/** People still on the list, oldest first, a page at a time: for the free send-from-your-phone links. */
export async function listLiveContacts(db: Db, hostId: string, limit = 50, offset = 0): Promise<LiveContact[]> {
  const { rows } = await db.query(
    "select id, phone, name, unsubscribe_token from wa_marketing_contacts where host_id = $1 and opted_out_at is null order by created_at, id limit $2 offset $3",
    [hostId, limit, offset]);
  return rows.map((r) => ({ id: r.id, phone: r.phone, name: r.name, unsubscribeToken: r.unsubscribe_token }));
}

/** The free option: a wa.me link that opens the host's own WhatsApp with the message typed, for them to send by hand. */
export function freeSendLink(contact: LiveContact, message: string, baseUrl: string): string {
  const text = message.replaceAll("{name}", firstName(contact.name)).replaceAll("{unsubscribe}", `${baseUrl.replace(/\/+$/, "")}/w/${contact.unsubscribeToken}`);
  return `https://wa.me/${contact.phone}?text=${encodeURIComponent(text)}`;
}

/** A person's own unsubscribe link: they leave this host's list for good. */
export async function unsubscribeByToken(db: Db, token: string, now: Date): Promise<{ hostId: string } | null> {
  if (!/^[0-9a-f]{36}$/.test(token)) return null;
  const { rows: [r] } = await db.query(
    "update wa_marketing_contacts set opted_out_at = coalesce(opted_out_at, $2) where unsubscribe_token = $1 returning host_id", [token, now]);
  return r ? { hostId: r.host_id } : null;
}

async function optOutPhone(db: Db, hostId: string, phone: string, now: Date): Promise<void> {
  await db.query("update wa_marketing_contacts set opted_out_at = coalesce(opted_out_at, $3) where host_id = $1 and phone = $2", [hostId, phone, now]);
}

// ---------- Campaigns ----------

/** Meta refuses a template value with a new line, a tab or more than four spaces in a row. */
const PARAM_OK = (v: string) => v.length >= 1 && v.length <= 1000 && !/[\n\t]/.test(v) && !/ {5,}/.test(v);

/**
 * Queues one approved template to every person on the list who hasn't opted out. `params` fill the body's {{1}}, {{2}} …;
 * a value may use {name} (the person's first name) and {unsubscribe} (their own unsubscribe link).
 */
export async function startCampaign(
  db: Db, hostId: string, template: MarketingTemplate, params: string[], now: Date,
): Promise<{ id: string; recipients: number }> {
  if (!(await termsAccepted(db, hostId))) throw new MarketingError("terms", TERMS_NEEDED);
  if (!(await getAccount(db, hostId))) throw new MarketingError("not_connected", "No WhatsApp number connected");
  const values = params.map((p) => p.trim());
  if (values.length !== template.params || !values.every(PARAM_OK)) throw new MarketingError("invalid", "params");
  const { rows: [c] } = await db.query(
    `insert into wa_campaigns (host_id, template_name, template_language, body_params) values ($1, $2, $3, $4) returning id`,
    [hostId, template.name, template.language, JSON.stringify(values)]);
  const ins = await db.query(
    `insert into wa_campaign_messages (campaign_id, host_id, contact_id, send_after)
     select $1, $2, id, $3 from wa_marketing_contacts where host_id = $2 and opted_out_at is null`, [c.id, hostId, now]);
  const recipients = ins.rowCount ?? 0;
  if (recipients === 0) {
    await db.query("delete from wa_campaigns where id = $1", [c.id]);
    throw new MarketingError("no_contacts", "Nobody on the list");
  }
  await db.query("update wa_campaigns set recipients = $2 where id = $1", [c.id, recipients]);
  return { id: c.id, recipients };
}

export interface CampaignRow {
  id: string; templateName: string; status: string; recipients: number; createdAt: Date;
  counts: { queued: number; sent: number; delivered: number; read: number; failed: number; skipped: number };
}

export async function listCampaigns(db: Db, hostId: string, limit = 20): Promise<CampaignRow[]> {
  const { rows } = await db.query(
    `select c.id, c.template_name, c.status, c.recipients, c.created_at,
       count(m.*) filter (where m.status = 'queued')::int as queued, count(m.*) filter (where m.status = 'sent')::int as sent,
       count(m.*) filter (where m.status = 'delivered')::int as delivered, count(m.*) filter (where m.status = 'read')::int as read,
       count(m.*) filter (where m.status = 'failed')::int as failed, count(m.*) filter (where m.status = 'skipped')::int as skipped
     from wa_campaigns c left join wa_campaign_messages m on m.campaign_id = c.id
     where c.host_id = $1 group by c.id order by c.created_at desc limit $2`, [hostId, limit]);
  return rows.map((r) => ({
    id: r.id, templateName: r.template_name, status: r.status, recipients: r.recipients, createdAt: r.created_at,
    counts: { queued: r.queued, sent: r.sent, delivered: r.delivered, read: r.read, failed: r.failed, skipped: r.skipped },
  }));
}

export interface CampaignDeps { pool: pg.Pool; key: Buffer; baseUrl: string; fetchFn?: typeof fetch; graphBaseUrl?: string }

const firstName = (name: string | null) => (name?.trim().split(/\s+/)[0] ?? "").slice(0, 60) || "there";

/**
 * Sends what is due, host by host: at most PER_RUN a run and DAILY_CAP a rolling day each. A person who opted out after
 * the campaign was queued is skipped. A 5xx or rate limit is tried again later, up to MAX_ATTEMPTS; anything else fails.
 */
export async function runCampaigns(deps: CampaignDeps, now: Date): Promise<{ sent: number; failed: number; skipped: number }> {
  const { pool, key } = deps;
  const result = { sent: 0, failed: 0, skipped: 0 };
  const { rows: hosts } = await pool.query("select distinct host_id from wa_campaign_messages where status = 'queued' and send_after <= $1 limit 50", [now]);
  for (const { host_id: hostId } of hosts) {
    const creds = await credsFor(pool, key, hostId).catch(() => null);
    const allowed = await termsAccepted(pool, hostId);
    if (!creds || !allowed) {
      const why = creds ? TERMS_NEEDED : "WhatsApp number not connected";
      const { rowCount } = await pool.query("update wa_campaign_messages set status = 'skipped', last_error = $2, updated_at = $3 where host_id = $1 and status = 'queued'", [hostId, why, now]);
      result.skipped += rowCount ?? 0;
      await finishCampaigns(pool, hostId, now);
      continue;
    }
    const { rows: [{ n }] } = await pool.query("select count(*)::int as n from wa_campaign_messages where host_id = $1 and sent_at > $2", [hostId, new Date(now.getTime() - DAY_MS)]);
    const take = Math.min(PER_RUN, DAILY_CAP - n);
    if (take <= 0) continue;
    const client = await pool.connect();
    try {
      await client.query("begin");
      const { rows: due } = await client.query(
        `select m.id, m.attempts, k.phone, k.name, k.opted_out_at, k.unsubscribe_token, c.template_name, c.template_language, c.body_params
         from wa_campaign_messages m join wa_marketing_contacts k on k.id = m.contact_id join wa_campaigns c on c.id = m.campaign_id
         where m.host_id = $1 and m.status = 'queued' and m.send_after <= $2 and c.status = 'sending'
         order by m.send_after, m.id limit $3 for update of m skip locked`, [hostId, now, take]);
      for (const m of due) {
        if (m.opted_out_at) {
          await client.query("update wa_campaign_messages set status = 'skipped', last_error = 'opted out', updated_at = $2 where id = $1", [m.id, now]);
          result.skipped++;
          continue;
        }
        const unsubscribe = `${deps.baseUrl.replace(/\/+$/, "")}/w/${m.unsubscribe_token}`;
        const parameters = (m.body_params as string[]).map((v) => ({ type: "text", text: v.replaceAll("{name}", firstName(m.name)).replaceAll("{unsubscribe}", unsubscribe) }));
        const body = {
          messaging_product: "whatsapp", recipient_type: "individual", to: m.phone, type: "template",
          template: { name: m.template_name, language: { code: m.template_language }, ...(parameters.length ? { components: [{ type: "body", parameters }] } : {}) },
        };
        try {
          const { id } = await sendWhatsApp({ phoneNumberId: creds.phoneNumberId, accessToken: creds.accessToken, appSecret: "", verifyToken: "", baseUrl: graph(deps.graphBaseUrl) }, body, deps.fetchFn);
          await client.query("update wa_campaign_messages set status = 'sent', provider_id = $2, sent_at = $3, attempts = attempts + 1, last_error = null, updated_at = $3 where id = $1", [m.id, id, now]);
          result.sent++;
        } catch (error) {
          const retry = error instanceof WhatsAppError && error.retryable && m.attempts + 1 < MAX_ATTEMPTS;
          const message = ((error as Error).message ?? "send failed").slice(0, 300);
          if (retry) {
            await client.query("update wa_campaign_messages set attempts = attempts + 1, last_error = $2, send_after = $3, updated_at = $4 where id = $1",
              [m.id, message, new Date(now.getTime() + RETRY_MS), now]);
          } else {
            await client.query("update wa_campaign_messages set status = 'failed', attempts = attempts + 1, last_error = $2, updated_at = $3 where id = $1", [m.id, message, now]);
          }
          if (!retry) result.failed++;
        }
      }
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    await finishCampaigns(pool, hostId, now);
  }
  return result;
}

async function finishCampaigns(db: Db, hostId: string, now: Date): Promise<void> {
  await db.query(
    `update wa_campaigns c set status = 'done', finished_at = $2 where c.host_id = $1 and c.status = 'sending'
       and not exists (select 1 from wa_campaign_messages m where m.campaign_id = c.id and m.status = 'queued')`, [hostId, now]);
}

// ---------- The host's webhook: opt-outs and delivery ----------

/** Meta's webhook check (GET): echoes the challenge when the verify token matches the host's. */
export async function verifyMarketingWebhook(db: Db, token: string, mode: string | null, verifyToken: string | null, challenge: string | null): Promise<string | null> {
  if (!/^[0-9a-f]{48}$/.test(token) || mode !== "subscribe" || !verifyToken || !challenge) return null;
  const { rows: [r] } = await db.query("select verify_token from wa_marketing_accounts where webhook_token = $1", [token]);
  return r && r.verify_token === verifyToken ? challenge.slice(0, 200) : null;
}

const STATUS_RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3 };

/**
 * A signed event from the host's WhatsApp number: STOP replies and Meta's "Stop promotions" button take the person off
 * the list; delivery statuses update the campaign's counts. Returns false when the signature doesn't check out.
 */
export async function handleMarketingWebhook(db: Db, key: Buffer, token: string, rawBody: string, signature: string | null, now: Date): Promise<boolean> {
  if (!/^[0-9a-f]{48}$/.test(token)) return false;
  const { rows: [r] } = await db.query("select host_id from wa_marketing_accounts where webhook_token = $1", [token]);
  if (!r) return false;
  const creds = await credsFor(db, key, r.host_id);
  if (!creds || !verifyWebhookSignature(creds.appSecret, rawBody, signature)) return false;
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return true;
  }
  for (const entry of (payload as { entry?: unknown[] })?.entry ?? []) {
    for (const change of (entry as { changes?: { value?: Record<string, unknown> }[] }).changes ?? []) {
      const value = change.value ?? {};
      for (const m of (value.messages as { from?: unknown; type?: unknown; text?: { body?: unknown }; button?: { text?: unknown; payload?: unknown } }[] | undefined) ?? []) {
        if (typeof m.from !== "string") continue;
        const said = m.type === "text" ? m.text?.body : m.type === "button" ? (m.button?.payload ?? m.button?.text) : null;
        if (typeof said === "string" && (isStop(said) || /^stop promotions$/i.test(said.trim()))) {
          const phone = m.from.replace(/\D/g, "");
          await optOutPhone(db, r.host_id, phone, now);
          // B36: booking messages from this host's number stop too. Someone never on the list is added already opted out,
          // so the opt-out holds for their later bookings.
          if (/^[0-9]{8,15}$/.test(phone)) await db.query(
            `insert into wa_marketing_contacts (host_id, phone, consent, opted_in_at, opted_out_at) values ($1, $2, $3, $4, $4)
             on conflict (host_id, phone) do nothing`, [r.host_id, phone, "Replied STOP to the host's WhatsApp number", now]);
          await db.query(
            `update notifications set status = 'skipped', last_error = 'guest opted out of the host''s WhatsApp messages', updated_at = $3
             where user_id = $1 and channel = 'whatsapp' and recipient = $2 and status = 'queued'`, [r.host_id, phone, now]);
        }
      }
      for (const s of (value.statuses as { id?: unknown; status?: unknown; errors?: { code?: unknown }[] }[] | undefined) ?? []) {
        if (typeof s.id !== "string" || typeof s.status !== "string") continue;
        if (s.status === "failed") {
          const code = s.errors?.[0]?.code;
          const error = `WhatsApp delivery failed${typeof code === "number" ? ` (code ${code})` : ""}`;
          await db.query("update wa_campaign_messages set status = 'failed', last_error = $3, updated_at = $4 where host_id = $1 and provider_id = $2",
            [r.host_id, s.id, error, now]);
          // B36: a booking message from the host's number that didn't arrive goes as a text instead, if the guest ticked that.
          const { rows: failed } = await db.query(
            `update notifications set status = 'failed', last_error = $3, updated_at = $4
             where user_id = $1 and channel = 'whatsapp' and provider_message_id = $2 and sent_from = 'host' returning id`, [r.host_id, s.id, error, now]);
          for (const f of failed) await queueSmsFallback(db, f.id as string, now);
        } else if (STATUS_RANK[s.status]) {
          // Statuses can arrive out of order: never move a message back from read to delivered.
          const lower = Object.keys(STATUS_RANK).filter((k) => STATUS_RANK[k] < STATUS_RANK[s.status as string]);
          await db.query("update wa_campaign_messages set status = $3, updated_at = $4 where host_id = $1 and provider_id = $2 and status = any($5::text[])",
            [r.host_id, s.id, s.status, now, lower]);
        }
      }
    }
  }
  return true;
}
