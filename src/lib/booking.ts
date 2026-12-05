import type pg from "pg";
import type { PackageUnavailableError } from "./packages/packages";
import { bookedMinutes, hasDurationChoice, priceFor, resolveDuration, withDuration } from "./durations";
import { computeOneOffSlots, computeSlotSeats, explainDay, isSyncStale, type DayCheck } from "./slots";
import { isNamedError, type Booking, type DataStore, type EventType, type LinkUnavailableError, type User } from "./data/types";
import { isLocale, t } from "./i18n/guest";
import { consentFor } from "./privacy/consent";
import { waNumber } from "./whatsapp";
import { ANSWER_MAX, isFirstBooking, resolveAnswers } from "./intake/answers";
import { askedQuestionIds, toIntakeQuestion } from "./intake/conditions";
import { smsNumber } from "./sms/config";
import { BOOKING_LIMITS, type createRateLimiter } from "./rate-limit";
import type { Plan } from "./billing/plans";
import { startPaidBooking } from "./payments/booking-payments";
import { seriesCharge } from "./payments/series";
import { parseOfferInput, resolvePrice } from "./offers/offers";
import { chargeableCurrency, startStripeBooking, type StripeDeps } from "./payments/stripe-checkout";
import { stripeReady } from "./payments/stripe-connect";
import type { HostRazorpayAuth } from "./payments/host-razorpay";
import type { RazorpayOrders } from "./payments/razorpay-orders";
import { approvalHoldUntil } from "./approval";
import { hashGuestEmailCode, newGuestEmailCode } from "./guest-email-code";
import { renderGuestEmailCode } from "./mail/templates";
import { randomUUID } from "node:crypto";
import { guardDeposit, noShowGuardFor } from "./no-show-guard";
import { formatAmount } from "./money";

const MIN = 60_000;
const DAY = 86_400_000;
const MAX_RANGE_DAYS = 62;

export type HandlerResult = { status: number; body: unknown };

export function isIanaTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function parseInstant(value: unknown): Date | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Free slot starts for one public event type, using everything the engine needs from the store.
 * `movingId` is a booking being rescheduled: its own time doesn't block the slots it could move to.
 */
export async function freeSlots(store: DataStore, host: User, eventType: EventType, from: Date, to: Date, now: Date, movingId: string | null = null): Promise<Date[]> {
  return (await freeSlotSeats(store, host, eventType, from, to, now, movingId)).map((s) => s.start);
}

/** freeSlots with each start's seats left (null unless it is a group class). */
export async function freeSlotSeats(store: DataStore, host: User, eventType: EventType, from: Date, to: Date, now: Date, movingId: string | null = null): Promise<{ start: Date; seatsLeft: number | null }[]> {
  if (eventType.kind === "one_off") {
    const [times, connections, busyBlocks, bookings] = await Promise.all([
      store.listOneOffTimes(eventType.id),
      store.listCalendarConnections(host.id),
      busyWithPollHolds(store, host.id, from, to, now),
      store.listBookings(host.id),
    ]);
    return computeOneOffSlots({
      times, durationMinutes: eventType.durationMinutes, busyBlocks, bookings: bookings.filter((b) => b.id !== movingId),
      now, rangeStart: from, rangeEnd: to, syncStale: isSyncStale(connections, now),
    }).map((start) => ({ start, seatsLeft: null }));
  }
  const [{ schedule, rules }, connections, busyBlocks, bookings] = await Promise.all([
    store.getSchedule(host.id, eventType.scheduleId), // its own schedule, or the host's default
    store.listCalendarConnections(host.id),
    busyWithPollHolds(store, host.id, from, to, now),
    store.listBookings(host.id),
  ]);
  return computeSlotSeats({
    eventType, schedule, rules, busyBlocks, bookings: bookings.filter((b) => b.id !== movingId), now, rangeStart: from, rangeEnd: to,
    syncStale: isSyncStale(connections, now),
  });
}

/**
 * B16: the first open time at or after `after`, within the booking window (a one-off meeting: up to its last time),
 * or null when none is left. Looks ahead a slice at a time and stops at the first slice with a time, so a host whose
 * next opening is next week costs one slice, not the whole window.
 */
export async function nextOpenTime(store: DataStore, host: User, eventType: EventType, after: Date, now: Date, movingId: string | null = null): Promise<Date | null> {
  // An out-of-date calendar hides every time until it syncs, so looking further ahead finds nothing.
  if (isSyncStale(await store.listCalendarConnections(host.id), now)) return null;
  const end = eventType.kind === "one_off"
    ? new Date(Math.max(0, ...(await store.listOneOffTimes(eventType.id)).map((t) => t.getTime())) + 1)
    : new Date(now.getTime() + eventType.bookingWindowDays * DAY);
  for (let from = new Date(Math.max(after.getTime(), now.getTime())); from < end; from = new Date(from.getTime() + MAX_RANGE_DAYS * DAY)) {
    const to = new Date(Math.min(from.getTime() + MAX_RANGE_DAYS * DAY, end.getTime()));
    const [first] = await freeSlotSeats(store, host, eventType, from, to, now, movingId);
    if (first) return first.start;
  }
  return null;
}

/**
 * B15: one day of an event type's hours for its host, each start with why guests can or can't book it. `date` is
 * "YYYY-MM-DD" in the event type's schedule zone. One-off meetings have no hours, so they have nothing to check.
 */
export async function checkDay(store: DataStore, host: User, eventType: EventType, date: string, now: Date): Promise<DayCheck & { timezone: string; scheduleId: string; scheduleName: string }> {
  const { schedule, rules } = await store.getSchedule(host.id, eventType.scheduleId);
  const day = Date.parse(`${date}T00:00:00Z`);
  // A day is at most 26 hours long in any zone; the busy times and holds around it are enough.
  const from = new Date(day - 2 * DAY), to = new Date(day + 3 * DAY);
  const [connections, busy, holds, cohorts, bookings] = await Promise.all([
    store.listCalendarConnections(host.id),
    store.listBusyBlocks(host.id, from, to),
    store.listPollHolds(host.id, from, to, now),
    store.listCohortHolds(host.id, from, to),
    store.listBookings(host.id),
  ]);
  const check = explainDay({
    eventType, schedule, rules, now, syncStale: isSyncStale(connections, now), bookings,
    busyBlocks: [...busy, ...holds.map((h) => ({ ...h, kind: "poll" as const })), ...cohorts.map((h) => ({ ...h, kind: "cohort" as const }))],
  }, date);
  return { ...check, timezone: schedule.timezone, scheduleId: schedule.id, scheduleName: schedule.name };
}

/** The host's busy calendar time around [from, to), plus the times their open meeting polls hold and their cohort sessions (B31), which block slots the same way. */
async function busyWithPollHolds(store: DataStore, hostId: string, from: Date, to: Date, now: Date): Promise<{ start: Date; end: Date }[]> {
  const [busy, holds, cohorts] = await Promise.all([
    store.listBusyBlocks(hostId, new Date(from.getTime() - DAY), new Date(to.getTime() + DAY)),
    store.listPollHolds(hostId, new Date(from.getTime() - DAY), new Date(to.getTime() + DAY), now),
    store.listCohortHolds(hostId, new Date(from.getTime() - DAY), new Date(to.getTime() + DAY)),
  ]);
  return [...busy, ...holds, ...cohorts];
}

type Target = { host: User; eventType: EventType; linkToken: string | null };

/**
 * The host and event type a public request is for: a single-use link (`linkToken`), or the public slug pair. A one-off
 * meeting has no public slug pair (getPublicEventType leaves it out), so it is reachable only by its link. A link that
 * isn't open answers with its state and nothing about the host.
 */
async function resolveTarget(store: DataStore, slug: string, event: string, linkToken: string | null, now: Date, idempotencyKey?: string): Promise<Target | HandlerResult> {
  if (linkToken) {
    const r = await store.resolveBookingLink(linkToken, now, { idempotencyKey });
    if (r.status !== "open") return linkRefusal(r.status);
    return { host: r.host, eventType: r.eventType, linkToken };
  }
  const found = await store.getPublicEventType(slug, event);
  return found ? { ...found, linkToken: null } : { status: 404, body: { error: "not_found" } };
}

const isResult = (t: Target | HandlerResult): t is HandlerResult => "status" in t;

/** A booking's own host and event type, when they match the slug pair asked for. */
async function bookingTarget(store: DataStore, booking: Booking, slug: string, event: string): Promise<Target | null> {
  const [host, eventType] = await Promise.all([store.getUser(booking.hostId), store.getEventType(booking.hostId, booking.eventTypeId)]);
  return host && eventType && host.slug === slug && eventType.slug === event ? { host, eventType, linkToken: null } : null;
}

/** used → 409 (someone booked it), unknown → 404, expired or revoked → 410 (it existed and is gone). */
function linkRefusal(status: "used" | "expired" | "revoked" | "not_found"): HandlerResult {
  return { status: status === "used" ? 409 : status === "not_found" ? 404 : 410, body: { error: `link_${status}` } };
}

/**
 * GET /api/slots?slug=&event=&from=&to=&tz=&token=   (or ?link=<single-use link token> instead of slug and event)
 * `token` is an optional manage token: when it names a confirmed booking for this host and event,
 * that booking's own time doesn't hide slots. Any other token is ignored.
 */
export async function handleGetSlots(store: DataStore, params: URLSearchParams, now: Date): Promise<HandlerResult> {
  const errors: Record<string, string> = {};
  const slug = params.get("slug") ?? "";
  const event = params.get("event") ?? "";
  const link = params.get("link") || null;
  const from = parseInstant(params.get("from"));
  const to = parseInstant(params.get("to"));
  const tz = params.get("tz");
  if (!link && !slug) errors.slug = "Required.";
  if (!link && !event) errors.event = "Required.";
  if (!from) errors.from = "Must be an ISO date-time.";
  if (!to) errors.to = "Must be an ISO date-time.";
  if (from && to && (to <= from || to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY)) {
    errors.to = `Must be after from, at most ${MAX_RANGE_DAYS} days later.`;
  }
  if (tz !== null && !isIanaTimeZone(tz)) errors.tz = "Must be an IANA time zone.";
  const durationParam = params.get("duration");
  const duration = durationParam ? (/^\d{1,3}$/.test(durationParam) ? Number(durationParam) : NaN) : null;
  if (Number.isNaN(duration)) errors.duration = "Must be a length in minutes.";
  if (Object.keys(errors).length > 0 || !from || !to) return { status: 400, body: { error: "invalid_request", fields: errors } };

  const token = params.get("token");
  const moving = token ? await store.getBookingByManageToken(token) : null;
  // Rescheduling from the manage link: the booking's own event type, so a one-off meeting (no public slug pair) still
  // lists its remaining times. Only when the request names that same host and event, as the manage page does.
  const own = !link && moving && moving.status === "confirmed" ? await bookingTarget(store, moving, slug, event) : null;
  const found = own ?? await resolveTarget(store, slug, event, link, now);
  if (isResult(found)) return found;
  const movingId = moving && moving.status === "confirmed" && moving.hostId === found.host.id && moving.eventTypeId === found.eventType.id ? moving.id : null;
  // Times for the length asked for: a booking being moved keeps its own, otherwise the guest's pick (or the default).
  const minutes = movingId && moving ? bookedMinutes(moving) : resolveDuration(found.eventType, duration);
  if (minutes === null) return { status: 400, body: { error: "invalid_request", fields: { duration: "Pick one of the offered lengths." } } };
  const slots = await freeSlotSeats(store, found.host, withDuration(found.eventType, minutes), from, to, now, movingId);
  // A group class also says how many seats each time has left.
  const seatsLeft = found.eventType.kind === "group" ? Object.fromEntries(slots.map((s) => [s.start.toISOString(), s.seatsLeft])) : undefined;
  // B16: asked with next=1, a range with no times also says the first open time after it (null: none left), so the
  // booking page can jump there instead of making the guest page through empty months.
  const next = params.get("next") === "1" && slots.length === 0
    ? { next: (await nextOpenTime(store, found.host, withDuration(found.eventType, minutes), to, now, movingId))?.toISOString() ?? null }
    : {};
  return { status: 200, body: { timezone: tz ?? found.host.timezone, slots: slots.map((s) => s.start.toISOString()), ...(seatsLeft ? { seatsLeft } : {}), ...next } };
}

/** Extra guests a booker can add (invitees.guests holds at most this many). */
export const MAX_GUESTS = 5;

export interface BookingRequest {
  slug: string;
  event: string;
  /** A single-use link's token; when set, slug and event aren't needed. */
  linkToken: string | null;
  start: Date;
  name: string;
  email: string;
  timezone: string;
  phone: string | null;
  /** Question id to answer: text, or the ticked choices of a multi-select. Checked against the questions in handleCreateBooking. */
  answers: Record<string, string | string[]>;
  idempotencyKey: string;
  /** The same time this many weeks running; 1 = just this once. */
  weeks: number;
  /** Paid for with a session package: its buyer's token. */
  packageToken: string | null;
  /** The length the guest picked, in minutes; null = the event type's own. */
  durationMinutes: number | null;
  /** Extra guests' emails, deduplicated, without the booker's own. */
  guests: string[];
  /** The language of the page they booked on; anything unknown is English. */
  locale: string;
  /** Updates on WhatsApp to `phone`: only with the guest's own tick, and only for a number WhatsApp can be sent to. */
  whatsappOptIn: boolean;
  /** Texts (SMS) to `phone`: only with the guest's own tick, and only for an Indian mobile. */
  smsOptIn: boolean;
  /** Asked for by the host's "book for them": honoured only for a signed-in actor on this host's account. */
  onBehalf: boolean;
  /** B11: the 6-digit code emailed to the guest, on an event type that checks the guest's email; null = none sent yet. */
  emailCode: string | null;
  /** B28: the guest saw that this host asks them for a refundable deposit, and goes ahead. */
  depositAccepted: boolean;
}

/** B11: what sends and checks guest email codes. The route passes the real mailer and server key. */
export interface EmailCodeDeps {
  secret: string;
  send(mail: { to: string; subject: string; html: string; text: string; idempotencyKey: string }): Promise<unknown>;
}

export type Validation = { ok: true; value: BookingRequest } | { ok: false; fields: Record<string, string> };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Shape checks only. Whether `start` is still offered is checked against the engine in handleCreateBooking. */
export function validateBookingRequest(input: unknown): Validation {
  const body = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : "");

  const name = str("name");
  const email = str("email");
  const phone = str("phone");
  const start = parseInstant(body.start);
  const idempotencyKey = str("idempotencyKey");
  const linkToken = str("linkToken");
  const packageToken = str("packageToken");
  if (packageToken.length > 100) fields.packageToken = "That package link isn't valid.";
  if (linkToken.length > 100) fields.linkToken = "That link isn't valid.";
  if (!linkToken && !str("slug")) fields.slug = "Required.";
  if (!linkToken && !str("event")) fields.event = "Required.";
  if (!start) fields.start = "Pick a time.";
  if (name.length < 1 || name.length > 100) fields.name = "Enter your name (up to 100 characters).";
  if (!EMAIL.test(email) || email.length > 254) fields.email = "Enter a valid email address.";
  if (!isIanaTimeZone(body.timezone)) fields.timezone = "Pick a valid time zone.";
  if (phone && !/^\+?[0-9 ()-]{7,20}$/.test(phone)) fields.phone = "Enter a phone number with country code, like +91 98765 43210.";
  const whatsappOptIn = body.whatsappOptIn === true;
  if (whatsappOptIn && !fields.phone && !waNumber(phone)) fields.phone = "For WhatsApp updates, enter your number with country code, like +91 98765 43210.";
  const smsOptIn = body.smsOptIn === true;
  const emailCode = str("emailCode");
  if (emailCode && !/^\d{6}$/.test(emailCode)) fields.emailCode = "Enter the 6-digit code from the email.";
  // The host booking for a client from their dashboard. Only a request; the route checks who is signed in.
  const onBehalf = body.onBehalf === true;
  if (smsOptIn && !fields.phone && !smsNumber(phone)) fields.smsOptIn = "Text updates go to Indian mobile numbers only, like +91 98765 43210.";
  const weeks = body.weeks === undefined ? 1 : body.weeks;
  if (!Number.isInteger(weeks) || (weeks as number) < 1 || (weeks as number) > 12) fields.weeks = "Pick 1 to 12 weeks.";
  const duration = body.duration === undefined || body.duration === null ? null : body.duration;
  if (duration !== null && (!Number.isInteger(duration) || (duration as number) < 5 || (duration as number) > 720)) fields.duration = "Pick one of the offered lengths.";
  if (!idempotencyKey) fields.idempotencyKey = "Missing request key.";
  else if (idempotencyKey.length < 8 || idempotencyKey.length > 100) fields.idempotencyKey = "Request key must be 8–100 characters.";

  // Extra guests: up to 5 distinct addresses, each one checked; the booker's own address is simply dropped.
  const guests: string[] = [];
  if (body.guests !== undefined) {
    const list = Array.isArray(body.guests) ? body.guests : null;
    if (!list || list.some((g) => typeof g !== "string")) fields.guests = "List each guest's email address.";
    else {
      for (const g of (list as string[]).map((x) => x.trim()).filter(Boolean)) {
        if (!EMAIL.test(g) || g.length > 254) { fields.guests = `${g.slice(0, 60)} isn't a valid email address.`; break; }
        if (g.toLowerCase() !== email.toLowerCase() && !guests.some((x) => x.toLowerCase() === g.toLowerCase())) guests.push(g);
        if (guests.length > MAX_GUESTS) break;
      }
      if (!fields.guests && guests.length > MAX_GUESTS) fields.guests = `Add up to ${MAX_GUESTS} guests.`;
    }
  }

  const answers: Record<string, string | string[]> = {};
  if (body.answers !== undefined) {
    if (typeof body.answers !== "object" || body.answers === null || Array.isArray(body.answers)) {
      fields.answers = "Answers must be an object.";
    } else {
      for (const [k, v] of Object.entries(body.answers)) {
        // A multi-select's ticked choices come as a list of short strings.
        if (Array.isArray(v) && v.length <= 50 && v.every((x) => typeof x === "string" && x.length <= 300)) answers[k] = v.map((x: string) => x.trim());
        else if (typeof v !== "string" || v.length > ANSWER_MAX) fields[`answers.${k}`] = "Keep answers under 2000 characters.";
        else answers[k] = v.trim();
      }
    }
  }

  if (Object.keys(fields).length > 0 || !start) return { ok: false, fields };
  return {
    ok: true,
    value: { slug: str("slug"), event: str("event"), linkToken: linkToken || null, start, name, email, timezone: body.timezone as string, phone: phone || null, answers, idempotencyKey, weeks: weeks as number, packageToken: packageToken || null, durationMinutes: duration as number | null, guests, locale: isLocale(body.locale) ? body.locale : "en", whatsappOptIn, smsOptIn, onBehalf, emailCode: emailCode || null, depositAccepted: body.depositAccepted === true },
  };
}

/** The later weeks of a series (the 2nd onward) whose time isn't offered, e.g. a day off, a clash, or past the booking window. */
export async function unavailableWeeks(store: DataStore, host: User, eventType: EventType, start: Date, weeks: number, now: Date): Promise<Date[]> {
  const later = Array.from({ length: weeks - 1 }, (_, i) => new Date(start.getTime() + (i + 1) * 7 * DAY));
  const offered = await freeSlots(store, host, eventType, later[0], new Date(later[later.length - 1].getTime() + MIN), now);
  const open = new Set(offered.map((s) => s.getTime()));
  return later.filter((d) => !open.has(d.getTime()));
}

/** The 409 a guest sees when their time is gone, with the next three open times after it. */
export async function slotTaken(store: DataStore, host: User, eventType: EventType, after: Date, now: Date, movingId: string | null = null): Promise<HandlerResult> {
  const windowEnd = new Date(now.getTime() + eventType.bookingWindowDays * DAY);
  const slots = await freeSlots(store, host, eventType, now, windowEnd, now, movingId);
  const later = slots.filter((s) => s >= after);
  const nextSlots = (later.length > 0 ? later : slots).slice(0, 3).map((s) => s.toISOString());
  return { status: 409, body: { error: "slot_taken", nextSlots } };
}

type Limiter = Pick<ReturnType<typeof createRateLimiter>, "take">;

/** How a priced booking reaches its host's Razorpay and plan. Injected so tests can use fakes; null where payments aren't set up. */
export interface PaymentDeps {
  pool: pg.Pool;
  authFor(hostId: string): Promise<HostRazorpayAuth | null>;
  ordersFor(auth: HostRazorpayAuth): RazorpayOrders;
  planFor(hostId: string): Promise<Plan>;
  /** The account that takes a host's new payments, which may be Hourhand's (B18). Falls back to authFor. */
  collectFor?(hostId: string): Promise<HostRazorpayAuth | null>;
  /** Product and course sales (5 Dec 2026): Hourhand's Razorpay with a Route split to the host, or null when not set up. */
  saleCollectFor?(hostId: string): Promise<HostRazorpayAuth | null>;
  /** Hourhand's own Razorpay, for confirming a payment it collected for a host (B18). */
  platformAuth?(): Promise<HostRazorpayAuth | null>;
  /** Hosts on Stripe Connect, and this site's public address for Checkout's return URLs. Absent where Stripe isn't set up. */
  stripe?: { deps: StripeDeps; baseUrl: string } | null;
}

/** A step of the booking funnel, reported to analytics. The reporter must not throw; handleCreateBooking guards it anyway. */
export type FunnelStep = { kind: "booking_started" | "booking_created"; hostId: string; eventTypeId: string; bookingId?: string };
export type FunnelReporter = (step: FunnelStep) => void;

/** Analytics never gets in a booking's way: a reporter that throws is logged and ignored. */
function report(reporter: FunnelReporter | undefined, step: FunnelStep): void {
  if (!reporter) return;
  try {
    reporter(step);
  } catch (error) {
    console.error("[analytics] funnel step not reported", error);
  }
}

/**
 * POST /api/bookings. With `limit`, new bookings are rate limited per client address (see clientIp) and per guest
 * email; the route always passes it, unit tests of the booking rules leave it out. A priced event also needs `payments`:
 * its booking is held as pending_payment and the response carries what Razorpay Checkout needs.
 *
 * `actor` is the account the signed-in person works on (their own, or the owner's for a Duo second person), checked by
 * the route from the session. A request marked onBehalf is refused unless that account is this booking's host.
 */
export async function handleCreateBooking(
  store: DataStore, input: unknown, now: Date, limit?: { clientKey: string; limiter: Limiter }, payments?: PaymentDeps | null, funnel?: FunnelReporter,
  actor?: { hostId: string } | null, codes?: EmailCodeDeps | null,
): Promise<HandlerResult> {
  const v = validateBookingRequest(input);
  if (!v.ok) return { status: 400, body: { error: "invalid_request", fields: v.fields } };
  const parsed = v.value;
  // Booked by the host for the client: the client ticked nothing, so no WhatsApp or SMS opt-in can be set for them.
  const req = parsed.onBehalf ? { ...parsed, whatsappOptIn: false, smsOptIn: false } : parsed;

  const found = await resolveTarget(store, req.slug, req.event, req.linkToken, now, req.idempotencyKey);
  if (isResult(found)) return found;
  const { host } = found;
  // The length the guest picked: the slot checks, buffers, limits and price below all use it.
  const minutes = resolveDuration(found.eventType, req.durationMinutes);
  if (minutes === null) return { status: 400, body: { error: "invalid_request", fields: { duration: "Pick one of the offered lengths." } } };
  const eventType = withDuration(found.eventType, minutes);
  if (req.onBehalf) {
    if (!actor || actor.hostId !== host.id) return { status: 403, body: { error: "not_your_booking_page" } };
    // The host would be the one paying at checkout. Paid sessions go to the client as a link instead.
    if (!req.packageToken && (eventType.priceMinor !== null || eventType.depositMinor !== null)) return { status: 409, body: { error: "on_behalf_paid" } };
    if (found.linkToken) return { status: 400, body: { error: "invalid_request", fields: { linkToken: "Book for a client from your own booking page, not a single-use link." } } };
  }
  if (req.packageToken && found.linkToken) return { status: 400, body: { error: "invalid_request", fields: { packageToken: "Use your package link or the single-use link, not both." } } };
  // A package buyer may book their sessions weekly (up to what's left, checked in the write); otherwise the host's setting
  // rules. A priced series is paid in one go for every week; a deposit holds one booking at a time.
  const maxWeeks = req.packageToken ? 12 : eventType.maxRepeats;
  if (req.weeks > 1 && (req.weeks > maxWeeks || found.linkToken || (!req.packageToken && eventType.priceMinor === null && eventType.depositMinor))) {
    return { status: 400, body: { error: "invalid_request", fields: { weeks: maxWeeks > 1 ? `Book up to ${maxWeeks} weeks at a time.` : "This event can't be repeated." } } };
  }

  // A repeated submit returns the booking it already made, before the slot re-check (which it would now fail).
  const hostBookings = await store.listBookings(host.id);
  const existing = hostBookings.find((b) => b.idempotencyKey === req.idempotencyKey);
  // B28: a guest who has missed this host's sessions before pays a refundable deposit for a free time, when the host
  // asks for one and can take payments. Only on the public page: the host's own links and bookings are their choice.
  const guardMinor = payments && !req.packageToken && !req.onBehalf && !found.linkToken && eventType.priceMinor === null && eventType.depositMinor === null
    ? guardDeposit(await noShowGuardFor(payments.pool, host.id), hostBookings, req.email) : null;
  const guarded = guardMinor !== null && payments && (await payments.planFor(host.id)) !== "free" && await (payments.collectFor ?? payments.authFor)(host.id)
    ? guardMinor : null;
  if (guarded !== null && req.weeks > 1) return { status: 400, body: { error: "invalid_request", fields: { weeks: "Book one week at a time." } } };
  // What the guest pays now: the price after at most one offer (worked out and recorded by resolvePrice), or else a
  // refundable no-show deposit, which offers never touch. Paid for with a package: nothing at booking.
  const priced = !req.packageToken && eventType.priceMinor !== null && payments
    ? await resolvePrice(payments.pool, {
      hostId: host.id, plan: await payments.planFor(host.id), item: { kind: "event_type", id: eventType.id, listMinor: priceFor(found.eventType, minutes) ?? eventType.priceMinor, currency: eventType.currency ?? "INR" },
      email: req.email, ...parseOfferInput(input), idempotencyKey: req.idempotencyKey, now, limit, reserve: true, sessions: req.weeks,
    })
    : null;
  if (priced && !priced.ok) return { status: priced.status, body: priced.body };
  // A weekly series pays every week at that per-session price in one go.
  const unitMinor = priced?.chargeMinor ?? priceFor(found.eventType, minutes);
  const priceMinor = req.packageToken ? null : unitMinor !== null ? seriesCharge(unitMinor, req.weeks) : (eventType.depositMinor ?? guarded);
  const paymentKind = eventType.priceMinor === null ? "deposit" as const : "payment" as const;
  // A priced repeat goes through startPaidBooking below instead, so a still-held booking gets its payment details back.
  if (existing && !priceMinor) return { status: 200, body: { bookingId: existing.id, manageToken: existing.invitee.manageToken, ...pendingFlag(existing) } };
  // A priced repeat that is no longer waiting on payment: a confirmed one is simply returned (even if the host has since
  // downgraded or disconnected), and a released or failed attempt is over, so the guest's page starts a fresh one.
  if (existing && priceMinor && existing.status === "confirmed") return { status: 200, body: { bookingId: existing.id, manageToken: existing.invitee.manageToken } };
  if (existing && priceMinor && existing.status === "cancelled") return { status: 409, body: { error: "attempt_expired" } };

  // Intake answers, checked here whatever the form showed: hidden questions are dropped and never required. A question
  // asked only on a client's first booking is checked in two steps. Its answer's format is checked now; whether it was
  // left out is checked only after the slot re-check and the rate limiter, so this endpoint can't be used to learn
  // cheaply whether an email has booked with this host before.
  const questions = await store.listCustomQuestions(host.id, eventType.id);
  const firstBooking = isFirstBooking(hostBookings, req.email, req.idempotencyKey);
  // The host can't agree for the client: when booking for them, consent questions are neither required nor answered
  // (any answer sent for one is dropped), and they are logged as not given (consentFor, host_on_behalf).
  const consentIds = new Set(questions.filter((q) => q.kind === "consent").map((q) => q.id));
  const intakeQuestions = req.onBehalf ? questions.filter((q) => !consentIds.has(q.id)) : questions;
  const given = req.onBehalf ? Object.fromEntries(Object.entries(req.answers).filter(([id]) => !consentIds.has(id))) : req.answers;
  const precheck = resolveAnswers(intakeQuestions, given, { firstBooking: null });
  if (!precheck.ok) return { status: 400, body: { error: "invalid_request", fields: precheck.fields } };
  const intake = resolveAnswers(intakeQuestions, given, { firstBooking });
  const intakeRefusal: HandlerResult | null = intake.ok ? null : { status: 400, body: { error: "invalid_request", fields: intake.fields } };

  // Only checked answers to questions actually asked are stored and logged; a hidden tick box isn't logged as declined.
  const answers = intake.ok ? intake.answers : [];
  const asked = askedQuestionIds(questions.map(toIntakeQuestion), given, firstBooking);
  const askedQuestions = questions.filter((q) => asked.has(q.id));
  // An event type that asks for approval takes a request from its booking page (B9). The host's own choices are
  // confirmed at once: a booking they make for a client, one through their single-use link, or one paid by package.
  const asRequest = eventType.requiresApproval && !req.onBehalf && !found.linkToken && !req.packageToken && !priceMinor;
  // B11: a guest booking from the public page proves their email with a code first. The host chose the person for a
  // booking they make, a single-use link they sent and a package link, so those skip it.
  const verifying = eventType.verifyGuestEmail && !req.onBehalf && !found.linkToken && !req.packageToken;
  const bookingInput = {
    eventTypeId: eventType.id, startAt: req.start, idempotencyKey: req.idempotencyKey, ...(req.weeks > 1 ? { weeks: req.weeks } : {}),
    ...(asRequest ? { approvalUntil: approvalHoldUntil(now, req.start) } : {}),
    ...(hasDurationChoice(found.eventType) ? { durationMinutes: minutes } : {}),
    // Used up in the same write as the booking (or its payment hold), so two guests on one link can't both book.
    ...(found.linkToken ? { bookingLinkToken: found.linkToken, now } : {}),
    ...(req.packageToken ? { packageToken: req.packageToken } : {}),
    invitee: {
      name: req.name, email: req.email, timezone: req.timezone, phone: req.phone, guests: req.guests, locale: req.locale, whatsappOptIn: req.whatsappOptIn, smsOptIn: req.smsOptIn,
      answers,
      // What the guest agreed to, recorded with the booking (the consent log on the client's record).
      consent: consentFor({
        hostName: host.name, channel: req.onBehalf ? "host_on_behalf" : found.linkToken ? "single_use_link" : req.packageToken ? "package_link" : "booking_page",
        whatsappOptIn: req.whatsappOptIn && req.phone !== null, whatsappStatement: t(isLocale(req.locale) ? req.locale : "en", "whatsappOptIn"),
        smsOptIn: req.smsOptIn && req.phone !== null, smsStatement: t(isLocale(req.locale) ? req.locale : "en", "smsOptIn"), questions: askedQuestions, answers,
      }),
    },
  };

  // Paid bookings need a paid plan and the host's own Razorpay or Stripe account, taking the event's currency; checked
  // before the limiter so a refusal costs nothing.
  type Paid = { provider: "razorpay"; auth: HostRazorpayAuth; deps: PaymentDeps } | { provider: "stripe"; stripe: NonNullable<PaymentDeps["stripe"]>; host: NonNullable<Awaited<ReturnType<StripeDeps["accountFor"]>>> & { currency: string } };
  let paid: Paid | null = null;
  if (priceMinor) {
    if (!payments || (await payments.planFor(host.id)) === "free") return { status: 409, body: { error: "payments_unavailable" } };
    // Prices saved before the currency was recorded are rupees.
    const currency = eventType.currency ?? "INR";
    const auth = await (payments.collectFor ?? payments.authFor)(host.id);
    if (auth && currency === "INR") paid = { provider: "razorpay", auth, deps: payments };
    else if (!auth && payments.stripe) {
      const s = await payments.stripe.deps.accountFor(host.id);
      // A price in another currency than the account settles in (the host switched providers and hasn't re-priced) can't be charged.
      if (stripeReady(s) && chargeableCurrency(s.currency) && s.currency === currency) paid = { provider: "stripe", stripe: payments.stripe, host: s };
    }
    if (!paid) return { status: 409, body: { error: "payments_unavailable" } };
  }

  const offerBody = priced?.ok && priced.offer ? { offer: priced.offer } : {};
  const startPaid = async (p: Paid, priceMinor: number, status: number): Promise<HandlerResult> => {
    if (p.provider === "stripe") {
      const base = p.stripe.baseUrl.replace(/\/+$/, "");
      const lang = req.locale ? `&lang=${encodeURIComponent(req.locale)}` : "";
      const { booking, payment } = await startStripeBooking(
        { pool: p.stripe.deps.pool, store, api: p.stripe.deps.api, host: p.host },
        {
          ...bookingInput, priceMinor, kind: paymentKind,
          productName: paymentKind === "deposit" ? `Refundable deposit: ${eventType.name} with ${host.name}`
            : `${eventType.name} with ${host.name}${req.weeks > 1 ? `, ${req.weeks} weekly sessions` : ""}`,
          urls: (b) => {
            const page = `${base}/${host.slug}/${eventType.slug}/booked/${b.id}`;
            // Stripe fills in {CHECKOUT_SESSION_ID}; the booked page reads that session back from Stripe before confirming.
            return { successUrl: `${page}?session_id={CHECKOUT_SESSION_ID}${lang}`, cancelUrl: `${page}${lang ? `?${lang.slice(1)}` : ""}` };
          },
        }, now);
      return { status, body: { bookingId: booking.id, manageToken: booking.invitee.manageToken, payment: payment && { ...payment, holdExpiresAt: payment.holdExpiresAt.toISOString() }, ...offerBody } };
    }
    const { booking, payment } = await startPaidBooking(
      { pool: p.deps.pool, store, auth: p.auth, orders: p.deps.ordersFor(p.auth) }, { ...bookingInput, priceMinor, kind: paymentKind }, now);
    return { status, body: { bookingId: booking.id, manageToken: booking.invitee.manageToken, payment: payment && { ...payment, provider: "razorpay", holdExpiresAt: payment.holdExpiresAt.toISOString() }, ...offerBody } };
  };

  // A first attempt at this booking (not a repeat of one already made) that passed every shape check.
  if (!existing) report(funnel, { kind: "booking_started", hostId: host.id, eventTypeId: eventType.id });

  try {
    // The repeat skips the slot re-check and the limiter, as the free repeat above does.
    if (existing && paid && priceMinor) return intakeRefusal ?? await startPaid(paid, priceMinor, 200);

    // Server-side re-check: the start must be one the engine offers right now.
    const offered = await freeSlots(store, host, eventType, req.start, new Date(req.start.getTime() + MIN), now);
    if (!offered.some((s) => s.getTime() === req.start.getTime())) return slotTaken(store, host, eventType, req.start, now);
    // A weekly series books all its weeks or none: each later week must be offered too, and the guest is told which aren't.
    if (req.weeks > 1) {
      const unavailable = await unavailableWeeks(store, host, eventType, req.start, req.weeks, now);
      if (unavailable.length > 0) return { status: 409, body: { error: "weeks_unavailable", unavailable: unavailable.map((d) => d.toISOString()) } };
    }

    // Charged only once the request has passed every check, so a guest fixing a mistake or picking another slot isn't refused.
    // A submit carrying an email code isn't charged: the code's own limits (5 tries, 5 codes an hour) bound those.
    if (limit && !(verifying && req.emailCode) && (!limit.limiter.take(`booking-ip:${limit.clientKey}`, BOOKING_LIMITS.perIp) || !limit.limiter.take(`booking-email:${req.email.toLowerCase()}`, BOOKING_LIMITS.perEmail))) {
      return { status: 429, body: { error: "too_many_requests" } };
    }
    if (intakeRefusal) return intakeRefusal;
    if (verifying) {
      const refusal = await checkGuestEmail(store, codes, { eventType, host, req, now });
      if (refusal) return refusal;
    }

    // Asked only now, past the limiter, so the page can't be used to test cheaply which emails missed sessions.
    if (guarded !== null && !req.depositAccepted) {
      return { status: 409, body: { error: "deposit_required", amountMinor: guarded, currency: "INR", amount: formatAmount(guarded, "INR") } };
    }
    if (paid && priceMinor) {
      const started = await startPaid(paid, priceMinor, 201);
      // Razorpay or Stripe alike: analytics counts it as completed only once the booking is confirmed (paid).
      report(funnel, { kind: "booking_created", hostId: host.id, eventTypeId: eventType.id, bookingId: (started.body as { bookingId: string }).bookingId });
      return started;
    }
    const booking = await store.createBooking(bookingInput);
    report(funnel, { kind: "booking_created", hostId: host.id, eventTypeId: eventType.id, bookingId: booking.id });
    return { status: 201, body: { bookingId: booking.id, manageToken: booking.invitee.manageToken, ...pendingFlag(booking) } };
  } catch (err) {
    if (isNamedError(err, "SlotTakenError")) return slotTaken(store, host, eventType, req.start, now);
    if (isNamedError(err, "RequestKeyConflictError")) return { status: 409, body: { error: "key_conflict" } };
    if (isNamedError(err, "LinkUsedError")) return linkRefusal("used");
    if (isNamedError<LinkUnavailableError>(err, "LinkUnavailableError")) return linkRefusal(err.status);
    if (isNamedError(err, "PaymentStartError")) return { status: 502, body: { error: "payment_unavailable" } };
    if (isNamedError<PackageUnavailableError>(err, "PackageUnavailableError")) return { status: 409, body: { error: `package_${err.reason}` } };
    throw err;
  }
}

/**
 * B11: without a code, emails one and stops (202); with one, checks it. Returns null only when the code is right, so the
 * booking goes ahead; the code is used up then, so it can't book twice.
 */
async function checkGuestEmail(
  store: DataStore, codes: EmailCodeDeps | null | undefined, a: { eventType: EventType; host: User; req: BookingRequest; now: Date },
): Promise<HandlerResult | null> {
  if (!codes) return { status: 502, body: { error: "code_send_failed" } };
  const { eventType, host, req, now } = a;
  if (req.emailCode) {
    const checked = await store.checkGuestEmailCode(eventType.id, req.email, hashGuestEmailCode(req.emailCode, eventType.id, req.email, codes.secret), now);
    if (checked === "ok") return null;
    if (checked === "wrong") return { status: 400, body: { error: "invalid_request", fields: { emailCode: "That code isn't right. Check the email and try again." } } };
    return { status: 400, body: { error: "code_expired" } };
  }
  const code = newGuestEmailCode();
  const issued = await store.issueGuestEmailCode(eventType.id, req.email, hashGuestEmailCode(code, eventType.id, req.email, codes.secret), now);
  if (!issued.ok) return { status: 429, body: { error: "code_rate_limited", reason: issued.reason } };
  const mail = renderGuestEmailCode({ locale: isLocale(req.locale) ? req.locale : "en", code, guestName: req.name, hostName: host.name, eventName: eventType.name });
  try {
    await codes.send({ to: req.email, subject: mail.subject, html: mail.html, text: mail.text, idempotencyKey: `guest-email-code:${randomUUID()}` });
  } catch (error) {
    console.error("guest email code not sent", { eventTypeId: eventType.id, error: (error as Error).message });
    return { status: 502, body: { error: "code_send_failed" } };
  }
  return { status: 202, body: { verification: "email_code_sent" } };
}

/** Tells the booking page to say "Request sent" rather than "You're booked" (B9). */
const pendingFlag = (b: Pick<Booking, "status">) => (b.status === "pending_approval" ? { pending: "approval" as const } : {});

/** Upcoming bookings soonest first, then past ones most recent first. */
export function upcomingFirst<B extends Pick<Booking, "endAt">>(bookings: B[], at: Date = new Date()): { bookings: B[]; now: number } {
  const now = at.getTime();
  const byStart = [...bookings].sort((a, b) => a.endAt.getTime() - b.endAt.getTime());
  return { bookings: [...byStart.filter((b) => b.endAt.getTime() >= now), ...byStart.filter((b) => b.endAt.getTime() < now).reverse()], now };
}
