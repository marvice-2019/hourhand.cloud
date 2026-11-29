// B27: WhatsApp campaigns, against real Postgres and a fake Meta Graph API (only with TEST_DATABASE_URL; uses its own
// database <name>_wam, dropped and recreated on every run).
import { createHmac, randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "../../../scripts/migrate";
import { seed } from "../../../scripts/seed";
import { createPgStore } from "../data/pg-store";
import type { User } from "../data/types";
import {
  acceptTerms, bodyParamCount, connectAccount, freeSendLink, contactCounts, DAILY_CAP, disconnectAccount, getAccount, handleMarketingWebhook, importContacts,
  listCampaigns, listTemplates, PER_RUN, runCampaigns, startCampaign, unsubscribeByToken, termsAccepted, TERMS_VERSION, verifyMarketingWebhook, type MarketingTemplate,
} from "./marketing";

const BASE = process.env.TEST_DATABASE_URL;
const KEY = randomBytes(32);
const TOKEN = "EAAtesttoken_abcdefghijklmnopqrstuvwxyz0123";
const APP_SECRET = "0123456789abcdef0123456789abcdef";
const GRAPH = "https://graph.fake";

/** A fake Graph API: one phone number, a few templates, and a messages endpoint that records sends or fails on cue. */
function fakeMeta(opts: { failFor?: (to: string) => number | null } = {}) {
  const sent: { to: string; body: Record<string, unknown> }[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetchFn = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    if (new Headers(init.headers).get("authorization") !== `Bearer ${TOKEN}`) return json({ error: { code: 190 } }, 401);
    if (u.pathname.endsWith("/111222333") && (init.method ?? "GET") === "GET") return json({ display_phone_number: "+91 98450 00000", verified_name: "Priya Coaching" });
    if (u.pathname.endsWith("/999888777/message_templates")) {
      return json({ data: [
        { name: "diwali_offer", language: "en", status: "APPROVED", category: "MARKETING", components: [{ type: "BODY", text: "Hi {{1}}, {{2}}" }, { type: "FOOTER", text: "Reply STOP to opt out" }] },
        { name: "pending_one", language: "en", status: "PENDING", category: "MARKETING", components: [{ type: "BODY", text: "x" }] },
        { name: "utility_one", language: "en", status: "APPROVED", category: "UTILITY", components: [{ type: "BODY", text: "x" }] },
        { name: "image_header", language: "en", status: "APPROVED", category: "MARKETING", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "x" }] },
      ] });
    }
    if (u.pathname.endsWith("/111222333/messages") && init.method === "POST") {
      const body = JSON.parse(String(init.body));
      const code = opts.failFor?.(body.to) ?? null;
      if (code) return json({ error: { code: code === 429 ? 130429 : 131026 } }, code);
      sent.push({ to: body.to, body });
      return json({ messages: [{ id: `wamid.${sent.length}` }] });
    }
    return json({ error: { code: 100 } }, 404);
  }) as unknown as typeof fetch;
  return { sent, fetchFn };
}

const sign = (raw: string) => `sha256=${createHmac("sha256", APP_SECRET).update(raw).digest("hex")}`;

describe.skipIf(!BASE)("WhatsApp campaigns (Postgres)", () => {
  let pool: pg.Pool;
  let priya: User;
  let template: MarketingTemplate;
  const now = new Date("2031-05-01T04:00:00Z");
  const setPlan = (plan: string) =>
    pool.query("insert into subscriptions (user_id, plan, status) values ($1, $2, 'active') on conflict (user_id) do update set plan = $2, status = 'active'", [priya.id, plan]);
  const connect = (fetchFn: typeof fetch) =>
    connectAccount(pool, KEY, priya.id, { wabaId: "999888777", phoneNumberId: "111222333", accessToken: TOKEN, appSecret: APP_SECRET }, fetchFn, GRAPH);
  const deps = (fetchFn: typeof fetch) => ({ pool, key: KEY, baseUrl: "https://hourhand.test", fetchFn, graphBaseUrl: GRAPH });

  beforeAll(async () => {
    const u = new URL(BASE!);
    const name = `${u.pathname.slice(1)}_wam`;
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
    priya = (await createPgStore(pool).getUserBySlug("priya"))!;
  });
  afterAll(async () => {
    await pool?.end();
  });
  beforeEach(async () => {
    await pool.query("delete from wa_campaigns; delete from wa_marketing_contacts; delete from wa_marketing_accounts; delete from wa_marketing_terms");
    await setPlan("free");
    await acceptTerms(pool, priya.id, now);
  });

  it("counts a template body's variables", () => {
    expect(bodyParamCount("Hi {{1}}, {{2}} and {{2}}")).toBe(2);
    expect(bodyParamCount("No variables")).toBe(0);
  });

  it("builds the free send-by-hand link with the person's own name and unsubscribe link, for the host to send themselves", () => {
    const link = freeSendLink({ id: "x", phone: "919845012345", name: "Asha Rao", unsubscribeToken: "a".repeat(36) }, "Hi {name}, 20% off. Leave: {unsubscribe}", "https://hourhand.test/");
    expect(link.startsWith("https://wa.me/919845012345?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toBe(`Hi Asha, 20% off. Leave: https://hourhand.test/w/${"a".repeat(36)}`);
  });

  it("connects the host's own number only when Meta accepts the token, and never keeps the token in the clear", async () => {
    const meta = fakeMeta();
    await expect(connectAccount(pool, KEY, priya.id, { wabaId: "999888777", phoneNumberId: "111222333", accessToken: "EAAwrong_abcdefghijklmnopqrstuvw", appSecret: APP_SECRET }, meta.fetchFn, GRAPH))
      .rejects.toMatchObject({ code: "meta" });
    await expect(connectAccount(pool, KEY, priya.id, { wabaId: "abc", phoneNumberId: "111222333", accessToken: TOKEN, appSecret: APP_SECRET }, meta.fetchFn, GRAPH))
      .rejects.toMatchObject({ code: "invalid" });
    const a = await connect(meta.fetchFn);
    expect(a).toMatchObject({ displayNumber: "+91 98450 00000", verifiedName: "Priya Coaching" });
    expect(a.webhookToken).toMatch(/^[0-9a-f]{48}$/);
    const { rows: [raw] } = await pool.query("select credentials_sealed::text as s from wa_marketing_accounts where host_id = $1", [priya.id]);
    expect(raw.s).not.toContain(TOKEN);
    expect(raw.s).not.toContain(APP_SECRET);
  });

  it("offers only approved marketing templates whose variables are all in the body", async () => {
    const meta = fakeMeta();
    await connect(meta.fetchFn);
    expect(await listTemplates(pool, KEY, priya.id, meta.fetchFn, GRAPH)).toEqual([{ name: "diwali_offer", language: "en", body: "Hi {{1}}, {{2}}", params: 2 }]);
  });

  it("imports only with the host's consent confirmation, and never brings back someone who opted out", async () => {
    await expect(importContacts(pool, priya.id, "Asha, 9845012345", false, now)).rejects.toMatchObject({ code: "invalid", message: "consent" });
    const r = await importContacts(pool, priya.id, "Asha Rao, 9845012345\n+44 7700 900123\nnot a phone\nRavi;98450 12346", true, now);
    expect(r).toEqual({ added: 3, already: 0, invalid: 1 });
    const { rows: [asha] } = await pool.query("select unsubscribe_token, name from wa_marketing_contacts where phone = '919845012345'");
    expect(asha.name).toBe("Asha Rao");
    expect(await unsubscribeByToken(pool, asha.unsubscribe_token, now)).toEqual({ hostId: priya.id });
    expect(await importContacts(pool, priya.id, "Asha, 9845012345", true, now)).toEqual({ added: 0, already: 1, invalid: 0 });
    expect(await contactCounts(pool, priya.id)).toEqual({ live: 2, optedOut: 1 });
  });

  it("works on the Free plan, but nothing can be added, connected, started or sent until the host agrees to the terms", async () => {
    const meta = fakeMeta();
    await connect(meta.fetchFn);
    [template] = await listTemplates(pool, KEY, priya.id, meta.fetchFn, GRAPH);
    await importContacts(pool, priya.id, "Asha, 9845012345", true, now);
    await startCampaign(pool, priya.id, template, ["{name}", "20% off this week"], now);
    await pool.query("update wa_marketing_terms set terms_version = 'older' where host_id = $1", [priya.id]);
    expect(await termsAccepted(pool, priya.id)).toBe(false);
    await expect(importContacts(pool, priya.id, "Ravi, 9845012346", true, now)).rejects.toMatchObject({ code: "terms" });
    await expect(connect(meta.fetchFn)).rejects.toMatchObject({ code: "terms" });
    await expect(startCampaign(pool, priya.id, template, ["{name}", "20% off this week"], now)).rejects.toMatchObject({ code: "terms" });
    expect(await runCampaigns(deps(meta.fetchFn), now)).toEqual({ sent: 0, failed: 0, skipped: 1 });
    expect(meta.sent).toHaveLength(0);
    await acceptTerms(pool, priya.id, now);
    const { rows: [row] } = await pool.query("select terms_version from wa_marketing_terms where host_id = $1", [priya.id]);
    expect(row.terms_version).toBe(TERMS_VERSION);
    expect(await startCampaign(pool, priya.id, template, ["{name}", "20% off this week"], now)).toMatchObject({ recipients: 1 });
  });

  it("starts a campaign only with a connected number and the right values", async () => {
    const meta = fakeMeta();
    await connect(meta.fetchFn);
    [template] = await listTemplates(pool, KEY, priya.id, meta.fetchFn, GRAPH);
    await importContacts(pool, priya.id, "Asha, 9845012345", true, now);
    await expect(startCampaign(pool, priya.id, template, ["{name}"], now)).rejects.toMatchObject({ code: "invalid" });
    await expect(startCampaign(pool, priya.id, template, ["{name}", "two\nlines"], now)).rejects.toMatchObject({ code: "invalid" });
    expect(await startCampaign(pool, priya.id, template, ["{name}", "20% off this week"], now)).toMatchObject({ recipients: 1 });
  });

  it("sends each person their own first name and unsubscribe link, and skips someone who opted out after queueing", async () => {
    const meta = fakeMeta();
    await connect(meta.fetchFn);
    [template] = await listTemplates(pool, KEY, priya.id, meta.fetchFn, GRAPH);
    await importContacts(pool, priya.id, "Asha Rao, 9845012345\nRavi, 9845012346", true, now);
    await startCampaign(pool, priya.id, template, ["{name}", "Leave the list: {unsubscribe}"], now);
    await pool.query("update wa_marketing_contacts set opted_out_at = $1 where phone = '919845012346'", [now]);
    expect(await runCampaigns(deps(meta.fetchFn), now)).toEqual({ sent: 1, failed: 0, skipped: 1 });
    expect(meta.sent).toHaveLength(1);
    const { rows: [asha] } = await pool.query("select unsubscribe_token from wa_marketing_contacts where phone = '919845012345'");
    expect(meta.sent[0].body).toMatchObject({
      to: "919845012345", type: "template",
      template: { name: "diwali_offer", language: { code: "en" }, components: [{ type: "body", parameters: [
        { type: "text", text: "Asha" }, { type: "text", text: `Leave the list: https://hourhand.test/w/${asha.unsubscribe_token}` },
      ] }] },
    });
    expect((await listCampaigns(pool, priya.id))[0]).toMatchObject({ status: "done", counts: { sent: 1, skipped: 1 } });
  });

  it("sends at most PER_RUN a run and DAILY_CAP a rolling day, retries a rate limit and fails a refusal", async () => {
    const meta = fakeMeta({ failFor: (to) => (to === "919845000001" ? 429 : to === "919845000002" ? 400 : null) });
    await connect(meta.fetchFn);
    [template] = await listTemplates(pool, KEY, priya.id, meta.fetchFn, GRAPH);
    const lines = Array.from({ length: PER_RUN + 5 }, (_, i) => `98450${String(i + 1).padStart(5, "0")}`).join("\n");
    await importContacts(pool, priya.id, lines, true, now);
    await startCampaign(pool, priya.id, template, ["{name}", "hello"], now);
    // The two that fail go first, so they are always among this run's PER_RUN.
    await pool.query(
      "update wa_campaign_messages m set send_after = $1 from wa_marketing_contacts k where k.id = m.contact_id and k.phone in ('919845000001', '919845000002')",
      [new Date(now.getTime() - 60_000)]);
    const first = await runCampaigns(deps(meta.fetchFn), now);
    expect(first).toEqual({ sent: PER_RUN - 2, failed: 1, skipped: 0 });
    const { rows: [limited] } = await pool.query("select status, attempts, send_after from wa_campaign_messages m join wa_marketing_contacts k on k.id = m.contact_id where k.phone = '919845000001'");
    expect(limited).toMatchObject({ status: "queued", attempts: 1 });
    expect(limited.send_after.getTime()).toBeGreaterThan(now.getTime());
    // The day's cap: pretend the host already sent nearly DAILY_CAP today.
    await pool.query("update wa_campaign_messages set sent_at = $2 where host_id = $1 and status = 'sent'", [priya.id, now]);
    const extra = DAILY_CAP - (PER_RUN - 2) - 2;
    for (let i = 1; i <= extra; i++) {
      const { rows: [k] } = await pool.query("insert into wa_marketing_contacts (host_id, phone, consent, opted_in_at) values ($1, $2, 'x', $3) returning id", [priya.id, `91700000${String(i).padStart(4, "0")}`, now]);
      await pool.query("insert into wa_campaign_messages (campaign_id, host_id, contact_id, status, sent_at) select id, $1, $2, 'sent', $3 from wa_campaigns where host_id = $1", [priya.id, k.id, now]);
    }
    const capped = await runCampaigns(deps(meta.fetchFn), new Date(now.getTime() + 60_000));
    expect(capped.sent).toBe(2);
  });

  it("records STOP replies, Meta's stop button and delivery statuses from the host's signed webhook", async () => {
    const meta = fakeMeta();
    const a = await connect(meta.fetchFn);
    [template] = await listTemplates(pool, KEY, priya.id, meta.fetchFn, GRAPH);
    await importContacts(pool, priya.id, "Asha, 9845012345\nRavi, 9845012346", true, now);
    await startCampaign(pool, priya.id, template, ["{name}", "hi"], now);
    await runCampaigns(deps(meta.fetchFn), now);
    expect(await verifyMarketingWebhook(pool, a.webhookToken, "subscribe", a.verifyToken, "12345")).toBe("12345");
    expect(await verifyMarketingWebhook(pool, a.webhookToken, "subscribe", "wrong", "12345")).toBeNull();
    const raw = JSON.stringify({ entry: [{ changes: [{ value: {
      messages: [{ from: "919845012345", type: "text", text: { body: "STOP" } }, { from: "919845012346", type: "button", button: { text: "Stop promotions", payload: "Stop promotions" } }],
      statuses: [{ id: "wamid.1", status: "read" }, { id: "wamid.1", status: "delivered" }],
    } }] }] });
    expect(await handleMarketingWebhook(pool, KEY, a.webhookToken, raw, "sha256=" + "0".repeat(64), now)).toBe(false);
    expect(await handleMarketingWebhook(pool, KEY, a.webhookToken, raw, sign(raw), now)).toBe(true);
    expect(await contactCounts(pool, priya.id)).toEqual({ live: 0, optedOut: 2 });
    const { rows: [m] } = await pool.query("select status from wa_campaign_messages where provider_id = 'wamid.1'");
    expect(m.status).toBe("read");
  });

  it("disconnecting removes the number and stops what is still queued", async () => {
    const meta = fakeMeta();
    await connect(meta.fetchFn);
    [template] = await listTemplates(pool, KEY, priya.id, meta.fetchFn, GRAPH);
    await importContacts(pool, priya.id, "Asha, 9845012345", true, now);
    await startCampaign(pool, priya.id, template, ["{name}", "hi"], now);
    await disconnectAccount(pool, priya.id, now);
    expect(await getAccount(pool, priya.id)).toBeNull();
    expect((await listCampaigns(pool, priya.id))[0]).toMatchObject({ status: "cancelled", counts: { skipped: 1, queued: 0 } });
    expect(await runCampaigns(deps(meta.fetchFn), now)).toEqual({ sent: 0, failed: 0, skipped: 0 });
  });
});
