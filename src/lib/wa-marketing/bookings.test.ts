// B36: booking messages from the host's own WhatsApp number, against real Postgres and a fake Meta Graph API (only with
// TEST_DATABASE_URL; uses its own database <name>_wab, dropped and recreated on every run).
import { createHmac, randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { migrate } from "../../../scripts/migrate";
import { seed } from "../../../scripts/seed";
import { createPgStore } from "../data/pg-store";
import type { DataStore, EventType, User } from "../data/types";
import { processDueNotifications } from "../jobs/worker";
import type { Mail } from "../mail/mailer";
import type { WhatsAppConfig } from "../whatsapp-cloud";
import { checkBookingTemplates, hostBookingsOn, readyLanguages, setBookingsEnabled } from "./bookings";
import { acceptTerms, connectAccount, DAILY_CAP, disconnectAccount, handleMarketingWebhook, getAccount } from "./marketing";

const BASE = process.env.TEST_DATABASE_URL;
const KEY = randomBytes(32);
const TOKEN = "EAAtesttoken_abcdefghijklmnopqrstuvwxyz0123";
const APP_SECRET = "0123456789abcdef0123456789abcdef";
const GRAPH = "https://graph.fake";
const platform: WhatsAppConfig = { phoneNumberId: "555", accessToken: "platform-token", appSecret: "platform-secret", verifyToken: "v", baseUrl: "https://graph.platform" };

type Tpl = { name: string; language: string; status: string; components: unknown[] };
const good = (name: string, language = "en"): Tpl => ({
  name, language, status: "APPROVED",
  components: [{ type: "BODY", text: "Hi {{1}}, your {{2}} with {{3}} is on {{4}}." }, { type: "BUTTONS", buttons: [{ type: "URL", text: "Manage booking", url: "https://hourhand.cloud/b/{{1}}" }] }],
});
const ALL_EN = [good("hh_booking_confirmed"), good("hh_booking_reminder"), good("hh_booking_changed")];

/** A fake Graph API for the host's number (and Hourhand's), recording every send by the number it went from. */
function fakeMeta(templates: () => Tpl[]) {
  const sent: { from: string; body: Record<string, unknown> }[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetchFn = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const auth = new Headers(init.headers).get("authorization");
    if (u.pathname.endsWith("/111222333") && (init.method ?? "GET") === "GET") return json({ display_phone_number: "+91 98450 00000", verified_name: "Priya Coaching" });
    if (u.pathname.endsWith("/999888777/message_templates")) return auth === `Bearer ${TOKEN}` ? json({ data: templates() }) : json({ error: { code: 190 } }, 401);
    const m = /\/([0-9]+)\/messages$/.exec(u.pathname);
    if (m && init.method === "POST") {
      sent.push({ from: m[1], body: JSON.parse(String(init.body)) });
      return json({ messages: [{ id: `wamid.${sent.length}` }] });
    }
    return json({ error: { code: 100 } }, 404);
  }) as unknown as typeof fetch;
  return { sent, fetchFn };
}

const sign = (raw: string) => `sha256=${createHmac("sha256", APP_SECRET).update(raw).digest("hex")}`;

describe.skipIf(!BASE)("WhatsApp booking messages from the host's number (Postgres)", () => {
  let pool: pg.Pool;
  let store: DataStore;
  let priya: User;
  let coaching: EventType;
  let templates: Tpl[] = ALL_EN;
  let n = 0;
  const meta = fakeMeta(() => templates);
  const mailer = { async send(m: Mail) { void m; return { id: "mail" }; } };
  const now = () => new Date();
  const setPlan = (plan: string) =>
    pool.query("insert into subscriptions (user_id, plan, status) values ($1, $2, 'active') on conflict (user_id) do update set plan = $2, status = 'active'", [priya.id, plan]);
  const connect = () => connectAccount(pool, KEY, priya.id, { wabaId: "999888777", phoneNumberId: "111222333", accessToken: TOKEN, appSecret: APP_SECRET }, meta.fetchFn, GRAPH);
  const turnOn = () => setBookingsEnabled(pool, KEY, priya.id, true, now(), meta.fetchFn, GRAPH);
  const run = (whatsapp: WhatsAppConfig | null = null) =>
    processDueNotifications(pool, mailer, { baseUrl: "https://hourhand.test", now: now(), whatsapp, fetch: meta.fetchFn, sealKey: KEY, graphBaseUrl: GRAPH });
  const book = async () => {
    n++;
    return store.createBooking({
      eventTypeId: coaching.id, startAt: new Date(Date.now() + 3 * 86_400_000 + n * 3 * 3_600_000), idempotencyKey: `wab-${n}`,
      invitee: { name: "Kiran Rao", email: `kiran${n}@example.in`, timezone: "Asia/Kolkata", phone: "+91 98765 43210", answers: [], whatsappOptIn: true },
    });
  };
  const waRows = async (bookingId: string) =>
    (await pool.query("select kind, status, last_error, sent_from, provider_message_id from notifications where booking_id = $1 and channel = 'whatsapp' order by kind", [bookingId])).rows;

  beforeAll(async () => {
    const u = new URL(BASE!);
    const name = `${u.pathname.slice(1)}_wab`;
    if (!/^[a-z0-9_]*test[a-z0-9_]*$/.test(name)) throw new Error(`TEST_DATABASE_URL must name a test database, got "${name}"`);
    u.pathname = `/${name}`;
    const admin = new URL(BASE!);
    admin.pathname = "/postgres";
    const client = new pg.Client({ connectionString: admin.toString() });
    await client.connect();
    try {
      await client.query(`drop database if exists ${name} with (force)`);
      await client.query(`create database ${name}`);
    } finally {
      await client.end();
    }
    await migrate(u.toString());
    await seed(u.toString());
    pool = new pg.Pool({ connectionString: u.toString() });
    store = createPgStore(pool);
    priya = (await store.getUserBySlug("priya"))!;
    coaching = (await store.listEventTypes(priya.id)).find((e) => e.slug === "coaching")!;
  });
  afterAll(async () => {
    await pool?.end();
  });
  beforeEach(async () => {
    meta.sent.length = 0;
    templates = ALL_EN;
    await pool.query("delete from notifications; delete from whatsapp_opt_outs; delete from wa_campaigns; delete from wa_marketing_contacts; delete from wa_marketing_accounts; delete from wa_marketing_terms");
    await setPlan("free");
    await acceptTerms(pool, priya.id, now());
  });

  it("says which booking templates are ready, per language, and why the rest aren't", async () => {
    await connect();
    templates = [
      good("hh_booking_confirmed", "en_US"),
      { ...good("hh_booking_reminder"), status: "PENDING" },
      { ...good("hh_booking_changed"), components: [{ type: "BODY", text: "Hi {{1}}" }] },
      good("hh_booking_confirmed", "hi"),
      good("someone_elses", "en"),
    ];
    const check = await checkBookingTemplates(pool, KEY, priya.id, meta.fetchFn, GRAPH);
    expect(check).toEqual({
      hh_booking_confirmed: { en: "ok", hi: "ok" },
      hh_booking_reminder: { en: "pending", hi: "missing" },
      hh_booking_changed: { en: "wrong_shape", hi: "missing" },
    });
    expect(readyLanguages(check)).toEqual([]);
  });

  it("turns on only with the terms, a connected number and all three English templates approved", async () => {
    await expect(turnOn()).rejects.toMatchObject({ code: "not_connected" });
    await connect();
    templates = ALL_EN.slice(0, 2);
    expect((await turnOn()).enabled).toBe(false);
    expect(await hostBookingsOn(pool, priya.id)).toBe(false);
    templates = ALL_EN;
    expect((await turnOn()).enabled).toBe(true);
    expect(await hostBookingsOn(pool, priya.id)).toBe(true);
    await pool.query("delete from wa_marketing_terms");
    await expect(turnOn()).rejects.toMatchObject({ code: "terms" });
    await disconnectAccount(pool, priya.id, now());
    expect(await hostBookingsOn(pool, priya.id)).toBe(false);
  });

  it("queues and sends from the host's number on the free plan when Hourhand's number isn't set up", async () => {
    await connect();
    await turnOn();
    const b = await book();
    expect((await waRows(b.id)).map((r) => r.kind)).toEqual(["booked_guest", "reminder_guest"]);
    await run();
    expect(meta.sent).toHaveLength(1);
    expect(meta.sent[0]).toMatchObject({ from: "111222333", body: { to: "919876543210", template: { name: "hh_booking_confirmed", language: { code: "en" } } } });
    expect((await waRows(b.id)).find((r) => r.kind === "booked_guest")).toMatchObject({ status: "sent", sent_from: "host" });
  });

  it("falls back to Hourhand's number when the host's is off or over its daily cap, within the host's plan", async () => {
    // Hourhand's own number is set up here, so a booking queues WhatsApp even with the host's number off.
    const env = { WHATSAPP_PHONE_NUMBER_ID: platform.phoneNumberId, WHATSAPP_ACCESS_TOKEN: platform.accessToken, WHATSAPP_APP_SECRET: platform.appSecret, WHATSAPP_VERIFY_TOKEN: platform.verifyToken };
    Object.assign(process.env, env);
    onTestFinished(() => { for (const k of Object.keys(env)) delete process.env[k]; });
    await setPlan("solo");
    const off = await book();
    await run(platform);
    expect(meta.sent.map((s) => s.from)).toEqual(["555"]);
    expect((await waRows(off.id)).find((r) => r.kind === "booked_guest")).toMatchObject({ status: "sent", sent_from: "hourhand" });

    await connect();
    await turnOn();
    await pool.query(
      `insert into notifications (user_id, channel, kind, recipient, send_at, status, sent_at, sent_from, dedupe_key)
       select $1, 'whatsapp', 'booked_guest', '91', now(), 'sent', now(), 'host', 'filler:' || g from generate_series(1, $2::int) g`, [priya.id, DAILY_CAP]);
    meta.sent.length = 0;
    await book();
    await run(platform);
    expect(meta.sent.map((s) => s.from)).toEqual(["555"]);

    await setPlan("free");
    const nowhere = await book();
    await run(platform);
    expect((await waRows(nowhere.id)).find((r) => r.kind === "booked_guest")).toMatchObject({ status: "skipped" });
    expect((await waRows(nowhere.id)).find((r) => r.kind === "booked_guest")!.last_error).toMatch(/^daily WhatsApp limit on the host's number reached/);
  });

  it("a STOP to the host's number stops their booking messages; a failed one is recorded", async () => {
    await connect();
    await turnOn();
    const account = (await getAccount(pool, priya.id))!;
    const b = await book();
    await run();
    const failed = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: "wamid.1", status: "failed", errors: [{ code: 131049 }] }] } }] }] });
    expect(await handleMarketingWebhook(pool, KEY, account.webhookToken, failed, sign(failed), now())).toBe(true);
    expect((await waRows(b.id)).find((r) => r.kind === "booked_guest")).toMatchObject({ status: "failed", last_error: "WhatsApp delivery failed (code 131049)" });

    const stop = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: "919876543210", type: "text", text: { body: "STOP" } }] } }] }] });
    expect(await handleMarketingWebhook(pool, KEY, account.webhookToken, stop, sign("x"), now())).toBe(false);
    expect(await handleMarketingWebhook(pool, KEY, account.webhookToken, stop, sign(stop), now())).toBe(true);
    expect((await waRows(b.id)).find((r) => r.kind === "reminder_guest")).toMatchObject({ status: "skipped", last_error: "guest opted out of the host's WhatsApp messages" });
    const later = await book();
    meta.sent.length = 0;
    await run();
    expect(meta.sent).toHaveLength(0);
    expect((await waRows(later.id)).find((r) => r.kind === "booked_guest")).toMatchObject({ status: "skipped", last_error: "guest opted out of the host's WhatsApp messages" });
  });
});
