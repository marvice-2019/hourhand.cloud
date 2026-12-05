import type pg from "pg";
import { BillingApiError } from "../billing/providers";
import { hostDisplayName } from "../display-name";
import { kickJobs } from "../jobs/kick";
import { authForPayment, type PaymentCheckDeps } from "../payments/booking-payments";
import type { HostRazorpayAuth } from "../payments/host-razorpay";
import { collectionTerms } from "../payments/platform";
import type { RazorpayOrders, RazorpayPayment } from "../payments/razorpay-orders";
import { creditNoteForCohortEnrolment, invoiceForCohortEnrolment } from "../gst/invoices";

// Cohorts (B31, like Topmate's, and more): a host runs a fixed set of live group sessions on set dates and sells one place
// in all of them, with a seat limit. Guests join at /<slug>/cohorts/<cohort>, pay the host's Razorpay (or Hourhand's,
// B18) or join free, and get their private page /c/<token> with every date in their own time zone, the join link and the
// group link. Each guest is reminded a day before every session. The dates block the host's booking times, a checkout
// holds its seat for 30 minutes, and a payment that lands after the last seat went is refunded in full by itself.

type Db = Pick<pg.Pool, "query">;
const MINUTE = 60_000;
const DAY = 1_440 * MINUTE;
const CURRENCY = "INR";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{48}$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
const HTTPS = /^https:\/\/[^\s]+$/;
export const MAX_PRICE_MINOR = 10_000_000;
export const MAX_COHORTS = 20;
export const MAX_SESSIONS = 20;
export const SEATS = { min: 1, max: 500 } as const;
export const DURATION = { min: 15, max: 480 } as const;
/** How long an unpaid checkout keeps its seat. */
export const HOLD_MINUTES = 30;
/** Each guest's reminder goes this long before every session. */
export const REMIND_BEFORE_MS = DAY;

export interface Cohort {
  id: string; slug: string; title: string; description: string | null; priceMinor: number; currency: "INR";
  seatLimit: number; durationMinutes: number; joinUrl: string | null; communityUrl: string | null; active: boolean;
  /** The session start times, earliest first. */
  sessions: Date[];
  /** Places paid for. */
  paidCount: number;
  /** Seats still free: the limit less paid places and checkouts still holding theirs. */
  seatsLeft: number;
  /** Someone has a place or a checkout holding one, so the dates and the length can't change. */
  locked: boolean;
}
export type EnrolmentStatus = "pending" | "paid" | "failed" | "refund_pending" | "refunded";
export interface Enrolment {
  id: string; cohortId: string; cohortTitle: string; guestName: string; guestEmail: string; priceMinor: number; currency: "INR";
  status: EnrolmentStatus; refundReason: "host" | "full" | null; paidAt: Date | null; createdAt: Date;
}

export class CohortInputError extends Error {
  constructor(readonly fields: Record<string, string>) {
    super("Invalid cohort input");
    this.name = "CohortInputError";
  }
}

/** Columns for a cohort `c`, with its sessions and seats as of the timestamp in parameter `now`. */
const columns = (now: string) => `c.id, c.slug, c.title, c.description, c.price_minor, c.seat_limit, c.duration_minutes, c.join_url, c.community_url, c.active,
  array(select s.starts_at from cohort_sessions s where s.cohort_id = c.id order by s.starts_at) as sessions,
  (select count(*)::int from cohort_enrolments e where e.cohort_id = c.id and e.status = 'paid') as paid_count,
  (select count(*)::int from cohort_enrolments e where e.cohort_id = c.id and e.status = 'pending'
     and e.created_at > ${now}::timestamptz - ${HOLD_MINUTES} * interval '1 minute') as held_count`;
const toCohort = (r: Record<string, unknown>): Cohort => ({
  id: r.id as string, slug: r.slug as string, title: r.title as string, description: (r.description as string | null) ?? null,
  priceMinor: r.price_minor as number, currency: "INR", seatLimit: r.seat_limit as number, durationMinutes: r.duration_minutes as number,
  joinUrl: (r.join_url as string | null) ?? null, communityUrl: (r.community_url as string | null) ?? null, active: r.active as boolean,
  sessions: ((r.sessions as Date[] | null) ?? []).map((d) => new Date(d)), paidCount: r.paid_count as number,
  seatsLeft: Math.max(0, (r.seat_limit as number) - (r.paid_count as number) - (r.held_count as number)),
  locked: (r.paid_count as number) + (r.held_count as number) > 0,
});

export async function listCohorts(db: Db, hostId: string, now: Date): Promise<Cohort[]> {
  if (!UUID.test(hostId)) return [];
  const { rows } = await db.query(`select ${columns("$2")} from cohorts c where c.host_id = $1 order by c.created_at`, [hostId, now]);
  return rows.map(toCohort);
}

export async function getCohort(db: Db, hostId: string, id: string, now: Date): Promise<Cohort | null> {
  if (!UUID.test(id) || !UUID.test(hostId)) return null;
  const { rows: [r] } = await db.query(`select ${columns("$3")} from cohorts c where c.host_id = $1 and c.id = $2`, [hostId, id, now]);
  return r ? toCohort(r) : null;
}

export interface CohortInput {
  id?: string; slug: string; title: string; description: string; priceMinor: number; seatLimit: number; durationMinutes: number;
  joinUrl: string; communityUrl: string; active: boolean;
  /** The session start times, in any order. */
  sessions: Date[];
}

const sameTimes = (a: Date[], b: Date[]) => {
  const x = a.map((d) => d.getTime()).sort((p, q) => p - q), y = b.map((d) => d.getTime()).sort((p, q) => p - q);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

async function inTx<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Creates or updates one of the host's cohorts. canCharge says whether the host may set a price (a paid plan and an
 * account that can take the money, checked by the caller). The dates must be in the future, apart from each other, and
 * clear of the host's other cohorts and bookings. Once anyone has a place (or a checkout holding one), the dates and the
 * length are fixed, so nobody's plans change under them; the rest can still be edited.
 */
export async function saveCohort(pool: pg.Pool, hostId: string, input: CohortInput, canCharge: boolean, now: Date): Promise<Cohort> {
  const fields: Record<string, string> = {};
  const slug = input.slug.trim().toLowerCase(), title = input.title.trim(), description = input.description.trim();
  const joinUrl = input.joinUrl.trim(), communityUrl = input.communityUrl.trim();
  if (!SLUG.test(slug)) fields.slug = "Use 1 to 60 lowercase letters, numbers and dashes.";
  if (title.length < 1 || title.length > 120) fields.title = "Enter a title (up to 120 characters).";
  if (description.length > 2000) fields.description = "Keep it to 2,000 characters.";
  if (!Number.isInteger(input.priceMinor) || input.priceMinor < 0 || input.priceMinor > MAX_PRICE_MINOR) fields.price = "Enter a price from ₹0 (free) to ₹1,00,000.";
  else if (input.priceMinor > 0 && input.priceMinor < 100) fields.price = "A paid cohort costs at least ₹1.";
  else if (input.priceMinor > 0 && !canCharge) fields.price = "Charging needs a paid plan and a connected Razorpay account.";
  if (!Number.isInteger(input.seatLimit) || input.seatLimit < SEATS.min || input.seatLimit > SEATS.max) fields.seatLimit = `Seats: ${SEATS.min} to ${SEATS.max}.`;
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < DURATION.min || input.durationMinutes > DURATION.max) fields.duration = `Each session lasts ${DURATION.min} to ${DURATION.max} minutes.`;
  if (joinUrl && (!HTTPS.test(joinUrl) || joinUrl.length > 500)) fields.joinUrl = "Enter an https:// link (up to 500 characters).";
  if (communityUrl && (!HTTPS.test(communityUrl) || communityUrl.length > 500)) fields.communityUrl = "Enter an https:// link (up to 500 characters).";
  if (input.id !== undefined && !UUID.test(input.id)) fields.id = "Not found.";
  if (Object.keys(fields).length) throw new CohortInputError(fields);

  const existing = input.id ? await getCohort(pool, hostId, input.id, now) : null;
  if (input.id && !existing) throw new CohortInputError({ id: "Not found." });
  const times = [...new Map(input.sessions.map((d) => [d.getTime(), d])).values()].sort((a, b) => a.getTime() - b.getTime());
  const changed = !existing || !sameTimes(existing.sessions, times) || existing.durationMinutes !== input.durationMinutes;
  // A place paid for, or a checkout still in its hold, fixes the dates.
  if (existing?.locked && changed) fields.sessions = "Someone has joined, so the dates and the length can't change now.";
  if (!fields.sessions && changed) {
    const ms = input.durationMinutes * MINUTE;
    if (times.length < 1 || times.length > MAX_SESSIONS) fields.sessions = `Add 1 to ${MAX_SESSIONS} sessions.`;
    else if (times.some((d) => d.getTime() <= now.getTime())) fields.sessions = "Every session must be in the future.";
    else if (times.some((d, i) => i > 0 && d.getTime() < times[i - 1].getTime() + ms)) fields.sessions = "Two sessions overlap. Space them at least one session apart.";
    else {
      const { rows: [cohortClash] } = await pool.query(
        `select 1 from cohort_sessions s join cohorts c on c.id = s.cohort_id
          where c.host_id = $1 and ($2::uuid is null or c.id <> $2::uuid)
            and exists (select 1 from unnest($3::timestamptz[]) t(at)
                         where s.starts_at < t.at + $4 * interval '1 minute' and s.starts_at + c.duration_minutes * interval '1 minute' > t.at)
          limit 1`, [hostId, existing?.id ?? null, times, input.durationMinutes]);
      const bookingClash = cohortClash ? null : (await pool.query(
        `select 1 from bookings b where b.host_id = $1 and b.status in ('confirmed', 'pending_payment', 'pending_approval')
            and exists (select 1 from unnest($2::timestamptz[]) t(at) where b.start_at < t.at + $3 * interval '1 minute' and b.end_at > t.at)
          limit 1`, [hostId, times, input.durationMinutes])).rows[0];
      if (cohortClash) fields.sessions = "A session clashes with one of your other cohorts.";
      else if (bookingClash) fields.sessions = "A session clashes with a booking you already have.";
    }
  }
  if (existing && input.seatLimit < existing.paidCount) fields.seatLimit = `${existing.paidCount} people have joined, so keep at least that many seats.`;
  if (input.active && !joinUrl) fields.active = "Add the join link before you put it on sale.";
  if (!existing) {
    const { rows: [{ n }] } = await pool.query("select count(*)::int as n from cohorts where host_id = $1", [hostId]);
    if (n >= MAX_COHORTS) fields.limit = `You can have up to ${MAX_COHORTS} cohorts.`;
  }
  if (Object.keys(fields).length) throw new CohortInputError(fields);

  const values = [hostId, slug, title, description || null, input.priceMinor, input.seatLimit, input.durationMinutes, joinUrl || null, communityUrl || null, input.active];
  try {
    const id = await inTx(pool, async (client) => {
      const { rows: [r] } = existing
        ? await client.query(
          `update cohorts set slug = $2, title = $3, description = $4, price_minor = $5, seat_limit = $6, duration_minutes = $7, join_url = $8,
             community_url = $9, active = $10, updated_at = now() where host_id = $1 and id = $11 returning id`, [...values, existing.id])
        : await client.query(
          `insert into cohorts (host_id, slug, title, description, price_minor, seat_limit, duration_minutes, join_url, community_url, active)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`, values);
      if (changed) {
        await client.query("delete from cohort_sessions where cohort_id = $1", [r.id]);
        await client.query("insert into cohort_sessions (cohort_id, starts_at) select $1, unnest($2::timestamptz[])", [r.id, times]);
      }
      return r.id as string;
    });
    return (await getCohort(pool, hostId, id, now)) as Cohort;
  } catch (error) {
    if ((error as { code?: string }).code === "23505") throw new CohortInputError({ slug: "Another of your cohorts already uses this link." });
    throw error;
  }
}

export interface PublicHost { id: string; name: string; slug: string; timezone: string }
export interface PublicCohort { host: PublicHost; cohort: Cohort }

/** On sale, for a public host, with a join link, and taking guests: its first session hasn't started. */
const PUBLIC_WHERE = `u.slug = $1 and c.active and c.join_url is not null and u.deleted_at is null and u.review_status = 'approved'
  and (select min(s.starts_at) from cohort_sessions s where s.cohort_id = c.id) > $2`;
const HOST_COLUMNS = "u.id as host_id, u.name as host_name, u.email::text as host_email, u.slug::text as host_slug, u.timezone as host_timezone";
const toHost = (r: Record<string, unknown>): PublicHost => ({
  id: r.host_id as string, name: hostDisplayName(r.host_name as string | null, r.host_email as string), slug: r.host_slug as string, timezone: r.host_timezone as string,
});

/** A host's cohorts that guests can join now, soonest first. */
export async function publicCohorts(db: Db, slug: string, now: Date): Promise<{ host: PublicHost; cohorts: Cohort[] } | null> {
  const { rows } = await db.query(
    `select ${columns("$2")}, ${HOST_COLUMNS} from cohorts c join users u on u.id = c.host_id
      where ${PUBLIC_WHERE} order by (select min(s.starts_at) from cohort_sessions s where s.cohort_id = c.id)`, [slug, now]);
  if (!rows.length) return null;
  return { host: toHost(rows[0]), cohorts: rows.map(toCohort) };
}

export async function publicCohort(db: Db, slug: string, cohortSlug: string, now: Date): Promise<PublicCohort | null> {
  if (!SLUG.test(cohortSlug)) return null;
  const { rows: [r] } = await db.query(
    `select ${columns("$2")}, ${HOST_COLUMNS} from cohorts c join users u on u.id = c.host_id
      where ${PUBLIC_WHERE} and c.slug = $3`, [slug, now, cohortSlug]);
  return r ? { host: toHost(r), cohort: toCohort(r) } : null;
}

export type CohortMailKind = "cohort_sale_host" | "cohort_receipt_guest" | "cohort_refund_guest" | "cohort_reminder_guest";

/** Queues an email for an enrolment (the worker renders it from the enrolment's current state). */
async function notify(db: Db, e: { id: string; host_id: string }, kind: CohortMailKind, to: string, sendAt: Date, suffix = "") {
  await db.query(
    `insert into notifications (booking_id, user_id, channel, kind, recipient, send_at, dedupe_key)
     values (null, $1, 'email', $2, $3, $4, $5) on conflict (dedupe_key) do nothing`, [e.host_id, kind, to, sendAt, `cohort:${e.id}:${kind}${suffix}`]);
}

export interface EnrolmentCheckout { orderId: string; keyId: string; amount: number; currency: string }
export class EnrolmentStartError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
    this.name = "EnrolmentStartError";
  }
}
/** Every seat is taken (paid, or held by a checkout in its first 30 minutes). */
export class CohortFullError extends Error {
  constructor() {
    super("This cohort is full");
    this.name = "CohortFullError";
  }
}

/**
 * Gives an enrolment its place (free, or just paid), if a seat is still free for it: the guest gets their receipt and a
 * reminder before each session to come, and the host is told. A payment that lands once every seat is paid for (its
 * checkout's hold ran out meanwhile) is refunded in full instead, and the guest is told why.
 */
async function markPaid(client: Db, id: string, now: Date, paid: { paymentId: string } | null): Promise<"paid" | "full" | null> {
  const { rows: [locked] } = await client.query(
    `select c.id, c.seat_limit from cohorts c join cohort_enrolments e on e.cohort_id = c.id where e.id = $1 for update of c`, [id]);
  if (!locked) return null;
  const { rows: [{ n }] } = await client.query(
    "select count(*)::int as n from cohort_enrolments where cohort_id = $1 and status = 'paid' and id <> $2", [locked.id, id]);
  if (n >= locked.seat_limit) {
    if (!paid) return null;
    const { rows: [e] } = await client.query(
      `update cohort_enrolments set status = 'refund_pending', refund_reason = 'full', provider_payment_id = $3, refunded_at = $2, updated_at = $2, last_error = null
        where id = $1 and status in ('pending', 'failed') returning id, host_id, guest_email::text as guest_email`, [id, now, paid.paymentId]);
    if (!e) return null;
    await notify(client, e, "cohort_refund_guest", e.guest_email, now);
    return "full";
  }
  const { rows: [e] } = await client.query(
    `update cohort_enrolments e set status = 'paid', paid_at = $2, updated_at = $2, provider_payment_id = coalesce($3, e.provider_payment_id), last_error = null
      where e.id = $1 and e.status in ('pending', 'failed')
      returning e.id, e.host_id, e.cohort_id, e.guest_email::text as guest_email, (select email::text from users where id = e.host_id) as host_email`,
    [id, now, paid?.paymentId ?? null]);
  if (!e) return null;
  await notify(client, e, "cohort_receipt_guest", e.guest_email, now);
  await notify(client, e, "cohort_sale_host", e.host_email, now);
  // The guest's tax invoice (a GST-registered host) or receipt, for the full price.
  await invoiceForCohortEnrolment(client, e.id, now);
  const { rows: sessions } = await client.query("select starts_at from cohort_sessions where cohort_id = $1 order by starts_at", [e.cohort_id]);
  for (const s of sessions) {
    const at = new Date(s.starts_at as Date);
    const sendAt = new Date(at.getTime() - REMIND_BEFORE_MS);
    // A session less than a day away gets no reminder: the receipt that goes now already names it.
    if (sendAt > now) await notify(client, e, "cohort_reminder_guest", e.guest_email, sendAt, `:${at.getTime()}`);
  }
  return "paid";
}

const isZone = (tz: string) => {
  if (!tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/**
 * Starts an enrolment: validated, stored once per request key while a seat is free, then given its place at once (free)
 * or a Razorpay order on the account that collects for the host. A repeat of the request returns the same enrolment.
 */
export async function startEnrolment(
  deps: { pool: pg.Pool; auth: HostRazorpayAuth | null; orders: RazorpayOrders | null }, found: PublicCohort, input: unknown, now: Date,
): Promise<{ token: string; status: EnrolmentStatus; payment: EnrolmentCheckout | null }> {
  const body = (input ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : "");
  const name = str("name"), email = str("email"), key = str("idempotencyKey"), tz = str("timezone");
  const fields: Record<string, string> = {};
  if (name.length < 1 || name.length > 100) fields.name = "Enter your name (up to 100 characters).";
  if (!EMAIL.test(email) || email.length > 254) fields.email = "Enter a valid email address.";
  if (key.length < 8 || key.length > 100) fields.idempotencyKey = "Missing request key.";
  if (Object.keys(fields).length) throw new CohortInputError(fields);
  const timezone = isZone(tz) ? tz : found.host.timezone;

  const { pool, auth, orders } = deps;
  const price = found.cohort.priceMinor;
  if (price > 0 && (!auth || !orders)) throw new EnrolmentStartError("payments_unavailable", false);
  const row = await inTx(pool, async (client) => {
    const { rows: [c] } = await client.query("select seat_limit from cohorts where id = $1 for update", [found.cohort.id]);
    const { rows: [repeat] } = await client.query(
      "select id, token, status, price_minor, provider_order_id from cohort_enrolments where cohort_id = $1 and idempotency_key = $2", [found.cohort.id, key]);
    if (repeat) return repeat;
    const { rows: [{ taken }] } = await client.query(
      `select count(*)::int as taken from cohort_enrolments where cohort_id = $1
        and (status = 'paid' or (status = 'pending' and created_at > $2::timestamptz - ${HOLD_MINUTES} * interval '1 minute'))`, [found.cohort.id, now]);
    if (!c || taken >= c.seat_limit) throw new CohortFullError();
    const { rows: [created] } = await client.query(
      `insert into cohort_enrolments (cohort_id, host_id, idempotency_key, guest_name, guest_email, guest_timezone, price_minor, currency, status, provider, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9, $10, $10) returning id, token, status, price_minor, provider_order_id`,
      [found.cohort.id, found.host.id, key, name, email, timezone, price, CURRENCY, price > 0 ? "razorpay" : null, now]);
    if (price === 0 && (await markPaid(client, created.id, now, null)) === "paid") return { ...created, status: "paid" };
    return created;
  });
  if (row.price_minor === 0) {
    if (row.status === "paid") kickJobs();
    return { token: row.token, status: row.status, payment: null };
  }
  if (row.status !== "pending") return { token: row.token, status: row.status, payment: null };
  const checkout = (orderId: string): EnrolmentCheckout => ({ orderId, keyId: auth!.keyId, amount: row.price_minor, currency: CURRENCY });
  if (row.provider_order_id) return { token: row.token, status: "pending", payment: checkout(row.provider_order_id) };

  const orderId = await inTx(pool, async (client) => {
    const { rows: [locked] } = await client.query("select provider_order_id from cohort_enrolments where id = $1 for update", [row.id]);
    if (locked.provider_order_id) return locked.provider_order_id as string;
    const terms = collectionTerms(auth!, row.price_minor, CURRENCY);
    let order;
    try {
      order = await orders!.createOrder({ amount: row.price_minor, currency: CURRENCY, receipt: `c-${row.id}`, notes: { cohort_enrolment_id: row.id }, transfers: terms.transfers });
    } catch (error) {
      throw new EnrolmentStartError(`Payment could not start: ${(error as Error).message}`, error instanceof BillingApiError && error.retryable);
    }
    await client.query(
      "update cohort_enrolments set provider_order_id = $2, collected_via = $3, commission_minor = $4, transfer_account = $5, commission_gst_minor = $6, updated_at = now() where id = $1",
      [row.id, order.id, terms.collectedVia, terms.commissionMinor, terms.transferAccount, terms.commissionGstMinor ?? 0]);
    return order.id;
  });
  return { token: row.token, status: "pending", payment: checkout(orderId) };
}

export async function applyEnrolmentPayment(pool: pg.Pool, id: string, paymentId: string, now: Date): Promise<"paid" | "full" | "already"> {
  const result = await inTx(pool, (client) => markPaid(client, id, now, { paymentId }));
  if (result) kickJobs();
  return result ?? "already";
}

export type EnrolmentVerifyReason = "no_payment" | "bad_signature" | "mismatch" | "not_paid";
export class EnrolmentVerifyError extends Error {
  constructor(readonly reason: EnrolmentVerifyReason) {
    super(`Enrolment payment could not be verified: ${reason}`);
    this.name = "EnrolmentVerifyError";
  }
}

async function captureOnce(orders: RazorpayOrders, paymentId: string, amount: number, currency: string): Promise<RazorpayPayment> {
  try {
    return await orders.capture(paymentId, amount, currency);
  } catch (error) {
    const again = await orders.getPayment(paymentId);
    if (again.status === "captured") return again;
    throw error;
  }
}

/** The account that took (or will take) an enrolment's payment, from its own row. */
export async function enrolmentPaymentRow(db: Db, token: string): Promise<{ id: string; host_id: string; collected_via: string; provider_order_id: string | null; price_minor: number; currency: string } | null> {
  if (!TOKEN.test(token)) return null;
  const { rows: [r] } = await db.query("select id, host_id, collected_via, provider_order_id, price_minor, currency from cohort_enrolments where token = $1", [token]);
  return r ?? null;
}

/** Confirms an enrolment from what Razorpay Checkout handed the browser; amounts come from our row, never the client. */
export async function confirmEnrolment(
  deps: { pool: pg.Pool; auth: HostRazorpayAuth; orders: RazorpayOrders }, input: { token: string; paymentId: string; signature: string }, now: Date,
): Promise<"paid" | "full" | "already"> {
  const row = await enrolmentPaymentRow(deps.pool, input.token);
  if (!row?.provider_order_id) throw new EnrolmentVerifyError("no_payment");
  if (!deps.auth.verifyPaymentSignature(row.provider_order_id, input.paymentId, input.signature)) throw new EnrolmentVerifyError("bad_signature");
  let p = await deps.orders.getPayment(input.paymentId);
  if (p.orderId !== row.provider_order_id || p.amount !== row.price_minor || p.currency !== row.currency) throw new EnrolmentVerifyError("mismatch");
  if (p.status === "authorized") p = await captureOnce(deps.orders, p.id, row.price_minor, row.currency);
  if (p.status !== "captured") throw new EnrolmentVerifyError("not_paid");
  return applyEnrolmentPayment(deps.pool, row.id, p.id, now);
}

const RECHECK_MS = 60_000;
export interface CohortJobResult { checked: number; paid: number; full: number; failed: number; refunded: number; errors: number }

/** The job runner's pass over enrolments: settles pending payments with Razorpay (failing after a day) and makes refunds. */
export async function runCohortJobs(deps: PaymentCheckDeps & { pool: pg.Pool }, now: Date, limit = 20): Promise<CohortJobResult> {
  const { pool } = deps;
  const { rows } = await pool.query(
    `with due as (
       select id from cohort_enrolments
       where provider = 'razorpay' and status in ('pending', 'refund_pending') and provider_order_id is not null
         and created_at < $1::timestamptz - $3 * interval '1 millisecond'
         and (checked_at is null or checked_at < $1::timestamptz - $3 * interval '1 millisecond')
       order by checked_at nulls first, created_at limit $2 for update skip locked)
     update cohort_enrolments e set checked_at = $1 from due where e.id = due.id
     returning e.id, e.host_id, e.status, e.collected_via, e.transfer_account, e.provider_order_id, e.provider_payment_id, e.price_minor, e.currency, e.created_at`,
    [now, limit, RECHECK_MS]);
  const result: CohortJobResult = { checked: rows.length, paid: 0, full: 0, failed: 0, refunded: 0, errors: 0 };
  for (const r of rows) {
    try {
      const auth = await authForPayment(deps, r);
      if (!auth) {
        await pool.query("update cohort_enrolments set last_error = 'Razorpay disconnected', updated_at = $2 where id = $1", [r.id, now]);
        continue;
      }
      const orders = deps.ordersFor(auth);
      if (r.status === "refund_pending") {
        // Never refund twice: a refund that went through before we could record it is found and recorded.
        const earlier = (await orders.listRefunds(r.provider_payment_id)).filter((x) => x.status !== "failed");
        const refund = earlier[0] ?? await orders.refund(r.provider_payment_id, { receipt: `c-${r.id}`, notes: { cohort_enrolment_id: r.id }, ...(r.transfer_account ? { reverseAll: true } : {}) });
        await inTx(pool, async (client) => {
          const { rowCount } = await client.query("update cohort_enrolments set status = 'refunded', refund_id = $2, last_error = null, updated_at = $3 where id = $1 and status = 'refund_pending'", [r.id, refund.id, now]);
          // The money is back with the guest: their invoice or receipt is reversed (a place never given has none).
          if (rowCount) await creditNoteForCohortEnrolment(client, r.id, now);
        });
        result.refunded += 1;
        continue;
      }
      const items = await orders.orderPayments(r.provider_order_id);
      const ours = (p: RazorpayPayment) => p.amount === r.price_minor && p.currency === r.currency;
      const captured = items.find((p) => p.status === "captured" && ours(p));
      const authorized = items.find((p) => p.status === "authorized" && ours(p));
      const paid = captured ?? (authorized ? await captureOnce(orders, authorized.id, r.price_minor, r.currency) : null);
      if (paid?.status === "captured") {
        const applied = await applyEnrolmentPayment(pool, r.id, paid.id, now);
        if (applied === "paid") result.paid += 1;
        if (applied === "full") result.full += 1;
      } else if (now.getTime() - new Date(r.created_at).getTime() > DAY) {
        await pool.query("update cohort_enrolments set status = 'failed', updated_at = $2 where id = $1 and status = 'pending'", [r.id, now]);
        result.failed += 1;
      }
    } catch (error) {
      result.errors += 1;
      await pool.query("update cohort_enrolments set last_error = $2, updated_at = $3 where id = $1", [r.id, ((error as Error).message ?? String(error)).slice(0, 500), now]).catch(() => undefined);
    }
  }
  return result;
}

const toEnrolment = (r: Record<string, unknown>): Enrolment => ({
  id: r.id as string, cohortId: r.cohort_id as string, cohortTitle: r.cohort_title as string, guestName: r.guest_name as string,
  guestEmail: r.guest_email as string, priceMinor: r.price_minor as number, currency: "INR", status: r.status as EnrolmentStatus,
  refundReason: (r.refund_reason as "host" | "full" | null) ?? null, paidAt: (r.paid_at as Date | null) ?? null, createdAt: r.created_at as Date,
});

/** A host's enrolments, newest first: places that were given (not abandoned checkouts, nor late payments refunded at once). */
export async function listEnrolments(db: Db, hostId: string, limit = 500): Promise<Enrolment[]> {
  if (!UUID.test(hostId)) return [];
  const { rows } = await db.query(
    `select e.id, e.cohort_id, c.title as cohort_title, e.guest_name, e.guest_email::text as guest_email, e.price_minor, e.status, e.refund_reason, e.paid_at, e.created_at
       from cohort_enrolments e join cohorts c on c.id = e.cohort_id
      where e.host_id = $1 and e.paid_at is not null order by e.created_at desc limit $2`, [hostId, limit]);
  return rows.map(toEnrolment);
}

export interface GuestView {
  status: EnrolmentStatus; refundReason: "host" | "full" | null; cohortTitle: string; guestName: string; timezone: string;
  sessions: Date[]; durationMinutes: number; hostName: string; hostSlug: string;
  /** Shown only while the place is paid. */
  joinUrl: string | null; communityUrl: string | null;
}

/** The guest's own view of their enrolment, by its private token. The links are only shown while the place is paid. */
export async function enrolmentByToken(db: Db, token: string): Promise<GuestView | null> {
  if (!TOKEN.test(token)) return null;
  const { rows: [r] } = await db.query(
    `select e.status, e.refund_reason, e.guest_name, e.guest_timezone, c.title, c.duration_minutes, c.join_url, c.community_url,
       array(select s.starts_at from cohort_sessions s where s.cohort_id = c.id order by s.starts_at) as sessions,
       u.name as host_name, u.email::text as host_email, u.slug::text as host_slug
     from cohort_enrolments e join cohorts c on c.id = e.cohort_id join users u on u.id = e.host_id where e.token = $1`, [token]);
  if (!r) return null;
  const paid = r.status === "paid";
  return {
    status: r.status, refundReason: r.refund_reason ?? null, cohortTitle: r.title, guestName: r.guest_name, timezone: r.guest_timezone,
    sessions: ((r.sessions as Date[] | null) ?? []).map((d) => new Date(d)), durationMinutes: r.duration_minutes,
    hostName: hostDisplayName(r.host_name, r.host_email), hostSlug: r.host_slug,
    joinUrl: paid ? r.join_url ?? null : null, communityUrl: paid ? r.community_url ?? null : null,
  };
}

export type RefundRefused = "not_found" | "not_refundable";

/** The host refunds a paid place in full: the guest loses the links at once, and the job runner returns the money. */
export async function refundEnrolment(pool: pg.Pool, hostId: string, id: string, now: Date): Promise<"refunding" | RefundRefused> {
  if (!UUID.test(id) || !UUID.test(hostId)) return "not_found";
  const result = await inTx(pool, async (client) => {
    const { rows: [e] } = await client.query(
      `update cohort_enrolments set status = 'refund_pending', refund_reason = 'host', refunded_at = $3, updated_at = $3
        where id = $1 and host_id = $2 and status = 'paid' and price_minor > 0 returning id, host_id, guest_email::text as guest_email`, [id, hostId, now]);
    if (!e) return (await client.query("select 1 from cohort_enrolments where id = $1 and host_id = $2", [id, hostId])).rows.length ? "not_refundable" as const : "not_found" as const;
    await notify(client, e, "cohort_refund_guest", e.guest_email, now);
    return "refunding" as const;
  });
  if (result === "refunding") kickJobs();
  return result;
}
