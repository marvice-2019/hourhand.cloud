import { freeSlots, slotTaken, type HandlerResult } from "./booking";
import { bookedMinutes, withDuration } from "./durations";
import { isNamedError, type BookingWithInvitee, type DataStore } from "./data/types";
import { refundAllowed } from "./payments/series";

const MIN = 60_000;
const MAX_REASON = 500;

const notFound: HandlerResult = { status: 404, body: { error: "not_found" } };

/**
 * POST /api/b/[token]/cancel. Cancelling an already-cancelled booking succeeds again. `refundShown`: the guest's cancel screen showed this booking being refunded. The screen
 * judged the no-refund window when it loaded; if the window has started since, nothing is cancelled and the guest is
 * told (refund_window_started), so they can confirm knowing nothing comes back (a second submit without refundShown).
 */
export async function handleCancel(store: DataStore, token: string, reason: unknown, now: Date, opts: { laterWeeks?: boolean; refundShown?: boolean } = {}): Promise<HandlerResult> {
  const booking = await store.getBookingByManageToken(token);
  if (!booking) return notFound;
  if (booking.status === "cancelled") return { status: 200, body: { status: "cancelled" } };

  if (reason !== undefined && reason !== null && typeof reason !== "string") {
    return { status: 400, body: { error: "invalid_request", fields: { reason: "Reason must be text." } } };
  }
  const text = (reason ?? "").trim();
  if (text.length > MAX_REASON) {
    return { status: 400, body: { error: "invalid_request", fields: { reason: `Keep it under ${MAX_REASON} characters.` } } };
  }

  const eventType = await store.getEventType(booking.hostId, booking.eventTypeId);
  const cutoffMs = (eventType?.cancelCutoffMinutes ?? 0) * MIN;
  if (booking.startAt.getTime() - now.getTime() < cutoffMs) return { status: 409, body: { error: "past_cutoff" } };
  if (opts.refundShown === true && !refundAllowed(booking.startAt, now, eventType?.refundCutoffMinutes ?? null)) {
    return { status: 409, body: { error: "refund_window_started" } };
  }

  await store.cancelBooking(booking.hostId, booking.id, "guest", text || undefined, { laterWeeks: opts.laterWeeks === true && booking.seriesId !== null });
  return { status: 200, body: { status: "cancelled" } };
}

/** POST /api/b/[token]/reschedule with { start, idempotencyKey }. */
export async function handleReschedule(store: DataStore, token: string, input: unknown, now: Date): Promise<HandlerResult> {
  const booking = await store.getBookingByManageToken(token);
  if (!booking) return notFound;
  return moveBooking(store, booking, input, now, "guest");
}

/** The host moving one of their own bookings from the dashboard: the same free-slot check as the guest's move. */
export async function handleHostReschedule(store: DataStore, hostId: string, bookingId: string, input: unknown, now: Date): Promise<HandlerResult> {
  const booking = await store.getBooking(hostId, bookingId);
  if (!booking) return notFound;
  // A booking still waiting for payment, or a request still waiting on the host's decision, isn't the host's to move yet.
  if (booking.status === "pending_payment" || booking.status === "pending_approval") return { status: 409, body: { error: "not_confirmed" } };
  return moveBooking(store, booking, input, now, "host");
}

/**
 * True once the guest has moved this booking online. Every move cancels the booking it replaces as whoever moved it,
 * so walking back through `rescheduledFromId` finds a guest's move as a replaced booking cancelled by the guest.
 */
export function guestMovedBefore(
  booking: Pick<BookingWithInvitee, "rescheduledFromId">,
  all: Pick<BookingWithInvitee, "id" | "rescheduledFromId" | "cancelledBy">[],
): boolean {
  const byId = new Map(all.map((b) => [b.id, b]));
  const seen = new Set<string>();
  for (let id = booking.rescheduledFromId; id && !seen.has(id); ) {
    seen.add(id);
    const replaced = byId.get(id);
    if (!replaced) return false;
    if (replaced.cancelledBy === "guest") return true;
    id = replaced.rescheduledFromId;
  }
  return false;
}

async function moveBooking(store: DataStore, booking: BookingWithInvitee, input: unknown, now: Date, by: "host" | "guest"): Promise<HandlerResult> {
  const body = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  const start = typeof body.start === "string" ? new Date(body.start) : null;
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
  if (!start || Number.isNaN(start.getTime())) fields.start = "Pick a time.";
  if (idempotencyKey.length < 8 || idempotencyKey.length > 100) fields.idempotencyKey = "Request key must be 8–100 characters.";
  if (Object.keys(fields).length > 0 || !start) return { status: 400, body: { error: "invalid_request", fields } };

  // A repeated submit returns the booking it already made (the old one is cancelled by then).
  const all = await store.listBookings(booking.hostId);
  const repeat = all.find((b) => b.idempotencyKey === idempotencyKey && b.rescheduledFromId === booking.id);
  if (repeat) return { status: 200, body: { bookingId: repeat.id, manageToken: repeat.invitee.manageToken } };
  if (booking.status === "cancelled") return { status: 409, body: { error: "cancelled" } };
  // A group class seat isn't moved: the class's calendar event goes with its seats. The guest cancels and books again.
  if (booking.classKey) return { status: 409, body: { error: "group_seat" } };
  // A guest moves a booking online once; after that they ask the host or cancel. Moves the host made don't count, and
  // when the host has asked the guest to pick a new time (B10), the guest may move it whatever came before.
  if (by === "guest" && !booking.rescheduleRequestedAt && guestMovedBefore(booking, all)) return { status: 409, body: { error: "reschedule_limit" } };
  // The host moves upcoming bookings only (the page hides the form, but a post can still arrive): moving one that
  // already happened would cancel it as the host's and email the guest. Checked after the repeat lookup, so a double
  // submit still gets its booking back.
  if (by === "host" && booking.startAt.getTime() <= now.getTime()) return { status: 409, body: { error: "not_upcoming" } };

  const [host, savedType] = await Promise.all([store.getUser(booking.hostId), store.getEventType(booking.hostId, booking.eventTypeId)]);
  if (!host || !savedType) return notFound;
  // A move keeps the booking's own length, whichever the guest picked.
  const eventType = withDuration(savedType, bookedMinutes(booking));

  // The new start must be one the engine offers right now, not counting the booking being moved.
  const offered = await freeSlots(store, host, eventType, start, new Date(start.getTime() + MIN), now, booking.id);
  if (!offered.some((s) => s.getTime() === start.getTime())) return slotTaken(store, host, eventType, start, now, booking.id);

  try {
    const moved = await store.rescheduleBooking(booking.hostId, booking.id, start, idempotencyKey, by);
    return { status: 201, body: { bookingId: moved.id, manageToken: moved.invitee.manageToken } };
  } catch (err) {
    if (isNamedError(err, "SlotTakenError")) return slotTaken(store, host, eventType, start, now, booking.id);
    if (isNamedError(err, "RequestKeyConflictError")) return { status: 409, body: { error: "key_conflict" } };
    if (isNamedError(err, "PackageUnavailableError")) return { status: 409, body: { error: "package_expired" } };
    throw err;
  }
}

/** How late a guest can say they'll be, in minutes. */
export const RUNNING_LATE_CHOICES = [5, 10, 15, 20, 30] as const;
/** The guest can say they're late from this long before the start until this long after it. */
export const RUNNING_LATE_WINDOW = { beforeMinutes: 120, afterMinutes: 30 } as const;

/** True while the "Running late?" buttons make sense for a booking starting at `startAt`. */
export function canSayRunningLate(startAt: Date, now: Date): boolean {
  const t = now.getTime(), start = startAt.getTime();
  return t >= start - RUNNING_LATE_WINDOW.beforeMinutes * MIN && t <= start + RUNNING_LATE_WINDOW.afterMinutes * MIN;
}

/** POST /api/b/[token]/late with { minutes }. Tells the host the guest is running late. */
export async function handleRunningLate(store: DataStore, token: string, input: unknown, now: Date): Promise<HandlerResult> {
  const minutes = (input as { minutes?: unknown } | null)?.minutes;
  if (typeof minutes !== "number" || !(RUNNING_LATE_CHOICES as readonly number[]).includes(minutes)) {
    return { status: 400, body: { error: "invalid_request", fields: { minutes: `Pick ${RUNNING_LATE_CHOICES.join(", ")} minutes.` } } };
  }
  const booking = await store.getBookingByManageToken(token);
  if (!booking) return notFound;
  if (booking.status !== "confirmed") return { status: 409, body: { error: "not_confirmed" } };
  if (!canSayRunningLate(booking.startAt, now)) return { status: 409, body: { error: "not_now" } };
  await store.markRunningLate(token, minutes, now);
  return { status: 200, body: { status: "told", minutes } };
}
