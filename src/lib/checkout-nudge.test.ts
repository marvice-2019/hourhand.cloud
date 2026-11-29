import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "../../scripts/migrate";
import { seed } from "../../scripts/seed";
import { checkoutNudgeMail, NUDGE_AFTER_MS, queueCheckoutNudges, setCheckoutNudge } from "./checkout-nudge";
import { createPgStore } from "./data/pg-store";
import type { DataStore, EventType, User } from "./data/types";
import { renderCheckoutNudgeMail } from "./mail/templates";

const BASE = process.env.TEST_DATABASE_URL;
const MIN = 60_000;
const NOW = new Date(Date.UTC(2031, 5, 10, 9, 0));

describe("the email to a guest whose payment didn't finish", () => {
  it("is in the guest's language, links back and replies to the host", () => {
    const m = renderCheckoutNudgeMail({ locale: "hi", guestName: "Meera", hostName: "Priya Raman", hostEmail: "priya@example.com", eventName: "Coaching", url: "https://h.test/priya/coaching?lang=hi" });
    expect(m.subject).toBe("Priya Raman के साथ आपकी बुकिंग पूरी नहीं हुई");
    expect(m.text).toContain("https://h.test/priya/coaching?lang=hi");
    expect(m.replyTo).toBe("priya@example.com");
    const en = renderCheckoutNudgeMail({ locale: "en", guestName: "Meera", hostName: "Priya", hostEmail: null, eventName: "Coaching", url: "https://h.test/p" });
    expect(en.text).toContain("Hi Meera, the payment for Coaching with Priya didn't finish, so the time wasn't booked.");
    expect(en.replyTo).toBeUndefined();
  });
});

describe.skipIf(!BASE)("follow-ups for payments that didn't finish (TEST_DATABASE_URL)", () => {
  let pool: pg.Pool;
  let store: DataStore;
  let priya: User;
  let coaching: EventType;
  let day = 0;

  beforeAll(async () => {
    const u = new URL(BASE!);
    const name = `${u.pathname.slice(1)}_nudge`;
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
    coaching = (await store.listEventTypes(priya.id)).find((e) => e.slug === "coaching")!;
  });

  afterAll(async () => {
    await pool?.end();
  });

  beforeEach(async () => {
    await pool.query("delete from notifications where kind = 'checkout_nudge_guest'");
    // Each test starts with no lapsed holds of its own: earlier tests' ones stop qualifying.
    await pool.query("update bookings set cancel_reason = 'Earlier test' where host_id = $1 and cancel_reason = 'Payment not completed'", [priya.id]);
    await setCheckoutNudge(pool, priya.id, true);
  });

  /** A booking whose payment hold lapsed `minutesAgo` minutes before NOW, with its payment in `status`. */
  async function lapsed(email: string, minutesAgo: number, status: "failed" | "pending" | "paid" = "failed", locale = "en") {
    const b = await store.createBooking({
      eventTypeId: coaching.id, startAt: new Date(Date.UTC(2031, 6, 1 + day++, 4, 0)), idempotencyKey: `nudge-${Math.random()}`,
      invitee: { name: "Meera", email, timezone: "Asia/Kolkata", phone: null, answers: [], locale },
    });
    const at = new Date(NOW.getTime() - minutesAgo * MIN);
    await pool.query(
      "update bookings set status = 'cancelled', cancelled_by = 'system', cancel_reason = 'Payment not completed', cancelled_at = $2, created_at = $3 where id = $1",
      [b.id, at, new Date(at.getTime() - 15 * MIN)]);
    await pool.query("insert into payments (booking_id, host_id, provider, amount_minor, currency, status) values ($1, $2, 'razorpay', 150000, 'INR', $3)", [b.id, priya.id, status]);
    return b.id;
  }

  const queued = async () => (await pool.query("select recipient, booking_id from notifications where kind = 'checkout_nudge_guest' order by recipient")).rows;

  it("queues one email once the late-payment window has passed", async () => {
    const early = await lapsed("early@example.com", 20);
    const ready = await lapsed("ready@example.com", NUDGE_AFTER_MS / MIN + 5);
    const stale = await lapsed("stale@example.com", 26 * 60);
    expect(await queueCheckoutNudges(pool, NOW)).toBe(1);
    expect(await queued()).toEqual([{ recipient: "ready@example.com", booking_id: ready }]);
    // Run again: nothing more for the same guest.
    expect(await queueCheckoutNudges(pool, NOW)).toBe(0);
    expect([early, stale]).toHaveLength(2);
  });

  it("stays quiet when the host hasn't switched it on", async () => {
    await setCheckoutNudge(pool, priya.id, false);
    await lapsed("off@example.com", 40);
    expect(await queueCheckoutNudges(pool, NOW)).toBe(0);
  });

  it("skips a payment that landed late and a guest who has booked again", async () => {
    await lapsed("late@example.com", 40, "paid");
    await lapsed("again@example.com", 40);
    const rebooked = await store.createBooking({
      eventTypeId: coaching.id, startAt: new Date(Date.UTC(2031, 7, 1, 4, 0)), idempotencyKey: `again-${Math.random()}`,
      invitee: { name: "Meera", email: "Again@Example.com", timezone: "Asia/Kolkata", phone: null, answers: [] },
    });
    await pool.query("update bookings set created_at = $2 where id = $1", [rebooked.id, new Date(NOW.getTime() - 5 * MIN)]);
    expect(await queueCheckoutNudges(pool, NOW)).toBe(0);
  });

  it("sends at most one a week to a guest, even after two lapsed payments", async () => {
    await lapsed("twice@example.com", 50);
    await lapsed("twice@example.com", 40);
    expect(await queueCheckoutNudges(pool, NOW)).toBe(1);
    await lapsed("twice@example.com", 36);
    expect(await queueCheckoutNudges(pool, new Date(NOW.getTime() + 10 * MIN))).toBe(0);
  });

  it("builds the email at send time, and skips it if things changed", async () => {
    const id = await lapsed("mail@example.com", 40, "failed", "ta");
    const mail = await checkoutNudgeMail(pool, id, "https://hourhand.test/");
    expect("subject" in mail && mail.text).toContain("https://hourhand.test/priya/coaching?lang=ta");
    await setCheckoutNudge(pool, priya.id, false);
    expect(await checkoutNudgeMail(pool, id, "https://hourhand.test")).toEqual({ skip: "host switched follow-ups off" });
  });
});
