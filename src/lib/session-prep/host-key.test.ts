// B28: a host's own AI key for session prep, and custom headers on webhooks. Real Postgres (only with
// TEST_DATABASE_URL; its own database <name>_byo, dropped and recreated each run) and fake providers: nothing leaves
// the machine. The keys below are made-up test values, not provider keys.
import { randomBytes } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "../../../scripts/migrate";
import { seed } from "../../../scripts/seed";
import { createPgStore } from "../data/pg-store";
import type { DataStore, EventType, User } from "../data/types";
import { addEndpoint, checkHeaders, listEndpoints, processWebhookDeliveries, queuePing, setEndpointHeaders, type Sender } from "../webhooks/webhooks";
import { hostKeyStatus, loadHostKey, maskKey, modelsForSavedKey, removeHostKey, saveHostKey, setHostModel } from "./host-key";
import { briefFor, PREP_MODEL, prepareDueBriefs, setPrep, type PrepClient } from "./prep";

const BASE = process.env.TEST_DATABASE_URL;
const HOUR = 3_600_000;
const KEY = randomBytes(32);
const CLAUDE_TEST_KEY = "test-claude-hostowned0123456789abcdWXYZ";
const OPENAI_TEST_KEY = "test-openai-hostowned0123456789abcdefghABCD";
const WRONG_TEST_KEY = "test-claude-wrongwrongwrongwrong0000";
const publicDns = async () => ["93.184.216.34"];

/** A fake of both providers' model lists and OpenAI's chat completions, answering only to the right key. */
function fakeProviders(opts: { chat?: (body: Record<string, unknown>) => Response } = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetchFn = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const h = new Headers(init.headers);
    if (url === "https://api.anthropic.com/v1/models") {
      return h.get("x-api-key") === CLAUDE_TEST_KEY ? json({ data: [{ id: "claude-haiku-5-5" }, { id: "claude-sonnet-5-5" }] }) : json({ error: {} }, 401);
    }
    if (h.get("authorization") !== `Bearer ${OPENAI_TEST_KEY}`) return json({ error: { code: "invalid_api_key" } }, 401);
    if (url === "https://api.openai.com/v1/models") return json({ data: [{ id: "gpt-mini-test" }, { id: "gpt-big-test" }, { id: "bad id with spaces" }] });
    if (url === "https://api.openai.com/v1/chat/completions") {
      const body = JSON.parse(String(init.body));
      return opts.chat?.(body) ?? json({ choices: [{ finish_reason: "stop", message: { content: "Ravi wants to plan the week." } }], usage: { prompt_tokens: 300, completion_tokens: 40 } });
    }
    return json({}, 404);
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

/** A fake Claude client on whatever key it was made with. */
function fakeAnthropic(reply: () => Partial<Anthropic.Message> | Error = () => ({})) {
  const made: string[] = [];
  const calls: unknown[] = [];
  const anthropicFor = (apiKey: string): PrepClient => {
    made.push(apiKey);
    return {
      messages: {
        async create(params) {
          calls.push(params);
          const r = reply();
          if (r instanceof Error) throw r;
          return {
            id: "msg", type: "message", role: "assistant", model: PREP_MODEL, stop_reason: "end_turn", stop_sequence: null,
            content: [{ type: "text", text: "From the host's own Claude key.", citations: null }], usage: { input_tokens: 100, output_tokens: 20 }, ...r,
          } as unknown as Anthropic.Message;
        },
      },
    };
  };
  return { anthropicFor, made, calls };
}

describe.skipIf(!BASE)("own AI keys and webhook headers (TEST_DATABASE_URL)", () => {
  let pool: pg.Pool;
  let store: DataStore;
  let priya: User;
  let arun: User;
  let intro: EventType;
  const plan = (u: User, p: string) => pool.query("insert into subscriptions (user_id, plan, status) values ($1, $2, 'active') on conflict (user_id) do update set plan = $2, status = 'active'", [u.id, p]);
  let n = 0;
  const book = (startAt: Date) => store.createBooking({
    eventTypeId: intro.id, startAt, idempotencyKey: `byo-${++n}-${Date.now()}`,
    invitee: { name: "Ravi Kumar", email: `ravi${n}@example.com`, timezone: "Asia/Kolkata", phone: null, answers: [{ questionId: "q", label: "Goal", answer: "Plan the week" }] },
  });

  beforeAll(async () => {
    const u = new URL(BASE!);
    const name = `${u.pathname.slice(1)}_byo`;
    if (!/^[a-z0-9_]*test[a-z0-9_]*$/.test(name)) throw new Error(`TEST_DATABASE_URL must name a test database, got "${name}"`);
    u.pathname = `/${name}`;
    const admin = new URL(BASE!);
    admin.pathname = "/postgres";
    const c = new pg.Client({ connectionString: admin.toString() });
    await c.connect();
    try {
      await c.query(`drop database if exists ${name} with (force)`);
      await c.query(`create database ${name}`);
    } finally {
      await c.end();
    }
    await migrate(u.toString());
    await seed(u.toString());
    pool = new pg.Pool({ connectionString: u.toString() });
    store = createPgStore(pool);
    priya = (await store.getUserBySlug("priya"))!;
    arun = (await store.getUserBySlug("arun"))!;
    intro = (await store.listEventTypes(priya.id)).find((e) => e.slug === "intro")!;
    await pool.query("delete from calendar_connections");
  });
  afterAll(async () => {
    await pool?.end();
  });
  beforeEach(async () => {
    await pool.query("delete from host_ai_keys; delete from session_briefs");
    await pool.query("update bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'host' where status = 'confirmed'");
    await plan(priya, "solo");
    await plan(arun, "solo");
  });

  it("checks the key with the provider, saves it sealed, and shows only its last 4 characters", async () => {
    const p = fakeProviders();
    const models = await saveHostKey(pool, KEY, priya.id, "anthropic", `  ${CLAUDE_TEST_KEY}  `, new Date(), p.fetchFn);
    expect(models).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5"]);
    const status = await hostKeyStatus(pool, priya.id);
    expect(status).toMatchObject({ provider: "anthropic", last4: "WXYZ", model: null, lastError: null });
    expect(JSON.stringify(status)).not.toContain(CLAUDE_TEST_KEY);
    expect(maskKey(status!.last4)).toBe("…WXYZ");
    // The stored column never holds the key in the clear.
    const { rows: [row] } = await pool.query("select encode(key_sealed, 'escape') as esc from host_ai_keys where host_id = $1", [priya.id]);
    expect(row.esc).not.toContain(CLAUDE_TEST_KEY);
    expect((await loadHostKey(pool, KEY, priya.id))?.apiKey).toBe(CLAUDE_TEST_KEY);
    await expect(loadHostKey(pool, randomBytes(32), priya.id)).rejects.toThrow();
    expect(await hostKeyStatus(pool, arun.id)).toBeNull();
  });

  it("refuses a free host, a bad shape, a refused key and an unreachable provider, saving nothing", async () => {
    const p = fakeProviders();
    await plan(priya, "free");
    await expect(saveHostKey(pool, KEY, priya.id, "anthropic", CLAUDE_TEST_KEY, new Date(), p.fetchFn)).rejects.toMatchObject({ code: "plan" });
    await plan(priya, "duo");
    await expect(saveHostKey(pool, KEY, priya.id, "gemini", CLAUDE_TEST_KEY, new Date(), p.fetchFn)).rejects.toMatchObject({ code: "invalid" });
    await expect(saveHostKey(pool, KEY, priya.id, "anthropic", "short", new Date(), p.fetchFn)).rejects.toMatchObject({ code: "invalid" });
    await expect(saveHostKey(pool, KEY, priya.id, "anthropic", WRONG_TEST_KEY, new Date(), p.fetchFn)).rejects.toMatchObject({ code: "refused" });
    const down = (async () => { throw new Error("ECONNRESET"); }) as unknown as typeof fetch;
    await expect(saveHostKey(pool, KEY, priya.id, "anthropic", CLAUDE_TEST_KEY, new Date(), down)).rejects.toMatchObject({ code: "unreachable" });
    expect(await hostKeyStatus(pool, priya.id)).toBeNull();
  });

  it("picks an OpenAI model only from those the key can use", async () => {
    const p = fakeProviders();
    await saveHostKey(pool, KEY, priya.id, "openai", OPENAI_TEST_KEY, new Date(), p.fetchFn);
    expect(await modelsForSavedKey(pool, KEY, priya.id, p.fetchFn)).toEqual(["gpt-big-test", "gpt-mini-test"]);
    await expect(setHostModel(pool, KEY, priya.id, "gpt-made-up", new Date(), p.fetchFn)).rejects.toMatchObject({ code: "model" });
    await setHostModel(pool, KEY, priya.id, "gpt-mini-test", new Date(), p.fetchFn);
    expect((await hostKeyStatus(pool, priya.id))?.model).toBe("gpt-mini-test");
    await expect(setHostModel(pool, KEY, arun.id, "gpt-mini-test", new Date(), p.fetchFn)).rejects.toMatchObject({ code: "not_set" });
  });

  it("makes the host's briefs with their own Claude key, never Hourhand's", async () => {
    const now = new Date();
    await saveHostKey(pool, KEY, priya.id, "anthropic", CLAUDE_TEST_KEY, now, fakeProviders().fetchFn);
    await setPrep(pool, priya.id, true, now);
    const b = await book(new Date(now.getTime() + 3 * HOUR));
    const own = fakeAnthropic();
    const hourhand = fakeAnthropic();
    expect(await prepareDueBriefs(pool, hourhand.anthropicFor("platform"), now, { sealKey: KEY, anthropicFor: own.anthropicFor })).toBe(1);
    expect(own.made).toEqual([CLAUDE_TEST_KEY]);
    expect(hourhand.calls).toHaveLength(0);
    expect(await briefFor(pool, priya.id, b.id)).toMatchObject({ status: "ready", text: "From the host's own Claude key." });
  });

  it("works with no Hourhand key on the server, but only for hosts with their own key", async () => {
    const now = new Date();
    await saveHostKey(pool, KEY, priya.id, "anthropic", CLAUDE_TEST_KEY, now, fakeProviders().fetchFn);
    await setPrep(pool, priya.id, true, now);
    await setPrep(pool, arun.id, true, now);
    const arunIntro = (await store.listEventTypes(arun.id))[0];
    const mine = await book(new Date(now.getTime() + 2 * HOUR));
    const theirs = await store.createBooking({ eventTypeId: arunIntro.id, startAt: new Date(now.getTime() + 2 * HOUR), idempotencyKey: `byo-arun-${Date.now()}`, invitee: { name: "Leela", email: "leela@example.com", timezone: "Asia/Kolkata", phone: null, answers: [{ questionId: "q", label: "Goal", answer: "x" }] } });
    const own = fakeAnthropic();
    expect(await prepareDueBriefs(pool, null, now, { sealKey: KEY, anthropicFor: own.anthropicFor })).toBe(1);
    expect(await briefFor(pool, priya.id, mine.id)).toMatchObject({ status: "ready" });
    expect(await briefFor(pool, arun.id, theirs.id)).toBeNull();
    expect(await prepareDueBriefs(pool, null, now, {})).toBe(0);
  });

  it("records a refused key for the host and does not fall back to Hourhand's key", async () => {
    const now = new Date();
    await saveHostKey(pool, KEY, priya.id, "anthropic", CLAUDE_TEST_KEY, now, fakeProviders().fetchFn);
    await setPrep(pool, priya.id, true, now);
    const b = await book(new Date(now.getTime() + 4 * HOUR));
    const own = fakeAnthropic(() => new Anthropic.AuthenticationError(401, {}, "invalid x-api-key", new Headers()));
    const hourhand = fakeAnthropic();
    await prepareDueBriefs(pool, hourhand.anthropicFor("platform"), now, { sealKey: KEY, anthropicFor: own.anthropicFor });
    expect(hourhand.calls).toHaveLength(0);
    expect(await briefFor(pool, priya.id, b.id)).toMatchObject({ status: "failed", reason: "API 401" });
    expect((await hostKeyStatus(pool, priya.id))?.lastError).toBe("refused");
    // The next working brief clears it.
    await book(new Date(now.getTime() + 5 * HOUR));
    await prepareDueBriefs(pool, hourhand.anthropicFor("platform"), now, { sealKey: KEY, anthropicFor: fakeAnthropic().anthropicFor });
    expect((await hostKeyStatus(pool, priya.id))?.lastError).toBeNull();
  });

  it("makes briefs through OpenAI with the chosen model and the same prompt, and handles a missing model and an empty account", async () => {
    const now = new Date();
    const p = fakeProviders();
    await saveHostKey(pool, KEY, priya.id, "openai", OPENAI_TEST_KEY, now, p.fetchFn);
    await setPrep(pool, priya.id, true, now);
    const first = await book(new Date(now.getTime() + 2 * HOUR));
    await prepareDueBriefs(pool, null, now, { sealKey: KEY, fetchFn: p.fetchFn });
    expect(await briefFor(pool, priya.id, first.id)).toMatchObject({ status: "skipped", reason: "no OpenAI model chosen" });

    await setHostModel(pool, KEY, priya.id, "gpt-mini-test", now, p.fetchFn);
    const second = await book(new Date(now.getTime() + 3 * HOUR));
    await prepareDueBriefs(pool, null, now, { sealKey: KEY, fetchFn: p.fetchFn });
    expect(await briefFor(pool, priya.id, second.id)).toMatchObject({ status: "ready", text: "Ravi wants to plan the week." });
    const chat = p.calls.filter((c) => c.url.endsWith("/chat/completions"));
    expect(chat).toHaveLength(1);
    const body = JSON.parse(String(chat[0].init.body));
    expect(body.model).toBe("gpt-mini-test");
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[1].content).toContain("Ravi");
    expect(body.messages[1].content).not.toContain("@example.com");
    const { rows: [row] } = await pool.query("select model, input_tokens from session_briefs where booking_id = $1", [second.id]);
    expect(row).toEqual({ model: "gpt-mini-test", input_tokens: 300 });

    const broke = fakeProviders({ chat: () => new Response(JSON.stringify({ error: { code: "insufficient_quota" } }), { status: 429 }) });
    const third = await book(new Date(now.getTime() + 4 * HOUR));
    await prepareDueBriefs(pool, null, now, { sealKey: KEY, fetchFn: broke.fetchFn });
    expect(await briefFor(pool, priya.id, third.id)).toMatchObject({ status: "failed" });
    expect((await hostKeyStatus(pool, priya.id))?.lastError).toBe("quota");

    // A plain rate limit is tried again on a later tick: no row written.
    const slow = fakeProviders({ chat: () => new Response("{}", { status: 429 }) });
    const fourth = await book(new Date(now.getTime() + 6 * HOUR));
    await expect(prepareDueBriefs(pool, null, now, { sealKey: KEY, fetchFn: slow.fetchFn })).rejects.toThrow("OpenAI rate limit");
    expect(await briefFor(pool, priya.id, fourth.id)).toBeNull();
  });

  it("removes the key", async () => {
    await saveHostKey(pool, KEY, priya.id, "anthropic", CLAUDE_TEST_KEY, new Date(), fakeProviders().fetchFn);
    await removeHostKey(pool, priya.id);
    expect(await hostKeyStatus(pool, priya.id)).toBeNull();
  });

  describe("webhook headers", () => {
    it("refuses bad names, our own headers, duplicates, line breaks and more than 3", () => {
      expect(checkHeaders([{ name: "Authorization", value: "Bearer abc" }, { name: "", value: "" }])).toEqual({ ok: true, headers: [{ name: "Authorization", value: "Bearer abc" }] });
      expect(checkHeaders([{ name: "X Api", value: "v" }])).toEqual({ ok: false, error: "bad_name" });
      expect(checkHeaders([{ name: "x".repeat(65), value: "v" }])).toEqual({ ok: false, error: "bad_name" });
      for (const name of ["Content-Type", "user-agent", "Host", "Hourhand-Signature", "hourhand-event", "Hourhand-Delivery", "Content-Length"]) {
        expect(checkHeaders([{ name, value: "v" }])).toEqual({ ok: false, error: "reserved" });
      }
      expect(checkHeaders([{ name: "X-A", value: "1" }, { name: "x-a", value: "2" }])).toEqual({ ok: false, error: "duplicate" });
      expect(checkHeaders([{ name: "X-A", value: "a\r\nX-Evil: 1" }])).toEqual({ ok: false, error: "bad_value" });
      expect(checkHeaders([{ name: "X-A", value: "" }])).toEqual({ ok: false, error: "bad_value" });
      expect(checkHeaders([{ name: "X-A", value: "v".repeat(1001) }])).toEqual({ ok: false, error: "bad_value" });
      expect(checkHeaders([1, 2, 3, 4].map((i) => ({ name: `X-${i}`, value: "v" })))).toEqual({ ok: false, error: "too_many" });
    });

    it("stores values sealed, lists only names, and sends them on every delivery, the ping included", async () => {
      const ep = await addEndpoint(pool, priya.id, "https://hooks.example.com/crm", ["booking.created"], { key: KEY, lookup: publicDns });
      if (!ep.ok) throw new Error("add failed");
      expect(await setEndpointHeaders(pool, priya.id, ep.id, [{ name: "Authorization", value: "Bearer crm-token-123" }, { name: "X-Team", value: "sales" }], KEY)).toEqual({ ok: true });
      expect((await listEndpoints(pool, priya.id)).find((e) => e.id === ep.id)?.headerNames).toEqual(["Authorization", "X-Team"]);
      const { rows: [row] } = await pool.query("select encode(headers_sealed, 'escape') as esc from webhook_endpoints where id = $1", [ep.id]);
      expect(row.esc).not.toContain("crm-token-123");
      await expect(setEndpointHeaders(pool, arun.id, ep.id, [], KEY)).rejects.toMatchObject({ name: "NotFoundError" });

      await queuePing(pool, priya.id, ep.id, new Date());
      const sent: Record<string, string>[] = [];
      const send: Sender = async (_url, _body, headers) => { sent.push(headers); return { status: 200, error: null }; };
      await processWebhookDeliveries(pool, new Date(), send, KEY);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ Authorization: "Bearer crm-token-123", "X-Team": "sales", "Hourhand-Event": "ping" });
      expect(sent[0]["Hourhand-Signature"]).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);

      await setEndpointHeaders(pool, priya.id, ep.id, [], KEY);
      expect((await listEndpoints(pool, priya.id)).find((e) => e.id === ep.id)?.headerNames).toEqual([]);
      await queuePing(pool, priya.id, ep.id, new Date());
      await processWebhookDeliveries(pool, new Date(), send, KEY);
      expect(sent[1].Authorization).toBeUndefined();
    });
  });
});
