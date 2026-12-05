// B31: cohorts, against real Postgres and a fake Razorpay (only with TEST_DATABASE_URL; uses its own database
// <name>_c, dropped and recreated on every run).
import { createHmac } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../../scripts/migrate";
import { seed } from "../../../scripts/seed";
import { createPgStore } from "../data/pg-store";
import type { User } from "../data/types";
import { monthlyEarnings, monthOf } from "../earnings";
import { renderCohortMail } from "../mail/templates";
import { keyPairAuth, type HostRazorpayAuth } from "../payments/host-razorpay";
import { razorpayOrders } from "../payments/razorpay-orders";
import { profileOfferings } from "../profile-offerings";
import { businessReport } from "../reports/report";
import {
  CohortFullError, confirmEnrolment, enrolmentByToken, listEnrolments, publicCohort, publicCohorts, refundEnrolment, runCohortJobs,
  saveCohort, startEnrolment, type CohortInput,
} from "./cohorts";
import { handleStartEnrolment } from "./handlers";
import { cohortHolds } from "./holds";
import { renderCohort } from "./mail";

const BASE = process.env.TEST_DATABASE_URL;
const auth = keyPairAuth("rzp_test_CohortHost1", "c-secret");
const sign = (order: string, payment: string) => createHmac("sha256", "c-secret").update(`${order}|${payment}`).digest("hex");
const MIN = 60_000;
const DAY = 86_400_000;

function fakeRazorpay(a: HostRazorpayAuth = auth) {
  const state = { orders: [] as Record<string, unknown>[], refunds: [] as { payment: string; body: Record<string, unknown> }[], payments: new Map<string, Record<string, unknown>>() };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const method = init.method ?? "GET";
    if (method === "POST" && path === "/v1/orders") {
      const body = JSON.parse(String(init.body));
      state.orders.push(body);
      return json({ id: `order_c${state.orders.length}${Math.random().toString(36).slice(2, 7)}`, amount: body.amount, currency: body.currency, status: "created" });
    }
    const o = /^\/v1\/orders\/([^/]+)\/payments$/.exec(path);
    if (o) return json({ items: [...state.payments.values()].filter((p) => p.order_id === decodeURIComponent(o[1])) });
    const rf = /^\/v1\/payments\/([^/]+)\/(refund|refunds)$/.exec(path);
    if (rf) {
      const payment = decodeURIComponent(rf[1]);
      if (rf[2] === "refunds") {
        return json({ items: state.refunds.map((r, i) => ({ id: `rfnd_c${i + 1}`, status: "processed", amount: 0, payment })).filter((_, i) => state.refunds[i].payment === payment) });
      }
      state.refunds.push({ payment, body: JSON.parse(String(init.body)) });
      return json({ id: `rfnd_c${state.refunds.length}`, status: "pending", amount: 0 });
    }
    const m = /^\/v1\/payments\/([^/]+)(\/capture)?$/.exec(path);
    const p = m && state.payments.get(decodeURIComponent(m[1]));
    if (!p) return json({ error: { code: "BAD_REQUEST_ERROR", description: "no such payment" } }, 400);
    if (m[2]) p.status = "captured";
    return json(p);
  }) as unknown as typeof fetch;
  return { state, orders: razorpayOrders(a, { baseUrl: "https://rp.fake", fetchImpl }) };
}

/** A start time `days` from today at 17:30 UTC (11 pm in India), clear of the seeded bookings. */
function at(days: number, minutes = 0): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days, 17, 30) + minutes * MIN);
}

describe.skipIf(!BASE)("cohorts (Postgres)", () => {
  let pool: pg.Pool;
  let priya: User;
  let arun: User;
  let n = 0;
  const join = (o: Record<string, unknown> = {}) => ({ name: "Asha", email: "asha@example.in", idempotencyKey: `c-${n++}-${Math.random()}`, timezone: "Europe/London", ...o });
  const cohort = (o: Partial<CohortInput> = {}): CohortInput => ({
    slug: "interview-sprint", title: "Interview sprint", description: "Three evenings of mock interviews.", priceMinor: 0, seatLimit: 2,
    durationMinutes: 90, joinUrl: "https://meet.example.com/sprint", communityUrl: "https://chat.example.com/sprint", active: false,
    sessions: [at(20), at(27), at(34)], ...o,
  });
  const notes = async (kind: string) => (await pool.query("select recipient, dedupe_key, send_at from notifications where kind = $1 order by send_at", [kind])).rows;
  const free = { auth: null, orders: null };

  beforeAll(async () => {
    const u = new URL(BASE!);
    const name = `${u.pathname.slice(1)}_c`;
    if (!/^[a-z0-9_]*test[a-z0-9_]*$/.test(name)) throw new Error(`TEST_DATABASE_URL must name a test database, got "${name}"`);
    u.pathname = `/${name}`;
    const root = new URL(BASE!);
    root.pathname = "/postgres";
    const c = new pg.Client({ connectionString: root.toString() });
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
    const store = createPgStore(pool);
    priya = (await store.getUserBySlug("priya"))!;
    arun = (await store.getUserBySlug("arun"))!;
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("checks a cohort before saving it, and shows it to guests only while it's on sale", async () => {
    const now = new Date();
    const fails = (input: CohortInput, field: string, canCharge = true) =>
      expect(saveCohort(pool, priya.id, input, canCharge, now)).rejects.toMatchObject({ fields: { [field]: expect.any(String) } });
    await fails(cohort({ priceMinor: 49_900 }), "price", false);
    await fails(cohort({ slug: "Not OK" }), "slug");
    await fails(cohort({ seatLimit: 0 }), "seatLimit");
    await fails(cohort({ durationMinutes: 5 }), "duration");
    await fails(cohort({ joinUrl: "http://insecure.example.com" }), "joinUrl");
    await fails(cohort({ active: true, joinUrl: "" }), "active");
    await fails(cohort({ sessions: [] }), "sessions");
    await fails(cohort({ sessions: [new Date(now.getTime() - DAY)] }), "sessions");
    await fails(cohort({ sessions: [at(20), at(20, 30)] }), "sessions"); // 90-minute sessions half an hour apart

    const draft = await saveCohort(pool, priya.id, cohort(), true, now);
    expect(draft).toMatchObject({ seatLimit: 2, paidCount: 0, seatsLeft: 2, locked: false });
    expect(draft.sessions.map((d) => d.getTime())).toEqual([at(20), at(27), at(34)].map((d) => d.getTime()));
    expect(await publicCohort(pool, "priya", "interview-sprint", now)).toBeNull();
    await saveCohort(pool, priya.id, cohort({ id: draft.id, active: true }), true, now);
    expect(await publicCohort(pool, "priya", "interview-sprint", now)).toMatchObject({ host: { id: priya.id, slug: "priya" }, cohort: { title: "Interview sprint" } });
    expect((await publicCohorts(pool, "priya", now))?.cohorts).toHaveLength(1);
    expect((await profileOfferings(pool, "priya", now)).cohorts.map((c) => c.slug)).toEqual(["interview-sprint"]);
    // Once the first session has passed, it's no longer offered.
    expect(await publicCohort(pool, "priya", "interview-sprint", new Date(at(21).getTime()))).toBeNull();

    // A second cohort can't clash with the first, and a slug is the host's own.
    await fails(cohort({ slug: "other", sessions: [at(27, 60)] }), "sessions");
    await fails(cohort({ title: "Copy", sessions: [at(40)] }), "slug");
    await expect(saveCohort(pool, arun.id, cohort({ id: draft.id, title: "Mine now" }), true, now)).rejects.toMatchObject({ fields: { id: expect.any(String) } });
    // Arun's own cohort at the same time is fine: it's his calendar.
    await saveCohort(pool, arun.id, cohort({ slug: "arun-sprint" }), true, now);

    // A host who isn't approved shows nothing.
    await pool.query("update users set review_status = 'suspended' where id = $1", [priya.id]);
    expect(await publicCohort(pool, "priya", "interview-sprint", now)).toBeNull();
    await pool.query("update users set review_status = 'approved' where id = $1", [priya.id]);
  });

  it("gives free places at once, once per request, up to the seat limit, with a reminder before each session", async () => {
    const now = new Date();
    const found = (await publicCohort(pool, "priya", "interview-sprint", now))!;
    const input = join();
    await expect(startEnrolment({ pool, ...free }, found, { ...input, email: "nope" }, now)).rejects.toMatchObject({ fields: { email: expect.any(String) } });
    const a = await startEnrolment({ pool, ...free }, found, input, now);
    const again = await startEnrolment({ pool, ...free }, found, input, now);
    expect(a).toMatchObject({ status: "paid", payment: null });
    expect(again.token).toBe(a.token);
    expect(await enrolmentByToken(pool, a.token)).toMatchObject({
      status: "paid", cohortTitle: "Interview sprint", timezone: "Europe/London", joinUrl: "https://meet.example.com/sprint", communityUrl: "https://chat.example.com/sprint",
    });

    const [e] = await listEnrolments(pool, priya.id);
    expect(e).toMatchObject({ guestName: "Asha", guestEmail: "asha@example.in", status: "paid", cohortTitle: "Interview sprint" });
    expect(await notes("cohort_receipt_guest")).toEqual([expect.objectContaining({ recipient: "asha@example.in", dedupe_key: `cohort:${e.id}:cohort_receipt_guest` })]);
    expect(await notes("cohort_sale_host")).toEqual([expect.objectContaining({ recipient: priya.email, dedupe_key: `cohort:${e.id}:cohort_sale_host` })]);
    const reminders = await notes("cohort_reminder_guest");
    expect(reminders.map((r) => r.dedupe_key)).toEqual([at(20), at(27), at(34)].map((d) => `cohort:${e.id}:cohort_reminder_guest:${d.getTime()}`));
    expect(reminders.map((r) => (r.send_at as Date).getTime())).toEqual([at(19), at(26), at(33)].map((d) => d.getTime()));

    await startEnrolment({ pool, ...free }, found, join({ name: "Ravi", email: "ravi@example.in" }), now);
    await expect(startEnrolment({ pool, ...free }, found, join({ name: "Meena", email: "meena@example.in" }), now)).rejects.toBeInstanceOf(CohortFullError);
    expect((await publicCohort(pool, "priya", "interview-sprint", now))?.cohort).toMatchObject({ paidCount: 2, seatsLeft: 0, locked: true });

    // People have joined: the dates and the length are fixed, and the seats can't drop below the places given.
    const base = cohort({ id: found.cohort.id, active: true });
    await expect(saveCohort(pool, priya.id, { ...base, sessions: [at(21), at(27), at(34)] }, true, now)).rejects.toMatchObject({ fields: { sessions: expect.any(String) } });
    await expect(saveCohort(pool, priya.id, { ...base, durationMinutes: 60 }, true, now)).rejects.toMatchObject({ fields: { sessions: expect.any(String) } });
    await expect(saveCohort(pool, priya.id, { ...base, seatLimit: 1 }, true, now)).rejects.toMatchObject({ fields: { seatLimit: expect.any(String) } });
    expect(await saveCohort(pool, priya.id, { ...base, title: "Interview sprint (Dec)", seatLimit: 3 }, true, now)).toMatchObject({ title: "Interview sprint (Dec)", seatsLeft: 1 });
    // A free place has nothing to refund.
    expect(await refundEnrolment(pool, priya.id, e.id, now)).toBe("not_refundable");
  });

  it("renders a queued email from the enrolment as it is now", async () => {
    const now = new Date();
    const [e] = await listEnrolments(pool, priya.id);
    const { rows: [{ token }] } = await pool.query("select token from cohort_enrolments where id = $1", [e.id]);
    const receipt = await renderCohort(pool, { dedupe_key: `cohort:${e.id}:cohort_receipt_guest` }, "https://h.test", now);
    expect(receipt).toMatchObject({ subject: expect.stringContaining("Interview sprint") });
    expect((receipt as { text: string }).text).toContain(`https://h.test/c/${token}`);
    const reminder = await renderCohort(pool, { dedupe_key: `cohort:${e.id}:cohort_reminder_guest:${at(27).getTime()}` }, "https://h.test", now);
    expect((reminder as { text: string }).text).toContain("session 2 of 3");
    // A reminder for a session that has started, or that isn't on the cohort, is skipped.
    expect(await renderCohort(pool, { dedupe_key: `cohort:${e.id}:cohort_reminder_guest:${at(20).getTime()}` }, "https://h.test", new Date(at(20, 5).getTime()))).toEqual({ skip: "session has started" });
    expect(await renderCohort(pool, { dedupe_key: `cohort:${e.id}:cohort_reminder_guest:${at(22).getTime()}` }, "https://h.test", now)).toEqual({ skip: "session no longer exists" });
  });

  it("holds a cohort's sessions on the host's calendar while it's on sale or anyone has a place", async () => {
    const store = createPgStore(pool);
    const holds = await cohortHolds(pool, priya.id, at(19), at(40));
    expect(holds.map((h) => [h.start.getTime(), h.end.getTime()])).toEqual([at(20), at(27), at(34)].map((d) => [d.getTime(), d.getTime() + 90 * MIN]));
    expect(await store.listCohortHolds(priya.id, at(26), at(28))).toHaveLength(1);
    // Arun's cohort is a draft with nobody in it, so it holds nothing.
    expect(await cohortHolds(pool, arun.id, at(19), at(40))).toEqual([]);
  });

  it("takes payment, holds a seat during checkout, and refunds a payment that lands once the cohort is full", async () => {
    const t0 = new Date();
    const paid = await saveCohort(pool, priya.id, cohort({ slug: "paid-sprint", title: "Paid sprint", priceMinor: 49_900, seatLimit: 1, active: true, sessions: [at(50), at(57)] }), true, t0);
    const found = (await publicCohort(pool, "priya", "paid-sprint", t0))!;
    const fake = fakeRazorpay();
    const deps = { pool, auth, orders: fake.orders };

    const late = await startEnrolment(deps, found, join({ email: "late@example.in" }), t0);
    expect(late).toMatchObject({ status: "pending", payment: { keyId: "rzp_test_CohortHost1", amount: 49_900 } });
    expect(fake.state.orders[0]).toMatchObject({ amount: 49_900, receipt: expect.stringMatching(/^c-/) });
    expect(await enrolmentByToken(pool, late.token)).toMatchObject({ status: "pending", joinUrl: null, communityUrl: null });
    // The checkout holds the only seat for half an hour.
    await expect(startEnrolment(deps, found, join(), new Date(t0.getTime() + 10 * MIN))).rejects.toBeInstanceOf(CohortFullError);

    const t1 = new Date(t0.getTime() + 31 * MIN);
    const prompt = await startEnrolment(deps, found, join({ name: "Ravi", email: "ravi@example.in" }), t1);
    const orderId = prompt.payment!.orderId;
    fake.state.payments.set("pay_c1", { id: "pay_c1", order_id: orderId, amount: 49_900, currency: "INR", status: "created" });
    await expect(confirmEnrolment(deps, { token: prompt.token, paymentId: "pay_c1", signature: "bad" }, t1)).rejects.toMatchObject({ reason: "bad_signature" });
    await expect(confirmEnrolment(deps, { token: prompt.token, paymentId: "pay_c1", signature: sign(orderId, "pay_c1") }, t1)).rejects.toMatchObject({ reason: "not_paid" });
    fake.state.payments.get("pay_c1")!.status = "authorized";
    expect(await confirmEnrolment(deps, { token: prompt.token, paymentId: "pay_c1", signature: sign(orderId, "pay_c1") }, t1)).toBe("paid");
    expect(await enrolmentByToken(pool, prompt.token)).toMatchObject({ status: "paid", joinUrl: "https://meet.example.com/sprint" });
    const docsFor = async (token: string) => (await pool.query(
      "select v.kind, v.total_minor, v.description from invoices v join cohort_enrolments e on e.id = v.cohort_enrolment_id where e.token = $1 order by v.created_at", [token])).rows;
    // No GST details for Priya here: Ravi gets a plain receipt for his place.
    expect(await docsFor(prompt.token)).toEqual([{ kind: "receipt", total_minor: 49_900, description: "Cohort: Paid sprint" }]);

    // The first guest pays after all: the seat is gone, so the money goes back and they're told why.
    fake.state.payments.set("pay_c2", { id: "pay_c2", order_id: late.payment!.orderId, amount: 49_900, currency: "INR", status: "captured" });
    const jobDeps = { pool, authFor: async () => auth, ordersFor: () => fake.orders, platformAuth: async () => null };
    expect(await runCohortJobs(jobDeps, new Date(t0.getTime() + 40 * MIN))).toMatchObject({ full: 1, paid: 0, errors: 0 });
    expect(await enrolmentByToken(pool, late.token)).toMatchObject({ status: "refund_pending", refundReason: "full", joinUrl: null });
    expect(await runCohortJobs(jobDeps, new Date(t0.getTime() + 42 * MIN))).toMatchObject({ refunded: 1, errors: 0 });
    expect(await enrolmentByToken(pool, late.token)).toMatchObject({ status: "refunded" });
    expect(fake.state.refunds.map((r) => r.payment)).toEqual(["pay_c2"]);
    // They never had a place, so the host's list and sale notices leave them out.
    expect((await listEnrolments(pool, priya.id)).filter((e) => e.cohortId === paid.id).map((e) => e.guestEmail)).toEqual(["ravi@example.in"]);
    const { rows: [{ id: lateId }] } = await pool.query("select id from cohort_enrolments where token = $1", [late.token]);
    expect(await renderCohort(pool, { dedupe_key: `cohort:${lateId}:cohort_sale_host` }, "https://h.test", t1)).toEqual({ skip: "the cohort was full" });
    const refundMail = await renderCohort(pool, { dedupe_key: `cohort:${lateId}:cohort_refund_guest` }, "https://h.test", t1);
    expect((refundMail as { text: string }).text).toContain("last seat");

    // The host refunds the paid place: once, only their own, and the job returns the money.
    const [placed] = (await listEnrolments(pool, priya.id)).filter((e) => e.cohortId === paid.id);
    expect(await refundEnrolment(pool, arun.id, placed.id, t1)).toBe("not_found");
    expect(await refundEnrolment(pool, priya.id, placed.id, t1)).toBe("refunding");
    expect(await refundEnrolment(pool, priya.id, placed.id, t1)).toBe("not_refundable");
    expect(await enrolmentByToken(pool, prompt.token)).toMatchObject({ status: "refund_pending", refundReason: "host", joinUrl: null });
    expect(await runCohortJobs(jobDeps, new Date(t0.getTime() + 50 * MIN))).toMatchObject({ refunded: 1, errors: 0 });
    expect(fake.state.refunds.map((r) => r.payment)).toEqual(["pay_c2", "pay_c1"]);
    // Ravi's receipt is reversed; the late payer never had a place, so never had a receipt.
    expect((await docsFor(prompt.token)).map((d) => d.kind)).toEqual(["receipt", "refund_receipt"]);
    expect(await docsFor(late.token)).toEqual([]);
    expect((await notes("cohort_refund_guest")).map((r) => r.recipient).sort()).toEqual(["late@example.in", "ravi@example.in"]);
  });

  it("counts paid places and the host's refunds in earnings, and leaves out a payment refunded because the cohort was full", async () => {
    const now = new Date();
    const period = { kind: "custom" as const, from: new Date(now.getTime() - DAY), to: new Date(now.getTime() + 3 * DAY), first: "", last: "", timezone: "Asia/Kolkata", clamped: false };
    const r = (await businessReport(pool, priya.id, period, now))!;
    // Ravi's ₹499 place, later refunded by the host; the late payer's refund (cohort full) is neither a sale nor a refund.
    expect(r.currencies[0]).toMatchObject({ currency: "INR", cohortsMinor: 49_900, refundsMinor: 49_900 });
    expect(r.byEventType.find((l) => l.eventName === "Paid sprint")).toMatchObject({ otherMinor: 0 });
    const { rows: [{ paid_at: paidAt }] } = await pool.query("select paid_at from cohort_enrolments where guest_email = 'ravi@example.in'");
    expect(await monthlyEarnings(pool, priya.id, monthOf(paidAt), now)).toMatchObject({ otherSalesMinor: 49_900 });
  });

  it("fails a checkout never paid after a day", async () => {
    const t0 = new Date();
    await saveCohort(pool, priya.id, cohort({ slug: "unpaid", title: "Unpaid", priceMinor: 9_900, seatLimit: 5, active: true, sessions: [at(70)] }), true, t0);
    const found = (await publicCohort(pool, "priya", "unpaid", t0))!;
    const fake = fakeRazorpay();
    const started = await startEnrolment({ pool, auth, orders: fake.orders }, found, join(), t0);
    const jobDeps = { pool, authFor: async () => auth, ordersFor: () => fake.orders, platformAuth: async () => null };
    expect(await runCohortJobs(jobDeps, new Date(t0.getTime() + 2 * DAY))).toMatchObject({ failed: 1 });
    expect((await enrolmentByToken(pool, started.token))?.status).toBe("failed");
  });

  it("refuses a paid cohort on the free plan, an unknown cohort and a full one", async () => {
    const fake = fakeRazorpay();
    const split = { ...auth, collection: { mode: "split" as const, commissionBps: 0, routeAccount: "acc_Host1234", sale: true as const } };
    const deps = { pool, authFor: async () => auth, saleCollectFor: async () => split, ordersFor: () => fake.orders, planFor: async () => "free" as const };
    const now = new Date();
    expect(await handleStartEnrolment(pool, deps, "priya", "unpaid", join(), now)).toMatchObject({ status: 409, body: { error: "payments_unavailable" } });
    // A paid place can't be sold without the Route split (5 Dec 2026), never commission-free on the host's own account.
    expect(await handleStartEnrolment(pool, { ...deps, saleCollectFor: async () => null, planFor: async () => "solo" as const }, "priya", "unpaid", join({ email: "z@example.in" }), now))
      .toMatchObject({ status: 409, body: { error: "payments_unavailable" } });
    expect(await handleStartEnrolment(pool, { ...deps, planFor: async () => "solo" as const }, "priya", "unpaid", join(), now)).toMatchObject({ status: 200, body: { status: "pending" } });
    expect(await handleStartEnrolment(pool, deps, "priya", "nope", join(), now)).toMatchObject({ status: 404 });
    expect(await handleStartEnrolment(pool, deps, "arun", "unpaid", join(), now)).toMatchObject({ status: 404 });
    expect(await handleStartEnrolment(pool, deps, "priya", "interview-sprint", join({ email: "x@example.in" }), now)).toMatchObject({ status: 200, body: { status: "paid" } });
    expect(await handleStartEnrolment(pool, deps, "priya", "interview-sprint", join({ email: "y@example.in" }), now)).toMatchObject({ status: 409, body: { error: "full" } });
  });

  it("renders the sale notice in the host's language and the guest's emails in English", () => {
    const c = {
      hostName: "Priya", hostEmail: "p@x.in", guestName: "Asha", guestEmail: "a@x.in", cohortTitle: "Sprint", priceMinor: 49_900,
      sessions: [at(20), at(27)], guestTimezone: "Asia/Kolkata", seatsLeft: 3, guestUrl: "https://h.test/c/abc", dashboardUrl: "https://h.test/dashboard/cohorts",
    };
    expect(renderCohortMail("cohort_sale_host", { ...c, hostLocale: "ta" }).subject).toBe("Sprint-இல் புதிய இடம்");
    expect(renderCohortMail("cohort_sale_host", c).subject).toBe("New place in Sprint");
    const receipt = renderCohortMail("cohort_receipt_guest", c);
    expect(receipt.text).toContain("https://h.test/c/abc");
    expect(renderCohortMail("cohort_reminder_guest", { ...c, sessionStart: at(27) }).text).toContain("session 2 of 2");
    expect(renderCohortMail("cohort_refund_guest", { ...c, refundReason: "host" }).text).toContain("Priya refunded your place");
  });
});
