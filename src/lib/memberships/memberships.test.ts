// Memberships against real Postgres and a fake Razorpay Subscriptions API (only with TEST_DATABASE_URL; uses its own
// database <name>_mbr, dropped and recreated on every run). The parts that need no database run always.
import { createHmac, randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { migrate } from "../../../scripts/migrate";
import { seed } from "../../../scripts/seed";
import { LIMITS, type Plan } from "../billing/plans";
import { createPgStore } from "../data/pg-store";
import type { DataStore, EventType, User } from "../data/types";
import { processDueNotifications } from "../jobs/worker";
import type { Mail } from "../mail/mailer";
import { handleCancel } from "../manage";
import { keyPairAuth } from "../payments/host-razorpay";
import { cancelMembershipsBeforeClose, handleCancelMembership, handleJoin, membershipsAllowed, type MembershipDeps } from "./handlers";
import {
  createMembershipPlan, creditsLeft, membershipByToken, startMembership, stopMembershipForClose, validatePlanForm, type MembershipPlan, type PlanInput,
} from "./memberships";
import { parseRazorpayMembershipEvent, razorpayMembershipProvider, type MembershipProvider } from "./provider";
import { handleMembershipWebhook, webhookSecret } from "./webhook";
import { eraseClient, exportClient } from "../privacy/rights";
import { createCampaign, createCoupon, validateCampaignForm, validateCouponForm } from "../offers/manage";
import { couponUses } from "../offers/offers";
import { saveTaxProfile } from "../gst/invoices";

const BASE = process.env.TEST_DATABASE_URL;
const DAY = 86_400_000;
const auth = keyPairAuth("rzp_test_abcdefgh12", "k");

/**
 * Razorpay's plans and subscriptions endpoints, recording every call. Like Razorpay, it refuses (400) to cancel a
 * subscription that has already ended. failFor makes one subscription's cancel fail as if Razorpay were down (503);
 * refuse makes it refuse one that is still live (400).
 */
function fakeRazorpay() {
  const state = {
    plans: [] as Record<string, unknown>[], subs: new Map<string, Record<string, unknown>>(), cancels: [] as { id: string; atCycleEnd: boolean }[], fail: false,
    failFor: new Set<string>(), refuse: new Set<string>(),
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetchImpl = (async (url: string, init: RequestInit) => {
    if (state.fail) return json({ error: { code: "SERVER_ERROR", description: "down" } }, 503);
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(String(init.body)) : {};
    if (init.method === "POST" && path === "/v1/plans") {
      const plan = { id: `plan_${state.plans.length + 1}${Math.random().toString(36).slice(2, 8)}`, ...body };
      state.plans.push(plan);
      return json(plan);
    }
    if (init.method === "POST" && path === "/v1/subscriptions") {
      const id = `sub_${state.subs.size + 1}${Math.random().toString(36).slice(2, 8)}`;
      const sub = { id, status: "created", short_url: `https://rzp.io/i/${id}`, ...body };
      state.subs.set(id, sub);
      return json(sub);
    }
    const g = /^\/v1\/subscriptions\/([^/]+)$/.exec(path);
    if (g && init.method === "GET") {
      const sub = state.subs.get(decodeURIComponent(g[1]));
      return sub ? json(sub) : json({ error: { code: "BAD_REQUEST_ERROR", description: "no such subscription" } }, 400);
    }
    const c = /^\/v1\/subscriptions\/([^/]+)\/cancel$/.exec(path);
    if (c && init.method === "POST") {
      const sub = state.subs.get(decodeURIComponent(c[1]));
      if (!sub) return json({ error: { code: "BAD_REQUEST_ERROR", description: "no such subscription" } }, 400);
      if (state.failFor.has(sub.id as string)) return json({ error: { code: "SERVER_ERROR", description: "down" } }, 503);
      if (state.refuse.has(sub.id as string) || ["cancelled", "completed", "expired"].includes(sub.status as string)) {
        return json({ error: { code: "BAD_REQUEST_ERROR", description: "Subscription is not cancellable in its current status" } }, 400);
      }
      state.cancels.push({ id: sub.id as string, atCycleEnd: body.cancel_at_cycle_end === true });
      if (!body.cancel_at_cycle_end) sub.status = "cancelled";
      return json(sub);
    }
    return json({ error: { code: "BAD_REQUEST_ERROR", description: `unexpected ${init.method} ${path}` } }, 400);
  }) as unknown as typeof fetch;
  return { state, provider: razorpayMembershipProvider(auth, { baseUrl: "https://rp.fake", fetchImpl }) };
}

describe("membership form", () => {
  const form = { name: "Coaching Plus", sessions: "4", price: "6000", rollover: "capped", rolloverCap: "4", eventTypeIds: ["6f1c2d3e-0000-4000-8000-000000000001"] };
  it("takes sessions, a monthly price in rupees, a rollover rule and event types", () => {
    expect(validatePlanForm(form)).toEqual({ ok: true, value: { name: "Coaching Plus", sessions: 4, priceMinor: 600_000, rollover: "capped", rolloverCap: 4, eventTypeIds: form.eventTypeIds } });
    expect(validatePlanForm({ ...form, rollover: "none", rolloverCap: "" })).toMatchObject({ ok: true, value: { rollover: "none", rolloverCap: null } });
    expect(validatePlanForm({ ...form, sessions: "0" })).toMatchObject({ ok: false, errors: { sessions: expect.any(String) } });
    expect(validatePlanForm({ ...form, rolloverCap: "" })).toMatchObject({ ok: false, errors: { rolloverCap: expect.any(String) } });
    expect(validatePlanForm({ ...form, rollover: "sometimes" })).toMatchObject({ ok: false, errors: { rollover: expect.any(String) } });
    expect(validatePlanForm({ ...form, eventTypeIds: [] })).toMatchObject({ ok: false, errors: { eventTypeIds: expect.any(String) } });
  });

  it("offer forms carry the membership plans ticked (and drop anything that isn't an id)", () => {
    const id = "6f1c2d3e-0000-4000-8000-0000000000aa";
    const lists = { eventTypeIds: [], packageIds: [], membershipPlanIds: [id, id, "nope"] };
    expect(validateCouponForm({ code: "join20", kind: "percent", value: "20", expiresOn: "", maxUses: "", maxUsesPerEmail: "", ...lists }, "2026-11-16"))
      .toMatchObject({ ok: true, value: { code: "JOIN20", membershipPlanIds: [id] } });
    expect(validateCampaignForm({ name: "Diwali", banner: "20% off", kind: "percent", value: "20", startsOn: "2026-11-16", endsOn: "2026-11-20", ...lists }, "2026-11-16"))
      .toMatchObject({ ok: true, value: { membershipPlanIds: [id] } });
  });

  it("is a Solo and Duo feature", () => {
    expect(membershipsAllowed("free")).toBe(false);
    expect(membershipsAllowed("solo")).toBe(true);
    expect(membershipsAllowed("duo")).toBe(true);
    expect(LIMITS.free.memberships).toBe(false);
  });
});

describe("Razorpay subscription events", () => {
  it("reads a charge: subscription, period and payment", () => {
    const e = parseRazorpayMembershipEvent({
      event: "subscription.charged", created_at: 1_800_000_000,
      payload: { subscription: { entity: { id: "sub_1", status: "active", current_start: 1_800_000_000, current_end: 1_802_592_000 } },
        payment: { entity: { id: "pay_1", amount: 600_000, currency: "INR", status: "captured" } } },
    }, "evt_1", new Date());
    expect(e).toMatchObject({ eventId: "evt_1", type: "charged", subscriptionId: "sub_1", status: "active", payment: { id: "pay_1", amount: 600_000, status: "captured" } });
    expect(e!.currentEnd!.getTime()).toBe(1_802_592_000_000);
  });

  it("reads a subscription's paid invoice (how an upfront first month arrives); other invoices are ignored", () => {
    const e = parseRazorpayMembershipEvent({
      event: "invoice.paid", created_at: 1_800_000_000,
      payload: { invoice: { entity: { id: "inv_1", subscription_id: "sub_1", payment_id: "pay_up", amount_paid: 480_000, currency: "INR", status: "paid" } } },
    }, "evt_inv", new Date());
    expect(e).toMatchObject({ type: "invoice_paid", subscriptionId: "sub_1", status: null, payment: { id: "pay_up", amount: 480_000, currency: "INR", status: "captured" } });
    const plain = parseRazorpayMembershipEvent({ event: "invoice.paid", payload: { invoice: { entity: { id: "inv_2", payment_id: "pay_2", amount_paid: 100, status: "paid" } } } }, null, new Date());
    expect(plain).toMatchObject({ type: "other", subscriptionId: null });
  });

  it("keeps a stable id without the event-id header, and ignores events it doesn't use", () => {
    const body = { event: "payment.captured", created_at: 5, payload: { payment: { entity: { id: "pay_9" } } } };
    expect(parseRazorpayMembershipEvent(body, null, new Date())).toMatchObject({ type: "other", subscriptionId: null, eventId: "payment.captured:none:pay_9:5" });
    expect(parseRazorpayMembershipEvent({}, null, new Date())).toBeNull();
  });
});

describe.skipIf(!BASE)("memberships (Postgres)", () => {
  let pool: pg.Pool;
  let store: DataStore;
  let priya: User;
  let coaching: EventType;
  let intro: EventType;
  const key = randomBytes(32);
  let secret: string;
  let n = 0;
  let hostPlan: Plan = "solo";

  const deps = (fake: ReturnType<typeof fakeRazorpay>): MembershipDeps => ({
    pool, authFor: async () => auth, providerFor: () => fake.provider, planFor: async () => hostPlan,
  });
  const input = (over: Partial<PlanInput> = {}): PlanInput => ({ name: "Coaching Plus", sessions: 4, priceMinor: 600_000, rollover: "none", rolloverCap: null, eventTypeIds: [coaching.id, intro.id], ...over });
  const person = () => ({ name: "Kavya", email: `kavya${++n}@example.in`, phone: null, idempotencyKey: `mb-key-${n}-${Math.random()}` });

  /** Delivers a webhook body to the host's endpoint, signed with their secret unless told otherwise. */
  async function deliver(body: Record<string, unknown>, opts: { eventId?: string; signWith?: string; now?: Date; provider?: MembershipProvider } = {}) {
    const raw = JSON.stringify(body);
    const sig = createHmac("sha256", opts.signWith ?? secret).update(raw).digest("hex");
    const headers = new Headers({ "x-razorpay-signature": sig, "x-razorpay-event-id": opts.eventId ?? `evt_${Math.random().toString(36).slice(2)}` });
    return handleMembershipWebhook(pool, key, priya.id, raw, headers, opts.now ?? new Date(), async () => opts.provider ?? null);
  }
  const unix = (d: Date) => Math.floor(d.getTime() / 1000);
  const subEvent = (event: string, subId: string, status: string, start: Date, at = new Date(), payment?: Record<string, unknown>) => ({
    entity: "event", event, created_at: unix(at),
    payload: {
      subscription: { entity: { id: subId, status, current_start: unix(start), current_end: unix(new Date(start.getTime() + 30 * DAY)) } },
      ...(payment ? { payment: { entity: payment } } : {}),
    },
  });
  const charge = (subId: string, start: Date, amount = 600_000, at = new Date()) =>
    subEvent("subscription.charged", subId, "active", start, at, { id: `pay_${Math.random().toString(36).slice(2, 10)}`, amount, currency: "INR", status: "captured" });

  /** A membership joined and its subscription created (no charge yet). */
  async function joined(plan: MembershipPlan, fake = fakeRazorpay()) {
    const r = await startMembership({ pool, provider: fake.provider }, { planId: plan.id, ...person() });
    return { token: r.token, subId: r.checkout!.subscriptionId, fake };
  }

  // Three hours apart, ~20 days out at 1am IST: inside the first month, clear of the demo bookings.
  let slot = 0;
  const startIn = (days: number) => new Date(Math.floor(Date.now() / DAY) * DAY + days * DAY + 19.5 * 3_600_000 + (slot++ % 7) * 3 * 3_600_000);
  const bookWith = (token: string, startAt = startIn(20), eventType = coaching, weeks?: number) =>
    store.createBooking({ eventTypeId: eventType.id, startAt, idempotencyKey: `mb-book-${Math.random()}`, packageToken: token,
      invitee: { name: "Kavya", email: "kavya@example.in", timezone: "Asia/Kolkata", phone: null, answers: [] }, ...(weeks ? { weeks } : {}) });
  const left = async (token: string, now = new Date()) => creditsLeft(pool, (await membershipByToken(pool, token))!, now);

  beforeAll(async () => {
    const u = new URL(BASE!);
    const name = `${u.pathname.slice(1)}_mbr`;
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
    const ets = await store.listEventTypes(priya.id);
    coaching = ets.find((e) => e.slug === "coaching")!;
    intro = ets.find((e) => e.slug === "intro")!; // cancel cutoff: 2 hours
    secret = await webhookSecret(pool, key, priya.id);
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("creates a monthly plan on the host's Razorpay, only for their own bookable event types", async () => {
    const fake = fakeRazorpay();
    const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
    expect(fake.state.plans).toEqual([expect.objectContaining({ period: "monthly", interval: 1, item: { name: "Coaching Plus", amount: 600_000, currency: "INR" } })]);
    expect(plan).toMatchObject({ providerPlanId: fake.state.plans[0].id, sessions: 4, rollover: "none", active: true });
    expect(plan.eventTypeIds.sort()).toEqual([coaching.id, intro.id].sort());
    const { rows: [other] } = await pool.query("select id from users where id <> $1 and deleted_at is null limit 1", [priya.id]);
    await expect(createMembershipPlan({ pool, provider: fake.provider }, other.id, input())).rejects.toMatchObject({ name: "NotFoundError" });
    expect(fake.state.plans).toHaveLength(1); // nothing made at Razorpay for a refused plan
  });

  it("joining makes one subscription per request key, and is refused on Free", async () => {
    const fake = fakeRazorpay();
    const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
    const body = { name: "Kavya", email: "kavya-join@example.in", idempotencyKey: "join-key-123456" };
    const a = await handleJoin(deps(fake), plan.id, body);
    const b = await handleJoin(deps(fake), plan.id, body);
    expect(a).toMatchObject({ status: 200, body: { status: "created", checkout: { provider: "razorpay", publicKey: auth.keyId } } });
    expect((b.body as { checkout: { subscriptionId: string } }).checkout.subscriptionId).toBe((a.body as { checkout: { subscriptionId: string } }).checkout.subscriptionId);
    expect(fake.state.subs.size).toBe(1);
    expect([...fake.state.subs.values()][0]).toMatchObject({ plan_id: plan.providerPlanId, total_count: 120, quantity: 1 });
    hostPlan = "free";
    try {
      expect(await handleJoin(deps(fake), plan.id, { ...body, idempotencyKey: "join-key-free-1" })).toMatchObject({ status: 409, body: { error: "payments_unavailable" } });
    } finally {
      hostPlan = "solo";
    }
  });

  it("grants credits only on a signed charge, once per event and once per payment", async () => {
    const plan = await createMembershipPlan({ pool, provider: fakeRazorpay().provider }, priya.id, input());
    const { token, subId } = await joined(plan);
    // Checkout finishing in the browser, or the authenticated event, adds nothing.
    expect((await deliver(subEvent("subscription.authenticated", subId, "authenticated", new Date()))).status).toBe(200);
    expect(await left(token)).toBe(0);
    expect((await membershipByToken(pool, token))!.status).toBe("authenticated");
    // A forged event is refused.
    const forged = charge(subId, new Date());
    expect(await deliver(forged, { signWith: "not-the-secret" })).toMatchObject({ status: 400, body: { error: "bad_signature" } });
    expect(await left(token)).toBe(0);
    // The real one grants 4; the same delivery again does nothing; the same payment in another event does nothing.
    expect(await deliver(forged, { eventId: "evt_charge_1" })).toMatchObject({ status: 200, body: { outcome: "granted" } });
    expect(await deliver(forged, { eventId: "evt_charge_1" })).toMatchObject({ status: 200, body: { outcome: "duplicate" } });
    expect(await deliver(forged, { eventId: "evt_charge_1b" })).toMatchObject({ status: 200, body: { outcome: "already_granted" } });
    expect(await left(token)).toBe(4);
    expect(await membershipByToken(pool, token)).toMatchObject({ status: "active", charges: 1 });
    // A charge of the wrong amount never buys credits.
    expect(await deliver(charge(subId, new Date(), 100))).toMatchObject({ body: { outcome: "rejected" } });
    expect(await left(token)).toBe(4);
    const { rows: mails } = await pool.query("select kind, recipient from notifications where dedupe_key like $1 order by kind", [`membership:%:joined:%`]);
    expect(mails).toEqual(expect.arrayContaining([{ kind: "membership_guest", recipient: (await membershipByToken(pool, token))!.guestEmail }, { kind: "membership_host", recipient: priya.email }]));
  });

  it("a booking spends a credit; a cancel in time gives it back, a late cancel is refused", async () => {
    const plan = await createMembershipPlan({ pool, provider: fakeRazorpay().provider }, priya.id, input({ sessions: 2 }));
    const { token, subId } = await joined(plan);
    await expect(bookWith(token)).rejects.toMatchObject({ name: "PackageUnavailableError", reason: "unpaid" });
    await deliver(charge(subId, new Date()));
    const first = await bookWith(token);
    expect(await left(token)).toBe(1);
    const { rows: [b] } = await pool.query("select membership_grant_id from bookings where id = $1", [first.id]);
    expect(b.membership_grant_id).not.toBeNull();
    await bookWith(token, startIn(21), intro);
    expect(await left(token)).toBe(0);
    await expect(bookWith(token)).rejects.toMatchObject({ reason: "used_up" });
    // In policy (coaching has no cutoff): the credit comes back.
    expect(await handleCancel(store, first.invitee.manageToken, undefined, new Date())).toMatchObject({ status: 200 });
    expect(await left(token)).toBe(1);
    // Inside intro's 2-hour cutoff: refused, so the credit stays spent.
    const late = await bookWith(token, startIn(22), intro);
    expect(await handleCancel(store, late.invitee.manageToken, undefined, new Date(late.startAt.getTime() - 60 * 60_000))).toMatchObject({ status: 409, body: { error: "past_cutoff" } });
    expect(await left(token)).toBe(0);
  });

  it("refuses event types the membership doesn't cover and unknown links", async () => {
    const plan = await createMembershipPlan({ pool, provider: fakeRazorpay().provider }, priya.id, input({ eventTypeIds: [coaching.id] }));
    const { token, subId } = await joined(plan);
    await deliver(charge(subId, new Date()));
    await expect(bookWith(token, startIn(20), intro)).rejects.toMatchObject({ reason: "wrong_event" });
    await expect(bookWith(`m${"0".repeat(48)}`)).rejects.toMatchObject({ reason: "not_found" });
  });

  it("rollover none: last month's unused credits lapse at its end", async () => {
    const plan = await createMembershipPlan({ pool, provider: fakeRazorpay().provider }, priya.id, input({ sessions: 2, rollover: "none" }));
    const { token, subId } = await joined(plan);
    const m1 = new Date(Date.now() - 40 * DAY);
    await deliver(charge(subId, m1, 600_000, m1), { now: m1 });
    await deliver(charge(subId, new Date(m1.getTime() + 30 * DAY)));
    expect(await left(token)).toBe(2); // month 1's two are gone
  });

  it("rollover capped: keeps at most the cap from earlier months", async () => {
    const plan = await createMembershipPlan({ pool, provider: fakeRazorpay().provider }, priya.id, input({ sessions: 4, rollover: "capped", rolloverCap: 1 }));
    const { token, subId } = await joined(plan);
    const m1 = new Date(Date.now() - 31 * DAY);
    await deliver(charge(subId, m1, 600_000, m1), { now: m1 });
    await bookWith(token, startIn(20)); // 3 unused from month 1
    await deliver(charge(subId, new Date(m1.getTime() + 30 * DAY)));
    expect(await left(token)).toBe(1 + 4);
  });

  it("rollover unlimited: unused credits add up", async () => {
    const plan = await createMembershipPlan({ pool, provider: fakeRazorpay().provider }, priya.id, input({ sessions: 3, rollover: "unlimited" }));
    const { token, subId } = await joined(plan);
    const m1 = new Date(Date.now() - 31 * DAY);
    await deliver(charge(subId, m1, 600_000, m1), { now: m1 });
    await deliver(charge(subId, new Date(m1.getTime() + 30 * DAY)));
    expect(await left(token)).toBe(6);
  });

  it("a failed renewal emails both sides; once halted, credits work only until the paid month ends", async () => {
    const plan = await createMembershipPlan({ pool, provider: fakeRazorpay().provider }, priya.id, input({ sessions: 4, rollover: "unlimited" }));
    const { token, subId } = await joined(plan);
    const start = new Date(Date.now() - 5 * DAY); // paid through 25 days from now
    await deliver(charge(subId, start, 600_000, start), { now: start });
    expect(await deliver(subEvent("subscription.pending", subId, "pending", start))).toMatchObject({ body: { outcome: "updated" } });
    expect(await membershipByToken(pool, token)).toMatchObject({ status: "pending", failedPayments: 1 });
    expect(await deliver(subEvent("subscription.halted", subId, "halted", start))).toMatchObject({ body: { outcome: "updated" } });
    const m = (await membershipByToken(pool, token))!;
    expect(m.status).toBe("halted");
    const { rows } = await pool.query("select kind from notifications where dedupe_key like $1 order by kind", [`membership:${m.id}:halted:%`]);
    expect(rows.map((r) => r.kind)).toEqual(["membership_guest", "membership_host"]);
    expect(await left(token)).toBe(4); // still usable this month
    await bookWith(token, startIn(20));
    await expect(bookWith(token, startIn(27))).rejects.toMatchObject({ reason: "expired" }); // past the paid month
    // An older event arriving late doesn't undo the halt.
    await deliver(subEvent("subscription.activated", subId, "active", start, new Date(start.getTime() + 1000)));
    expect((await membershipByToken(pool, token))!.status).toBe("halted");
  });

  it("the client cancels from their link: at period end, credits usable until then, then it ends", async () => {
    const fake = fakeRazorpay();
    const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input({ sessions: 4, rollover: "unlimited" }));
    const { token, subId } = await joined(plan, fake);
    const start = new Date(Date.now() - 5 * DAY);
    await deliver(charge(subId, start, 600_000, start), { now: start });
    expect(await handleCancelMembership(deps(fake), { token }, new Date())).toMatchObject({ status: 200, body: { status: "cancelling" } });
    expect(await handleCancelMembership(deps(fake), { token }, new Date())).toMatchObject({ status: 200, body: { status: "already" } });
    expect(fake.state.cancels).toEqual([{ id: subId, atCycleEnd: true }]);
    expect(await membershipByToken(pool, token)).toMatchObject({ status: "active", cancelAtPeriodEnd: true });
    await bookWith(token, startIn(20));
    await expect(bookWith(token, startIn(27))).rejects.toMatchObject({ reason: "expired" });
    await deliver(subEvent("subscription.cancelled", subId, "cancelled", start));
    const ended = (await membershipByToken(pool, token))!;
    expect(ended.status).toBe("cancelled");
    expect(await left(token, new Date(ended.paidThrough!.getTime() + 1000))).toBe(0);
  });

  it("cancelling before the first charge ends it now", async () => {
    const fake = fakeRazorpay();
    const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
    const { token, subId } = await joined(plan, fake);
    await deliver(subEvent("subscription.authenticated", subId, "authenticated", new Date()));
    expect(await handleCancelMembership(deps(fake), { token }, new Date())).toMatchObject({ body: { status: "cancelled" } });
    expect(fake.state.cancels).toEqual([{ id: subId, atCycleEnd: false }]);
  });

  it("moving a membership session keeps its credit, but not past a lapsing month", async () => {
    const plan = await createMembershipPlan({ pool, provider: fakeRazorpay().provider }, priya.id, input({ sessions: 2, rollover: "none" }));
    const { token, subId } = await joined(plan);
    await deliver(charge(subId, new Date(Date.now() - DAY)));
    const a = await bookWith(token, startIn(20));
    await store.rescheduleBooking(priya.id, a.id, startIn(21), `mb-move-${Math.random()}`);
    expect(await left(token)).toBe(1);
    await expect(store.rescheduleBooking(priya.id, (await bookWith(token, startIn(22))).id, startIn(40), `mb-move-late-${Math.random()}`)).rejects.toMatchObject({ reason: "expired" });
  });

  it("issues a GST invoice for every charge when the host is GST-registered", async () => {
    await pool.query(
      `insert into tax_profiles (user_id, legal_name, address, state_code, gstin, sac, rate_bp, invoice_prefix)
       values ($1, 'Priya Raman Coaching', '12 MG Road, Bengaluru', '29', '29ABCDE1234F1Z5', '999293', 1800, 'PR') on conflict (user_id) do nothing`, [priya.id]);
    const plan = await createMembershipPlan({ pool, provider: fakeRazorpay().provider }, priya.id, input({ rollover: "unlimited" }));
    const { token, subId } = await joined(plan);
    const m1 = new Date(Date.now() - 31 * DAY);
    await deliver(charge(subId, m1, 600_000, m1), { now: m1 });
    await deliver(charge(subId, new Date(m1.getTime() + 30 * DAY)));
    const m = (await membershipByToken(pool, token))!;
    const { rows } = await pool.query(
      `select v.total_minor, v.cgst_minor + v.sgst_minor + v.igst_minor as tax, v.description from invoices v join membership_grants g on g.id = v.membership_grant_id
       where g.membership_id = $1 and v.kind = 'invoice'`, [m.id]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ total_minor: 600_000, tax: 91_525 }); // 18% inside ₹6,000
    expect(rows[0].description).toMatch(/^Coaching Plus: 4 sessions, /);
    await pool.query("delete from tax_profiles where user_id = $1", [priya.id]);
  });

  it("sends the membership emails through the queue", async () => {
    const plan = await createMembershipPlan({ pool, provider: fakeRazorpay().provider }, priya.id, input());
    const { token, subId } = await joined(plan);
    await deliver(charge(subId, new Date()));
    const sent: Mail[] = [];
    const mailer = { async send(mail: Mail) { sent.push(mail); return { id: `m${sent.length}` }; } };
    while ((await processDueNotifications(pool, mailer, { baseUrl: "https://hourhand.test" })).claimed > 0) { /* drain */ }
    const m = (await membershipByToken(pool, token))!;
    const toMember = sent.find((x) => x.to === m.guestEmail && x.subject.startsWith("Your Coaching Plus membership"))!;
    expect(toMember.text).toContain(`https://hourhand.test/member/${token}`);
    const toHost = sent.find((x) => x.to === priya.email && x.subject === `New member: ${m.guestName}, Coaching Plus`)!;
    expect(toHost.text).not.toContain(token); // the member's link is theirs alone
  });

  it("an unknown host or one with no secret gets 404, and another host's subscription is ignored", async () => {
    const headers = new Headers({ "x-razorpay-signature": "00" });
    expect(await handleMembershipWebhook(pool, key, "6f1c2d3e-0000-4000-8000-000000000001", "{}", headers, new Date(), async () => null)).toMatchObject({ status: 404 });
    expect(await deliver(charge("sub_not_ours", new Date()))).toMatchObject({ status: 200, body: { outcome: "ignored" } });
  });

  it("a client's data export lists their membership; erasing waits until it can't charge them, then anonymises it", async () => {
    const fake = fakeRazorpay();
    const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
    const { token, subId } = await joined(plan, fake);
    const start = new Date(Date.now() - 5 * DAY);
    await deliver(charge(subId, start, 600_000, start), { now: start });
    const m = (await membershipByToken(pool, token))!;
    const x = (await exportClient(pool, priya.id, m.guestEmail, { includeNotes: false, key: () => key, now: new Date() }))!;
    expect(x.memberships).toEqual([expect.objectContaining({ plan: "Coaching Plus", sessionsPerMonth: 4, status: "active", name: m.guestName, email: m.guestEmail })]);
    expect(x.memberships[0].charges).toHaveLength(1);
    // Still renewing: erasing would leave them billed with no link to stop it.
    await expect(eraseClient(pool, priya.id, priya.id, m.guestEmail, new Date())).rejects.toMatchObject({ reason: "payments_settling" });
    await deliver(subEvent("subscription.cancelled", subId, "cancelled", start));
    await eraseClient(pool, priya.id, priya.id, m.guestEmail, new Date());
    expect(await membershipByToken(pool, token)).toBeNull(); // the old link is dead
    const { rows: [after] } = await pool.query("select guest_name, guest_email, guest_phone, (select count(*)::int from membership_grants where membership_id = $1) as charges from memberships where id = $1", [m.id]);
    expect(after.guest_email).not.toBe(m.guestEmail);
    expect(after.guest_name).not.toBe(m.guestName);
    expect(after).toMatchObject({ guest_phone: null, charges: 1 }); // the paid months stay
  });

  describe("offers on the first month", () => {
    // Campaigns run by the host's calendar date (Asia/Kolkata), which can be a day ahead of UTC: span the day either side.
    const day = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
    const invoiceFor = async (subId: string, paymentId: string, amount: number) => ({
      entity: "event", event: "invoice.paid", created_at: unix(new Date()),
      payload: { invoice: { entity: { id: `inv_${Math.random().toString(36).slice(2, 8)}`, subscription_id: subId, payment_id: paymentId, amount_paid: amount, currency: "INR", status: "paid" } } },
    });
    const grantsOf = async (token: string) => (await pool.query(
      `select g.amount_minor, g.period_start, g.period_end, v.total_minor, v.discount_minor, v.discount_label from membership_grants g
       join memberships m on m.id = g.membership_id left join invoices v on v.membership_grant_id = g.id and v.kind = 'invoice'
       where m.token = $1 order by g.granted_at`, [token])).rows;

    it("a code discounts month one only: the subscription starts a month out and the discounted month is paid upfront", async () => {
      await saveTaxProfile(pool, priya.id, { legalName: "Priya Raman Coaching", address: "12 MG Road, Bengaluru", stateCode: "29", gstin: "29ABCDE1234F1Z5", sac: "999293", rateBp: 1800, invoicePrefix: "PR" });
      const fake = fakeRazorpay();
      const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
      const code = `MEMBER${++n}`;
      const couponId = await createCoupon(pool, priya.id, "Asia/Kolkata", {
        code, discount: { kind: "percent", value: 20 }, expiresOn: null, maxUses: 5, maxUsesPerEmail: null, eventTypeIds: [], packageIds: [], membershipPlanIds: [plan.id],
      });
      const before = Date.now();
      const r = await handleJoin(deps(fake), plan.id, { name: "Kavya", email: `kavya-code${n}@example.in`, idempotencyKey: `join-code-${n}-key`, couponCode: code.toLowerCase() });
      expect(r).toMatchObject({ status: 200, body: { offer: { kind: "coupon", code, listMinor: 600_000, discountMinor: 120_000, chargeMinor: 480_000 } } });
      const body = r.body as { token: string; checkout: { subscriptionId: string } };
      const sub = fake.state.subs.get(body.checkout.subscriptionId)!;
      expect(sub.addons).toEqual([{ item: { name: expect.stringContaining("first month"), amount: 480_000, currency: "INR" } }]);
      const startAt = (sub.start_at as number) * 1000;
      expect(startAt).toBeGreaterThan(before + 27 * DAY);
      expect(startAt).toBeLessThan(before + 32 * DAY);
      expect(await couponUses(pool, couponId, new Date())).toMatchObject({ used: 0, reserved: 1 }); // held while the mandate is approved

      // The client approves the mandate and pays ₹4,800; it arrives as the subscription's paid invoice.
      await deliver(subEvent("subscription.authenticated", body.checkout.subscriptionId, "authenticated", new Date()));
      expect(await deliver(await invoiceFor(body.checkout.subscriptionId, "pay_upfront_1", 480_000))).toMatchObject({ status: 200, body: { outcome: "granted" } });
      expect(await left(body.token)).toBe(4);
      const m = (await membershipByToken(pool, body.token))!;
      expect(m.status).toBe("authenticated");
      expect(m.paidThrough!.getTime()).toBe(startAt);
      expect(await couponUses(pool, couponId, new Date())).toMatchObject({ used: 1, reserved: 0 });
      // The same payment in a charged event later is neither a second grant nor an error.
      expect(await deliver(subEvent("subscription.charged", body.checkout.subscriptionId, "authenticated", new Date(), new Date(),
        { id: "pay_upfront_1", amount: 480_000, currency: "INR", status: "captured" }))).toMatchObject({ body: { outcome: "already_granted" } });
      expect((await pool.query("select last_error from memberships where token = $1", [body.token])).rows[0].last_error).toBeNull();

      // Month two renews at the full price, with no discount on its invoice; its own paid invoice adds nothing.
      expect(await deliver(charge(body.checkout.subscriptionId, new Date(startAt)))).toMatchObject({ body: { outcome: "granted" } });
      expect(await deliver(await invoiceFor(body.checkout.subscriptionId, "pay_renewal_x", 600_000))).toMatchObject({ body: { outcome: "ignored" } });
      const grants = await grantsOf(body.token);
      expect(grants.map((g) => [g.amount_minor, g.total_minor, g.discount_minor, g.discount_label])).toEqual([
        [480_000, 480_000, expect.any(Number), `Code ${code}`],
        [600_000, 600_000, null, null],
      ]);
      // GST invoice: value before discount − discount = taxable value (18% inclusive on ₹6,000 and ₹4,800).
      const { rows: [inv] } = await pool.query(
        "select gross_minor, discount_minor, taxable_minor from invoices v join membership_grants g on g.id = v.membership_grant_id where g.provider_payment_id = 'pay_upfront_1'");
      expect(inv.gross_minor - inv.discount_minor).toBe(inv.taxable_minor);
      expect(inv.gross_minor).toBe(Math.round(600_000 * 10_000 / 11_800));
      expect(new Date(grants[0].period_end).getTime()).toBe(startAt);
    });

    it("the upfront month credits once whichever event brings it; a join with no offer charges month one as before", async () => {
      const fake = fakeRazorpay();
      const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
      await createCampaign(pool, priya.id, {
        name: "Diwali", banner: "₹500 off your first month", discount: { kind: "fixed", value: 50_000 }, startsOn: day(-1), endsOn: day(1),
        eventTypeIds: [], packageIds: [], membershipPlanIds: [plan.id],
      });
      const r = await startMembership({ pool, provider: fake.provider }, { planId: plan.id, ...person() }, { plan: "solo", couponCode: null, now: new Date() });
      expect(r.offer).toMatchObject({ kind: "campaign", chargeMinor: 550_000 });
      const subId = r.checkout!.subscriptionId;
      // Razorpay puts the payment on the authenticated event here; a later paid invoice for it does nothing.
      expect(await deliver(subEvent("subscription.authenticated", subId, "authenticated", new Date(), new Date(),
        { id: "pay_up_auth", amount: 550_000, currency: "INR", status: "captured" }))).toMatchObject({ body: { outcome: "granted" } });
      expect(await deliver(await invoiceFor(subId, "pay_up_auth", 550_000))).toMatchObject({ body: { outcome: "ignored" } });
      expect(await left(r.token)).toBe(4);
      // Not captured yet: no credits.
      const r2 = await startMembership({ pool, provider: fake.provider }, { planId: plan.id, ...person() }, { plan: "solo", couponCode: null, now: new Date() });
      expect(await deliver(subEvent("subscription.authenticated", r2.checkout!.subscriptionId, "authenticated", new Date(), new Date(),
        { id: "pay_up_auth2", amount: 550_000, currency: "INR", status: "authorized" }))).toMatchObject({ body: { outcome: "updated" } });
      expect(await left(r2.token)).toBe(0);

      // The campaign is for this plan only: another plan joins at full price, with no start_at and no addon.
      const other = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input({ name: "Other" }));
      const plain = await startMembership({ pool, provider: fake.provider }, { planId: other.id, ...person() }, { plan: "solo", couponCode: null, now: new Date() });
      expect(plain.offer).toBeNull();
      expect(fake.state.subs.get(plain.checkout!.subscriptionId)).not.toHaveProperty("start_at");
      expect(fake.state.subs.get(plain.checkout!.subscriptionId)).not.toHaveProperty("addons");
      // On Free, offers are off: same plan, full price.
      const free = await startMembership({ pool, provider: fake.provider }, { planId: plan.id, ...person() }, { plan: "free", couponCode: null, now: new Date() });
      expect(free.offer).toBeNull();
    });

    it("a code that doesn't apply refuses the join before anything is made at Razorpay", async () => {
      const fake = fakeRazorpay();
      const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
      const elsewhere = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input({ name: "Elsewhere" }));
      const code = `OTHERPLAN${++n}`;
      await createCoupon(pool, priya.id, "Asia/Kolkata", {
        code, discount: { kind: "percent", value: 10 }, expiresOn: null, maxUses: null, maxUsesPerEmail: null, eventTypeIds: [], packageIds: [], membershipPlanIds: [elsewhere.id],
      });
      const r = await handleJoin(deps(fake), plan.id, { name: "Kavya", email: "kavya-bad@example.in", idempotencyKey: `join-bad-${n}-key`, couponCode: code });
      expect(r).toMatchObject({ status: 400, body: { error: "coupon_invalid", fields: { couponCode: expect.any(String) } } });
      expect(fake.state.subs.size).toBe(0);
      expect((await pool.query("select count(*)::int as n from memberships where idempotency_key = $1", [`join-bad-${n}-key`])).rows[0].n).toBe(0);
    });
  });
  describe("closing the host's account", () => {
    /** Every membership of the host that would still renew. */
    const renewing = async () => (await pool.query(
      "select id from memberships where host_id = $1 and status not in ('cancelled', 'completed', 'expired') and not cancel_at_period_end", [priya.id])).rows;
    const closeMail = async (token: string) => (await pool.query(
      "select kind, dedupe_key from notifications where dedupe_key like $1 order by kind", [`membership:${(await membershipByToken(pool, token))!.id}:%`])).rows;
    /** A fake that also knows the subscriptions of members from earlier tests (still live, as far as it knows). */
    async function fakeWithEarlier() {
      const fake = fakeRazorpay();
      const { rows } = await pool.query("select provider_subscription_id as id from memberships where host_id = $1 and provider_subscription_id is not null", [priya.id]);
      for (const r of rows) fake.state.subs.set(r.id, { id: r.id, status: "active" });
      return fake;
    }
    const paid = async (subId: string) => { const start = new Date(Date.now() - 5 * DAY); await deliver(charge(subId, start, 600_000, start), { now: start }); };

    it("stops every membership: active ones at the end of the paid month, the rest at Razorpay now; only the client is emailed", async () => {
      const fake = await fakeWithEarlier();
      const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
      const a = await joined(plan, fake), b = await joined(plan, fake);
      const created = await joined(plan, fake), authenticated = await joined(plan, fake), pending = await joined(plan, fake), halted = await joined(plan, fake);
      await paid(a.subId);
      await paid(b.subId);
      await deliver(subEvent("subscription.authenticated", authenticated.subId, "authenticated", new Date()));
      await paid(pending.subId);
      await deliver(subEvent("subscription.pending", pending.subId, "pending", new Date()));
      await paid(halted.subId);
      await deliver(subEvent("subscription.halted", halted.subId, "halted", new Date()));
      expect((await membershipByToken(pool, created.token))!.status).toBe("created");
      expect((await membershipByToken(pool, authenticated.token))!.status).toBe("authenticated");
      expect((await membershipByToken(pool, pending.token))!.status).toBe("pending");

      // Razorpay down for everything: nothing changes here, and the account can't close.
      fake.state.fail = true;
      expect(await cancelMembershipsBeforeClose(pool, deps(fake), priya.id, new Date())).toBe("failed");
      expect(await membershipByToken(pool, a.token)).toMatchObject({ status: "active", cancelAtPeriodEnd: false });
      fake.state.fail = false;

      // One member's cancel fails: every other member is still stopped, and the result is still "failed".
      fake.state.failFor.add(a.subId);
      expect(await cancelMembershipsBeforeClose(pool, deps(fake), priya.id, new Date())).toBe("failed");
      expect(await membershipByToken(pool, a.token)).toMatchObject({ status: "active", cancelAtPeriodEnd: false });
      expect(await membershipByToken(pool, b.token)).toMatchObject({ status: "active", cancelAtPeriodEnd: true });
      expect((await renewing()).map((r) => r.id)).toEqual([(await membershipByToken(pool, a.token))!.id]);
      fake.state.failFor.clear();

      expect(await cancelMembershipsBeforeClose(pool, deps(fake), priya.id, new Date())).toBe("cancelled");
      for (const m of [a, b]) {
        expect(await membershipByToken(pool, m.token)).toMatchObject({ status: "active", cancelAtPeriodEnd: true });
        expect(fake.state.cancels).toContainEqual({ id: m.subId, atCycleEnd: true });
      }
      // Not yet paid, or a renewal Razorpay is still retrying, or on hold: cancelled at Razorpay now, so no charge is tried again.
      for (const m of [created, authenticated, pending, halted]) {
        expect(await membershipByToken(pool, m.token)).toMatchObject({ status: "cancelled", endedAt: expect.any(Date) });
        expect(fake.state.cancels).toContainEqual({ id: m.subId, atCycleEnd: false });
        expect(fake.state.cancels).not.toContainEqual({ id: m.subId, atCycleEnd: true });
      }
      for (const m of [a, b, created, authenticated, pending, halted]) {
        // The client hears the host closed their account; the host, who is leaving, gets nothing.
        const mail = (await closeMail(m.token)).filter((r) => !/:(joined|renewed|payment_failed|halted):/.test(r.dedupe_key));
        expect(mail.map((r) => r.kind)).toEqual(["membership_guest"]);
        expect(mail[0].dedupe_key).toMatch(/:host_closed:.*:guest$/);
      }
      expect(await renewing()).toEqual([]);
      expect(await cancelMembershipsBeforeClose(pool, deps(fake), priya.id, new Date())).toBe("nothing");
    });

    it("emails the client that the host closed their account, with nothing left to book", async () => {
      const fake = await fakeWithEarlier();
      const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
      const a = await joined(plan, fake);
      await paid(a.subId);
      // Earlier members' emails are drained first, so only this one's are looked at.
      const sink = { async send() { return { id: "x" }; } };
      while ((await processDueNotifications(pool, sink, { baseUrl: "https://hourhand.test" })).claimed > 0) { /* drain */ }
      expect(await cancelMembershipsBeforeClose(pool, deps(fake), priya.id, new Date())).toBe("cancelled");
      const sent: Mail[] = [];
      const mailer = { async send(mail: Mail) { sent.push(mail); return { id: `m${sent.length}` }; } };
      while ((await processDueNotifications(pool, mailer, { baseUrl: "https://hourhand.test" })).claimed > 0) { /* drain */ }
      const m = (await membershipByToken(pool, a.token))!;
      expect(sent.map((x) => x.to)).toEqual([m.guestEmail]);
      expect(sent[0].subject).toBe("Coaching Plus won't renew");
      expect(sent[0].text).toContain("has closed their Hourhand account, so your Coaching Plus membership won't renew and you won't be charged again.");
      expect(sent[0].text).not.toContain("You've cancelled");
      expect(sent[0].text).not.toContain("still book");
      expect(sent[0].text).not.toContain(a.token);
    });

    it("a subscription that already ended at Razorpay is brought in line; one Razorpay refuses while it's still live keeps the account open", async () => {
      const fake = await fakeWithEarlier();
      const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
      const gone = await joined(plan, fake), live = await joined(plan, fake);
      await paid(gone.subId);
      await paid(live.subId);
      // Cancelled in the Razorpay Dashboard, and the webhook never arrived.
      fake.state.subs.get(gone.subId)!.status = "cancelled";
      fake.state.refuse.add(live.subId);
      expect(await cancelMembershipsBeforeClose(pool, deps(fake), priya.id, new Date())).toBe("failed");
      expect(await membershipByToken(pool, gone.token)).toMatchObject({ status: "cancelled", endedAt: expect.any(Date) });
      expect((await closeMail(gone.token)).map((r) => r.dedupe_key)).toContainEqual(expect.stringMatching(/:host_closed:.*:guest$/));
      expect(await membershipByToken(pool, live.token)).toMatchObject({ status: "active", cancelAtPeriodEnd: false });

      fake.state.refuse.clear();
      expect(await cancelMembershipsBeforeClose(pool, deps(fake), priya.id, new Date())).toBe("cancelled");
      expect(await renewing()).toEqual([]);
    });

    it("won't close while memberships renew and Razorpay can't be reached; a broken key or database is a failure, not a crash", async () => {
      const fake = await fakeWithEarlier();
      const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
      const a = await joined(plan, fake);
      await paid(a.subId);
      // Razorpay disconnected (or not status 'ok'), or this server can't read keys at all.
      expect(await cancelMembershipsBeforeClose(pool, { ...deps(fake), authFor: async () => null }, priya.id, new Date())).toBe("no_razorpay");
      expect(await cancelMembershipsBeforeClose(pool, null, priya.id, new Date())).toBe("no_razorpay");
      expect(fake.state.cancels).toEqual([]);

      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const broken = { ...deps(fake), authFor: async () => { throw new Error("could not decrypt"); } };
        expect(await cancelMembershipsBeforeClose(pool, broken, priya.id, new Date())).toBe("failed");
        expect(quiet).toHaveBeenCalled();
      } finally {
        quiet.mockRestore();
      }
      expect(await membershipByToken(pool, a.token)).toMatchObject({ status: "active", cancelAtPeriodEnd: false });

      expect(await cancelMembershipsBeforeClose(pool, deps(fake), priya.id, new Date())).toBe("cancelled");
      // With nothing left renewing, closing needs no Razorpay.
      expect(await cancelMembershipsBeforeClose(pool, null, priya.id, new Date())).toBe("nothing");
    });

    it("a subscription made while the close waits on the row is cancelled at Razorpay, not just marked cancelled here", async () => {
      const fake = fakeRazorpay();
      const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
      // A join whose subscription isn't made yet: the row is there, with no subscription.
      const who = person();
      fake.state.fail = true;
      await expect(startMembership({ pool, provider: fake.provider }, { planId: plan.id, ...who })).rejects.toMatchObject({ name: "MembershipProviderError" });
      fake.state.fail = false;
      const { rows: [row] } = await pool.query("select id from memberships where guest_email = $1", [who.email]);
      // A second request holds the row while it makes the subscription, as startMembership does.
      const joining = await pool.connect();
      let stopping: Promise<string> | undefined;
      try {
        await joining.query("begin");
        await joining.query("select id from memberships where id = $1 for update", [row.id]);
        stopping = stopMembershipForClose({ pool, provider: fake.provider }, row.id, new Date());
        stopping.catch(() => {});
        // The close is waiting on the row before the subscription is stored.
        for (let i = 0; ; i++) {
          const { rows: [w] } = await pool.query("select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'");
          if (w.n > 0) break;
          if (i > 200) throw new Error("the close never waited on the row");
          await new Promise((r) => setTimeout(r, 25));
        }
        const sub = await fake.provider.createSubscription({ planId: plan.providerPlanId, totalCount: 120, notes: {} });
        await joining.query("update memberships set provider_subscription_id = $2 where id = $1", [row.id, sub.id]);
        await joining.query("commit");
        expect(await stopping).toBe("stopped");
        expect(fake.state.cancels).toEqual([{ id: sub.id, atCycleEnd: false }]);
        expect(fake.state.subs.get(sub.id)!.status).toBe("cancelled");
      } finally {
        await joining.query("rollback").catch(() => {});
        joining.release();
        await stopping?.catch(() => {});
      }
    });

    describe("once the account is closed", () => {
      const close = () => pool.query("update users set deleted_at = now() where id = $1", [priya.id]);
      const reopen = () => pool.query("update users set deleted_at = null where id = $1", [priya.id]);

      it("a join is refused, also one that got past the plan check before the host closed", async () => {
        const fake = fakeRazorpay();
        const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
        await close();
        try {
          await expect(startMembership({ pool, provider: fake.provider }, { planId: plan.id, ...person() })).rejects.toMatchObject({ name: "NotFoundError" });
          expect(await handleJoin(deps(fake), plan.id, { name: "Kavya", email: "kavya-closed@example.in", idempotencyKey: "join-closed-1" })).toMatchObject({ status: 404 });
          await reopen();
          // The host closes between the plan check and the subscription being made.
          const racing = { query: pool.query.bind(pool), connect: async () => { await close(); return pool.connect(); } } as unknown as pg.Pool;
          await expect(startMembership({ pool: racing, provider: fake.provider }, { planId: plan.id, ...person() })).rejects.toMatchObject({ name: "NotFoundError" });
          expect(fake.state.subs.size).toBe(0);
        } finally {
          await reopen();
        }
      });

      it("an event for a subscription that still renews cancels it at Razorpay now and emails the client once", async () => {
        const fake = await fakeWithEarlier();
        const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
        const late = await joined(plan, fake);
        await paid(late.subId);
        // Started after the close read the memberships, so the close never stopped it.
        await close();
        try {
          const activated = subEvent("subscription.activated", late.subId, "active", new Date());
          expect(await deliver(activated, { eventId: "evt_closed_1", provider: fake.provider })).toMatchObject({ status: 200 });
          expect(fake.state.cancels).toEqual([{ id: late.subId, atCycleEnd: false }]);
          expect(await membershipByToken(pool, late.token)).toMatchObject({ status: "cancelled", cancelAtPeriodEnd: false, endedAt: expect.any(Date) });
          // The same delivery again, and another event: nothing more at Razorpay, and still one email.
          expect(await deliver(activated, { eventId: "evt_closed_1", provider: fake.provider })).toMatchObject({ status: 200, body: { outcome: "duplicate" } });
          expect(await deliver(subEvent("subscription.cancelled", late.subId, "cancelled", new Date()), { provider: fake.provider })).toMatchObject({ status: 200 });
          expect(fake.state.cancels).toHaveLength(1);
          const mail = (await closeMail(late.token)).filter((r) => /:host_closed:/.test(r.dedupe_key));
          expect(mail).toEqual([{ kind: "membership_guest", dedupe_key: expect.stringMatching(/:guest$/) }]);
        } finally {
          await reopen();
        }
      });

      it("a failed cancel is a 500, so Razorpay delivers the event again and the cancel is retried", async () => {
        const fake = await fakeWithEarlier();
        const plan = await createMembershipPlan({ pool, provider: fake.provider }, priya.id, input());
        const late = await joined(plan, fake);
        await paid(late.subId);
        await close();
        const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
        try {
          const activated = subEvent("subscription.activated", late.subId, "active", new Date());
          fake.state.failFor.add(late.subId);
          expect(await deliver(activated, { eventId: "evt_closed_2", provider: fake.provider })).toMatchObject({ status: 500 });
          expect(await membershipByToken(pool, late.token)).toMatchObject({ status: "active", cancelAtPeriodEnd: false });
          fake.state.failFor.clear();
          expect(await deliver(activated, { eventId: "evt_closed_2", provider: fake.provider })).toMatchObject({ status: 200, body: { outcome: "duplicate" } });
          expect(fake.state.cancels).toEqual([{ id: late.subId, atCycleEnd: false }]);
          expect(await membershipByToken(pool, late.token)).toMatchObject({ status: "cancelled" });
        } finally {
          quiet.mockRestore();
          await reopen();
        }
      });
    });
  });
});
