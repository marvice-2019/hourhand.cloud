import { randomUUID } from "node:crypto";
import { PackageUnavailableError } from "../packages/packages";
import { datesInRange } from "../availability";
import { classKeyOf, overlaps } from "../slots";
import { buildSeed, type Seed } from "./seed";
import { hashLinkToken, newLinkToken } from "../links";
import { checkOneOff, oneOffSlug } from "./one-off";
import { sameGuestEmailCodeHash } from "../guest-email-code";
import { DECLINED_REASON, LAPSED_REASON } from "../approval";
import { copyName, copySlug } from "../event-types";
import {
  DefaultScheduleError, EventTypeInUseError, LinkUnavailableError, ScheduleInUseError, ScheduleLimitError, ScheduleNameTakenError, type AvailabilitySchedule, LinkUsedError, NotFoundError, RequestKeyConflictError, SlotTakenError, SlugTakenError, type BookingLink, type BookingWithInvitee,
  type CreateBookingInput, type CustomQuestion, type DataStore, type EventType, type EventTypeDraft, type Interval,
} from "./types";

const MIN = 60_000;

/** In-memory stand-in for the Postgres store. The "current user" is the first seeded user until auth lands. */
export function createMemoryStore(seed: Seed = buildSeed(new Date())): DataStore {
  const db = structuredClone(seed);
  // B11: guest email codes (hashes only), newest last.
  const guestCodes: { eventTypeId: string; email: string; codeHash: string; expiresAt: Date; attempts: number; usedAt: Date | null; createdAt: Date }[] = [];
  const deleted = new Map<string, Date>(); // user id -> when the account was closed
  const host = db.users[0];
  type LinkRow = { id: string; userId: string; eventTypeId: string; tokenHash: string; label: string | null; expiresAt: Date | null; revokedAt: Date | null; createdAt: Date };
  const links: LinkRow[] = []; // newest last
  const linkOfBooking = new Map<string, string>(); // booking id -> booking link id (bookings.booking_link_id)
  const bookingNotes = new Map<string, string>(); // booking id -> the host's session note (booking_notes)
  const clientNotes = new Map<string, string>(); // "<host id>:<lowercased email>" -> the host's note (client_notes)
  // Note edit history (note_revisions) and who keeps version texts (note_settings.keep_versions).
  type RevisionRow = { id: string; hostId: string; email: string | null; bookingId: string | null; actorId: string | null; action: "saved" | "cleared"; text: string | null; at: Date };
  const noteRevisions: RevisionRow[] = []; // oldest first
  const keepVersions = new Set<string>();
  const revise = (hostId: string, actorId: string, subject: { email: string | null; bookingId: string | null }, text: string | null) =>
    noteRevisions.push({ id: randomUUID(), hostId, ...subject, actorId, action: text === null ? "cleared" : "saved", text: text !== null && keepVersions.has(hostId) ? text : null, at: new Date() });
  const oneOffTimes = new Map<string, Date[]>(); // one_off event type id -> offered start times, earliest first

  /** Same derived rule as Postgres. `ignoreKey`: a retried request whose own booking shouldn't count as another use. */
  function toLink(row: LinkRow, now: Date, ignoreKey?: string): BookingLink {
    const used = db.bookings.filter((b) => linkOfBooking.get(b.id) === row.id && b.idempotencyKey !== ignoreKey
      && !(b.status === "cancelled" && b.cancelledBy === "system")
      && !((b.status === "pending_payment" || b.status === "pending_approval") && b.holdExpiresAt !== null && b.holdExpiresAt <= now)).at(-1);
    const usedBy = used ? { bookingId: used.id, guestName: used.invitee.name, startAt: used.startAt } : null;
    const state = usedBy ? "used" : row.revokedAt ? "revoked" : row.expiresAt && row.expiresAt.getTime() <= now.getTime() ? "expired" : "open";
    return { id: row.id, eventTypeId: row.eventTypeId, label: row.label, expiresAt: row.expiresAt, revokedAt: row.revokedAt, createdAt: row.createdAt, state, usedBy };
  }

  function insertLink(hostId: string, eventTypeId: string, opts: { label?: string; expiresAt?: Date | null }, now: Date) {
    const token = newLinkToken();
    const row: LinkRow = { id: randomUUID(), userId: hostId, eventTypeId, tokenHash: hashLinkToken(token), label: opts.label ?? null, expiresAt: opts.expiresAt ?? null, revokedAt: null, createdAt: new Date() };
    links.push(row);
    return { link: toLink(row, now), token };
  }

  /** Checks the link is open and for this event type. Synchronous with the insert that follows, so no race. */
  function openLink(token: string, eventTypeId: string, idempotencyKey: string, now: Date): LinkRow {
    const row = links.find((l) => l.tokenHash === hashLinkToken(token));
    if (!row || row.eventTypeId !== eventTypeId) throw new LinkUnavailableError("not_found");
    const { state } = toLink(row, now, idempotencyKey);
    if (state === "used") throw new LinkUsedError();
    if (state !== "open") throw new LinkUnavailableError(state);
    return row;
  }

  /** Builds a confirmed booking (or a request, with approvalUntil) after the overlap check. `movingId` is the booking being rescheduled, which the check skips. */
  function build(input: CreateBookingInput, movingId: string | null): BookingWithInvitee {
    // Paid bookings need Razorpay and the payments table: Postgres only.
    if (input.holdUntil) throw new Error("Paid bookings (holdUntil) need the Postgres store");
    const et = db.eventTypes.find((e) => e.id === input.eventTypeId);
    if (!et) throw new Error(`Unknown event type ${input.eventTypeId}`);

    const startAt = input.startAt;
    const endAt = new Date(startAt.getTime() + (input.durationMinutes ?? et.durationMinutes) * MIN);
    const bufferedStart = new Date(startAt.getTime() - et.bufferBeforeMinutes * MIN);
    const bufferedEnd = new Date(endAt.getTime() + et.bufferAfterMinutes * MIN);
    // Same rules as the exclusion constraint and the seat count: no two confirmed bookings of one host overlap, buffers
    // included, except seats of the same group class, which fill up to its seat limit.
    const classKey = et.kind === "group" ? classKeyOf(et.id, startAt) : null;
    // A request (B9) holds its slot until it lapses; lapsed ones are swept first, as Postgres does.
    const now = input.now ?? new Date();
    for (const b of db.bookings) {
      if (b.hostId === et.userId && b.status === "pending_approval" && b.holdExpiresAt !== null && b.holdExpiresAt <= now) {
        Object.assign(b, { status: "cancelled", cancelledAt: now, cancelledBy: "system", cancelReason: LAPSED_REASON, holdExpiresAt: null });
      }
    }
    const clash = db.bookings.some(
      (b) => b.hostId === et.userId && (b.status === "confirmed" || (b.status === "pending_approval" && b.holdExpiresAt !== null && b.holdExpiresAt > now)) && b.id !== movingId && (classKey === null || b.classKey !== classKey) &&
        overlaps(bufferedStart.getTime(), bufferedEnd.getTime(), b.bufferedStart.getTime(), b.bufferedEnd.getTime()),
    );
    const seats = classKey ? db.bookings.filter((b) => b.classKey === classKey && b.status === "confirmed").length : 0;
    if (clash || (classKey && seats >= (et.seatLimit ?? 0))) throw new SlotTakenError();

    const id = randomUUID();
    return {
      id, eventTypeId: et.id, hostId: et.userId, startAt, endAt, bufferedStart, bufferedEnd, status: input.approvalUntil ? "pending_approval" : "confirmed", holdExpiresAt: input.approvalUntil ?? null,
      locationKind: db.locations.find((l) => l.eventTypeId === et.id)?.kind ?? null, joinUrl: null,
      idempotencyKey: input.idempotencyKey, cancelledAt: null, cancelledBy: null, cancelReason: null, rescheduledFromId: movingId, seriesId: null, seriesIndex: null, classKey, createdAt: new Date(),
      invitee: { id: randomUUID(), bookingId: id, hostId: et.userId, ...input.invitee, guests: input.invitee.guests ?? [], locale: input.invitee.locale ?? "en", whatsappOptIn: input.invitee.whatsappOptIn === true && input.invitee.phone !== null, smsOptIn: input.invitee.smsOptIn === true && input.invitee.phone !== null, manageToken: randomUUID().replaceAll("-", ""), noShowAt: null, runningLateMinutes: null, runningLateAt: null },
    };
  }

  function owned(userId: string, id: string): EventType {
    const eventType = db.eventTypes.find((e) => e.userId === userId && e.id === id);
    if (!eventType) throw new NotFoundError("Event type");
    return eventType;
  }

  /** Same rule as unique (user_id, slug). */
  function assertSlugFree(userId: string, slug: string, exceptId: string | null) {
    if (db.eventTypes.some((e) => e.userId === userId && e.slug === slug && e.id !== exceptId)) throw new SlugTakenError();
  }

  function fields(draft: EventTypeDraft): Omit<EventTypeDraft, "location" | "durationOptions" | "requiresApproval" | "verifyGuestEmail"> & Pick<EventType, "durationOptions" | "requiresApproval" | "verifyGuestEmail"> {
    const { name, slug, description, durationMinutes, minNoticeMinutes, bookingWindowDays, startIncrementMinutes, bufferBeforeMinutes, bufferAfterMinutes, dailyLimit, cancelCutoffMinutes, refundCutoffMinutes, priceMinor, currency, hidden, maxRepeats, depositMinor, redirectUrl, weeklyLimit, cancelPolicy, seatLimit, durationOptions, requiresApproval, verifyGuestEmail } = draft;
    return {
      name, slug, description, durationMinutes, minNoticeMinutes, bookingWindowDays, startIncrementMinutes, bufferBeforeMinutes, bufferAfterMinutes, dailyLimit, cancelCutoffMinutes, refundCutoffMinutes: refundCutoffMinutes ?? null,
      priceMinor, currency: priceMinor === null ? null : currency, hidden, maxRepeats, depositMinor: priceMinor === null ? depositMinor : null, redirectUrl, weeklyLimit, cancelPolicy, seatLimit,
      durationOptions: (durationOptions ?? []).map((o) => ({ ...o })), requiresApproval: requiresApproval === true, verifyGuestEmail: verifyGuestEmail === true,
    };
  }

  function setLocation(eventTypeId: string, draft: EventTypeDraft) {
    db.locations = db.locations.filter((l) => l.eventTypeId !== eventTypeId);
    if (draft.location) db.locations.push({ id: randomUUID(), eventTypeId, ...draft.location, position: 0 });
  }

  return {
    deleteAccount,
    purgeDeletedAccounts,
    async getCurrentUser() {
      return host;
    },
    async getUser(id) {
      return db.users.find((u) => u.id === id && !deleted.has(u.id)) ?? null;
    },
    async setUserLocale(userId, locale) {
      const user = db.users.find((u) => u.id === userId);
      if (user) user.locale = locale;
    },
    async setUserHostLocale(userId, locale) {
      const user = db.users.find((u) => u.id === userId);
      if (user) user.hostLocale = locale;
    },
    async getUserBySlug(slug) {
      return db.users.find((u) => u.slug === slug && !deleted.has(u.id)) ?? null;
    },
    async listEventTypes(userId) {
      // One-off meetings live on the Links page, not in the event types list.
      return db.eventTypes.filter((e) => e.userId === userId && e.kind !== "one_off").sort((a, b) => a.position - b.position);
    },
    async getEventType(userId, id) {
      return db.eventTypes.find((e) => e.userId === userId && e.id === id) ?? null;
    },
    async getPublicEventType(hostSlug, eventSlug) {
      const user = db.users.find((u) => u.slug === hostSlug && !deleted.has(u.id));
      const eventType = user && db.eventTypes.find((e) => e.userId === user.id && e.slug === eventSlug && e.active && e.kind !== "one_off");
      return user && eventType ? { host: user, eventType } : null;
    },
    async listEventLocations(userId, eventTypeId) {
      if (!ownsEventType(userId, eventTypeId)) return [];
      return db.locations.filter((l) => l.eventTypeId === eventTypeId);
    },
    async listCustomQuestions(userId, eventTypeId) {
      if (!ownsEventType(userId, eventTypeId)) return [];
      return db.questions.filter((q) => q.eventTypeId === eventTypeId);
    },
    async getDefaultSchedule(userId) {
      const schedule = db.schedules.find((s) => s.userId === userId && s.isDefault);
      if (!schedule) throw new Error(`No default schedule for ${userId}`);
      return { schedule, rules: db.rules.filter((r) => r.scheduleId === schedule.id) };
    },
    async listSchedules(userId) {
      const fallback = db.schedules.find((s) => s.userId === userId && s.isDefault)?.id ?? null;
      const types = db.eventTypes.filter((e) => e.userId === userId && e.kind !== "one_off").sort((a, b) => a.position - b.position);
      return db.schedules
        .filter((s) => s.userId === userId)
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
        .map((s) => ({ ...s, eventTypes: types.filter((e) => (e.scheduleId ?? fallback) === s.id).map((e) => ({ id: e.id, name: e.name })) }));
    },
    async getSchedule(userId, scheduleId) {
      const schedule = db.schedules.find((s) => s.userId === userId && s.id === scheduleId);
      return schedule ? { schedule, rules: db.rules.filter((r) => r.scheduleId === schedule.id) } : this.getDefaultSchedule(userId);
    },
    async createSchedule(userId, input, limit) {
      const mine = db.schedules.filter((s) => s.userId === userId);
      if (mine.length >= limit) throw new ScheduleLimitError(limit);
      const source = input.copyFrom === undefined ? null : ownedSchedule(userId, input.copyFrom);
      assertScheduleNameFree(userId, input.name, null);
      const user = db.users.find((u) => u.id === userId);
      const made: AvailabilitySchedule = { id: randomUUID(), userId, name: input.name, timezone: input.timezone ?? source?.timezone ?? user?.timezone ?? "Asia/Kolkata", isDefault: false };
      db.schedules.push(made);
      if (source) {
        for (const r of db.rules.filter((x) => x.scheduleId === source.id)) db.rules.push({ ...r, id: randomUUID(), scheduleId: made.id, intervals: r.intervals.map((i) => ({ ...i })) });
      } else {
        for (const d of [1, 2, 3, 4, 5]) db.rules.push({ id: randomUUID(), scheduleId: made.id, kind: "weekly", weekday: d, onDate: null, intervals: [{ from: "09:00", to: "17:00" }] });
      }
      return { ...made };
    },
    async updateSchedule(userId, scheduleId, input) {
      const schedule = ownedSchedule(userId, scheduleId);
      assertScheduleNameFree(userId, input.name, scheduleId);
      schedule.name = input.name;
      schedule.timezone = input.timezone;
      return { ...schedule };
    },
    async setDefaultSchedule(userId, scheduleId) {
      const target = ownedSchedule(userId, scheduleId);
      for (const s of db.schedules) if (s.userId === userId) s.isDefault = s === target;
    },
    async deleteSchedule(userId, scheduleId, opts = {}) {
      const target = ownedSchedule(userId, scheduleId);
      if (target.isDefault) throw new DefaultScheduleError();
      const users = db.eventTypes.filter((e) => e.userId === userId && e.scheduleId === scheduleId && e.kind !== "one_off").sort((a, b) => a.position - b.position);
      if (users.length > 0) {
        if (opts.moveTo === undefined) throw new ScheduleInUseError(users.map((e) => ({ id: e.id, name: e.name })));
        if (opts.moveTo === scheduleId) throw new NotFoundError("Schedule");
        ownedSchedule(userId, opts.moveTo);
      }
      for (const e of db.eventTypes) if (e.userId === userId && e.scheduleId === scheduleId) e.scheduleId = opts.moveTo ?? null;
      db.schedules = db.schedules.filter((s) => s !== target);
      db.rules = db.rules.filter((r) => r.scheduleId !== scheduleId);
    },
    async setEventTypeSchedule(userId, eventTypeId, scheduleId) {
      const eventType = db.eventTypes.find((e) => e.userId === userId && e.id === eventTypeId);
      if (!eventType) throw new NotFoundError("Event type");
      ownedSchedule(userId, scheduleId);
      eventType.scheduleId = scheduleId;
      return eventType;
    },
    async listCalendarConnections(userId) {
      return db.connections.filter((c) => c.userId === userId);
    },
    async listCalendars(userId) {
      return db.calendars.filter((c) => c.userId === userId);
    },
    async listBusyBlocks(userId, from, to) {
      return db.busyBlocks.filter((b) => b.userId === userId && overlaps(b.start.getTime(), b.end.getTime(), from.getTime(), to.getTime()));
    },
    async listBookings(userId) {
      return db.bookings.filter((b) => b.hostId === userId).sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
    },
    async getBooking(userId, id) {
      return db.bookings.find((b) => b.hostId === userId && b.id === id) ?? null;
    },
    async getBookingByManageToken(token) {
      return db.bookings.find((b) => b.invitee.manageToken === token) ?? null;
    },
    async createBooking(input: CreateBookingInput) {
      const repeat = db.bookings.find((b) => b.idempotencyKey === input.idempotencyKey);
      if (repeat) {
        if (repeat.eventTypeId === input.eventTypeId && repeat.rescheduledFromId === null) return repeat;
        throw new RequestKeyConflictError();
      }
      // Packages are paid through Razorpay, which needs Postgres; the demo data has none.
      if (input.packageToken !== undefined) throw new PackageUnavailableError("not_found");
      const link = input.bookingLinkToken === undefined ? null : openLink(input.bookingLinkToken, input.eventTypeId, input.idempotencyKey, input.now ?? new Date());
      const booking = build(input, null);
      // A weekly series is built in full before any of it is saved, so a clash in a later week saves nothing.
      const later = Array.from({ length: (input.weeks ?? 1) - 1 }, (_, i) =>
        build({ ...input, startAt: new Date(input.startAt.getTime() + (i + 1) * 7 * 24 * 60 * MIN), idempotencyKey: `${input.idempotencyKey}#${i + 2}` }, null));
      if (later.length > 0) [booking, ...later].forEach((b, i) => { b.seriesId = booking.id; b.seriesIndex = i + 1; });
      db.bookings.push(booking, ...later);
      if (link) linkOfBooking.set(booking.id, link.id);
      return booking;
    },
    async createBookingLink(hostId, eventTypeId, opts, now) {
      const et = owned(hostId, eventTypeId);
      // A one-off meeting has exactly one link, made with it; a second would let it be booked twice.
      if (!et.active || et.kind === "one_off") throw new NotFoundError("Event type");
      return insertLink(hostId, eventTypeId, opts, now);
    },
    async listBookingLinks(hostId, now) {
      return links.filter((l) => l.userId === hostId).reverse().map((l) => toLink(l, now));
    },
    async revokeBookingLink(hostId, linkId, now) {
      const row = links.find((l) => l.userId === hostId && l.id === linkId);
      if (!row || toLink(row, now).state !== "open") throw new NotFoundError("Booking link");
      row.revokedAt = now;
      return toLink(row, now);
    },
    async resolveBookingLink(token, now, opts) {
      const row = links.find((l) => l.tokenHash === hashLinkToken(token));
      if (!row) return { status: "not_found" };
      const link = toLink(row, now, opts?.idempotencyKey);
      if (link.state !== "open") return { status: link.state };
      const linkHost = deleted.has(row.userId) ? undefined : db.users.find((u) => u.id === row.userId);
      const eventType = db.eventTypes.find((e) => e.id === row.eventTypeId && e.active);
      if (!linkHost || !eventType) return { status: "not_found" };
      return { status: "open", link, host: linkHost, eventType };
    },
    async createOneOffMeeting(hostId, input, now) {
      const times = checkOneOff(input, now);
      const eventType: EventType = {
        id: randomUUID(), userId: hostId, scheduleId: db.schedules.find((s) => s.userId === hostId && s.isDefault)?.id ?? null,
        name: input.name.trim(), slug: oneOffSlug(), description: input.description ?? null, durationMinutes: input.durationMinutes,
        minNoticeMinutes: 0, bookingWindowDays: 730, startIncrementMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, dailyLimit: null,
        cancelCutoffMinutes: 0, priceMinor: null, currency: null, hidden: true, active: true, position: 0, kind: "one_off", seatLimit: null, maxRepeats: 1, depositMinor: null, redirectUrl: null, weeklyLimit: null, cancelPolicy: null, durationOptions: [], requiresApproval: false, verifyGuestEmail: false,
      };
      db.eventTypes.push(eventType);
      db.locations.push({ id: randomUUID(), eventTypeId: eventType.id, kind: input.location.kind, value: input.location.value ?? null, position: 0 });
      oneOffTimes.set(eventType.id, times);
      const { link, token } = insertLink(hostId, eventType.id, { expiresAt: times[times.length - 1] }, now);
      return { eventType, link, token };
    },
    async listOneOffTimes(eventTypeId) {
      return [...(oneOffTimes.get(eventTypeId) ?? [])];
    },
    // Meeting polls need Postgres; memory mode has none, so nothing is held.
    async listPollHolds() {
      return [];
    },
    // Cohorts (B31) need Postgres too.
    async listCohortHolds() {
      return [];
    },
    async rescheduleBooking(hostId, bookingId, startAt, idempotencyKey, by = "guest") {
      const repeat = db.bookings.find((b) => b.idempotencyKey === idempotencyKey);
      if (repeat) {
        if (repeat.hostId === hostId && repeat.rescheduledFromId === bookingId) return repeat;
        throw new RequestKeyConflictError();
      }
      const old = db.bookings.find((b) => b.hostId === hostId && b.id === bookingId);
      if (!old) throw new NotFoundError("Booking");
      const { name, email, timezone, phone, answers, guests, locale, whatsappOptIn, smsOptIn } = old.invitee;
      // Both steps run synchronously, so no other request can see the half-done state (one transaction in Postgres).
      const booking = build({ eventTypeId: old.eventTypeId, startAt, idempotencyKey, durationMinutes: (old.endAt.getTime() - old.startAt.getTime()) / MIN, invitee: { name, email, timezone, phone, answers: answers.map((a) => ({ ...a })), guests: [...guests], locale, whatsappOptIn, smsOptIn } }, old.id);
      // A moved week stays its series' week.
      Object.assign(booking, { seriesId: old.seriesId, seriesIndex: old.seriesIndex });
      db.bookings.push(booking);
      // The move keeps the booking's single-use link, so the link shows the current time.
      const linkId = linkOfBooking.get(old.id);
      if (linkId) linkOfBooking.set(booking.id, linkId);
      Object.assign(old, { status: "cancelled", cancelledAt: new Date(), cancelledBy: by, cancelReason: "Rescheduled" });
      return booking;
    },
    async issueGuestEmailCode(eventTypeId, email, codeHash, now) {
      const address = email.toLowerCase();
      const mine = guestCodes.filter((c) => c.eventTypeId === eventTypeId && c.email === address);
      if (mine.some((c) => now.getTime() - c.createdAt.getTime() < 60_000)) return { ok: false, reason: "too_soon" };
      if (mine.filter((c) => now.getTime() - c.createdAt.getTime() < 3_600_000).length >= 5) return { ok: false, reason: "too_many" };
      guestCodes.push({ eventTypeId, email: address, codeHash, expiresAt: new Date(now.getTime() + 10 * 60_000), attempts: 0, usedAt: null, createdAt: now });
      return { ok: true };
    },
    async checkGuestEmailCode(eventTypeId, email, codeHash, now) {
      const latest = guestCodes.filter((c) => c.eventTypeId === eventTypeId && c.email === email.toLowerCase()).at(-1);
      if (!latest || latest.usedAt || latest.expiresAt.getTime() <= now.getTime() || latest.attempts >= 5) return "expired";
      if (!sameGuestEmailCodeHash(latest.codeHash, codeHash)) { latest.attempts += 1; return "wrong"; }
      latest.usedAt = now;
      return "ok";
    },
    async decideRequest(hostId, bookingId, decision, now) {
      const booking = db.bookings.find((b) => b.hostId === hostId && b.id === bookingId);
      if (!booking) throw new NotFoundError("Booking");
      if (booking.status === "confirmed") return "already_confirmed";
      if (booking.status !== "pending_approval") return "already_cancelled";
      if ((booking.holdExpiresAt?.getTime() ?? 0) <= now.getTime()) return "lapsed";
      if (decision === "approve") { Object.assign(booking, { status: "confirmed", holdExpiresAt: null }); return "approved"; }
      Object.assign(booking, {
        status: "cancelled", cancelledAt: now, cancelledBy: decision === "decline" ? "host" : "guest",
        cancelReason: decision === "decline" ? DECLINED_REASON : null, holdExpiresAt: null,
      });
      return decision === "decline" ? "declined" : "withdrawn";
    },
    async askToReschedule(hostId, bookingId, note, now) {
      const booking = db.bookings.find((b) => b.hostId === hostId && b.id === bookingId);
      if (!booking) throw new NotFoundError("Booking");
      if (booking.status !== "confirmed") return "not_confirmed";
      if (booking.startAt.getTime() <= now.getTime()) return "not_upcoming";
      if (booking.classKey) return "group_seat";
      if (booking.rescheduleRequestedAt) return "already_asked";
      Object.assign(booking, { rescheduleRequestedAt: now, rescheduleRequestNote: note });
      return "asked";
    },
    async cancelBooking(hostId, bookingId, by, reason, opts = {}) {
      const booking = db.bookings.find((b) => b.hostId === hostId && b.id === bookingId);
      if (!booking) throw new NotFoundError("Booking");
      if (booking.status === "confirmed") {
        const at = new Date();
        const later = opts.laterWeeks && booking.seriesId
          ? db.bookings.filter((w) => w.seriesId === booking.seriesId && (w.seriesIndex ?? 0) > (booking.seriesIndex ?? 0) && w.status === "confirmed" && w.startAt > at)
          : [];
        for (const b of [booking, ...later]) Object.assign(b, { status: "cancelled", cancelledAt: at, cancelledBy: by, cancelReason: reason ?? null });
      }
      return booking;
    },
    async setNoShow(hostId, bookingId, on, now) {
      const booking = db.bookings.find((b) => b.hostId === hostId && b.id === bookingId && b.status === "confirmed" && b.startAt.getTime() <= now.getTime());
      if (!booking) throw new NotFoundError("Booking");
      booking.invitee.noShowAt = on ? now : null;
      return booking;
    },
    async getClientNote(hostId, email) {
      return clientNotes.get(`${hostId}:${email.toLowerCase()}`) ?? "";
    },
    async saveClientNote(hostId, email, note, actorId = hostId) {
      const key = `${hostId}:${email.toLowerCase()}`;
      const before = clientNotes.get(key) ?? "";
      const clearing = note.trim() === "";
      if (clearing ? before === "" : note === before) return;
      if (clearing) clientNotes.delete(key);
      else clientNotes.set(key, note);
      revise(hostId, actorId, { email: email.toLowerCase(), bookingId: null }, clearing ? null : note);
    },
    async getBookingNote(hostId, bookingId) {
      return db.bookings.some((b) => b.id === bookingId && b.hostId === hostId) ? bookingNotes.get(bookingId) ?? "" : "";
    },
    async listBookingNotes(hostId, bookingIds) {
      const mine = new Set(db.bookings.filter((b) => b.hostId === hostId).map((b) => b.id));
      return Object.fromEntries(bookingIds.filter((id) => mine.has(id) && bookingNotes.has(id)).map((id) => [id, bookingNotes.get(id)!]));
    },
    async saveBookingNote(hostId, bookingId, note, actorId = hostId) {
      if (!db.bookings.some((b) => b.id === bookingId && b.hostId === hostId)) throw new NotFoundError("Booking");
      const before = bookingNotes.get(bookingId) ?? "";
      const clearing = note.trim() === "";
      if (clearing ? before === "" : note === before) return;
      if (clearing) bookingNotes.delete(bookingId);
      else bookingNotes.set(bookingId, note);
      revise(hostId, actorId, { email: null, bookingId }, clearing ? null : note);
    },
    async listNoteRevisions(hostId, subject) {
      const rows = noteRevisions.filter((r) => r.hostId === hostId && ("email" in subject ? r.email === subject.email.toLowerCase() : r.bookingId !== null && subject.bookingIds.includes(r.bookingId)));
      return rows.reverse().map((r) => ({ id: r.id, email: r.email, bookingId: r.bookingId, actorId: r.actorId, action: r.action, text: r.text, at: r.at, actorName: db.users.find((u) => u.id === r.actorId)?.name ?? null }));
    },
    async getKeepNoteVersions(hostId) {
      return keepVersions.has(hostId);
    },
    async setKeepNoteVersions(hostId, on) {
      if (on) keepVersions.add(hostId);
      else {
        keepVersions.delete(hostId);
        for (const r of noteRevisions) if (r.hostId === hostId) r.text = null;
      }
    },
    async markRunningLate(manageToken, minutes, now) {
      const booking = db.bookings.find((b) => b.invitee.manageToken === manageToken && b.status === "confirmed");
      if (!booking) throw new NotFoundError("Booking");
      booking.invitee.runningLateMinutes = minutes;
      booking.invitee.runningLateAt = now;
      return booking;
    },
    async saveWeeklyHours(userId, scheduleId, byWeekday) {
      ownedSchedule(userId, scheduleId);
      db.rules = db.rules.filter((r) => !(r.scheduleId === scheduleId && r.kind === "weekly"));
      for (const [day, intervals] of Object.entries(byWeekday)) {
        if (intervals.length === 0) continue;
        db.rules.push({ id: randomUUID(), scheduleId, kind: "weekly", weekday: Number(day), onDate: null, intervals: intervals.map((i) => ({ ...i })) });
      }
    },
    async saveDateOverride(userId, scheduleId, date, intervals) {
      ownedSchedule(userId, scheduleId);
      setOverride(scheduleId, date, intervals);
    },
    async deleteDateOverride(userId, scheduleId, date) {
      ownedSchedule(userId, scheduleId);
      db.rules = db.rules.filter((r) => !(r.scheduleId === scheduleId && r.kind === "date" && r.onDate === date));
    },
    async blockDateRange(userId, scheduleId, from, to) {
      ownedSchedule(userId, scheduleId);
      for (const date of datesInRange(from, to)) setOverride(scheduleId, date, []);
    },
    async createEventType(userId, draft) {
      assertSlugFree(userId, draft.slug, null);
      const mine = db.eventTypes.filter((e) => e.userId === userId);
      const eventType: EventType = {
        id: randomUUID(), userId, scheduleId: db.schedules.find((s) => s.userId === userId && s.isDefault)?.id ?? null,
        ...fields(draft), active: true, position: Math.max(-1, ...mine.map((e) => e.position)) + 1, kind: draft.seatLimit === null ? "one_on_one" : "group",
      };
      db.eventTypes.push(eventType);
      setLocation(eventType.id, draft);
      return eventType;
    },
    async updateEventType(userId, id, draft) {
      const eventType = owned(userId, id);
      assertSlugFree(userId, draft.slug, id);
      Object.assign(eventType, fields(draft));
      setLocation(id, draft);
      return eventType;
    },
    async setEventTypeActive(userId, id, active) {
      return Object.assign(owned(userId, id), { active });
    },
    async duplicateEventType(userId, id) {
      const source = owned(userId, id);
      if (source.kind === "one_off") throw new NotFoundError("Event type");
      const mine = db.eventTypes.filter((e) => e.userId === userId);
      const copy: EventType = {
        ...structuredClone(source), id: randomUUID(), name: copyName(source.name), slug: copySlug(source.slug, new Set(mine.map((e) => e.slug))),
        active: false, position: Math.max(-1, ...mine.map((e) => e.position)) + 1,
      };
      db.eventTypes.push(copy);
      for (const l of db.locations.filter((l) => l.eventTypeId === id)) db.locations.push({ ...l, id: randomUUID(), eventTypeId: copy.id });
      const questions = db.questions.filter((q) => q.eventTypeId === id).sort((a, b) => a.position - b.position);
      const ids = new Map(questions.map((q) => [q.id, randomUUID()]));
      for (const q of questions) {
        const target = q.showIf ? ids.get(q.showIf.questionId) : undefined;
        db.questions.push({ ...q, id: ids.get(q.id)!, eventTypeId: copy.id, choices: [...q.choices], showIf: q.showIf && target ? { questionId: target, values: [...q.showIf.values] } : null });
      }
      return copy;
    },
    async deleteEventType(userId, id, now = new Date()) {
      owned(userId, id);
      const used = db.bookings.filter((b) => b.eventTypeId === id);
      const upcoming = used.filter((b) => b.status === "confirmed" && b.startAt.getTime() > now.getTime()).length;
      if (upcoming > 0) throw new EventTypeInUseError("upcoming", upcoming);
      if (used.length > 0) throw new EventTypeInUseError("history", 0);
      db.eventTypes = db.eventTypes.filter((e) => e.id !== id);
      db.locations = db.locations.filter((l) => l.eventTypeId !== id);
      db.questions = db.questions.filter((q) => q.eventTypeId !== id);
    },
    async saveQuestions(userId, eventTypeId, questions) {
      if (!ownsEventType(userId, eventTypeId)) throw new NotFoundError("Event type");
      // Keep a client-sent id only when it already belongs to a question of this event type.
      const own = new Set(db.questions.filter((q) => q.eventTypeId === eventTypeId).map((q) => q.id));
      const saved: CustomQuestion[] = [];
      for (const [position, q] of questions.entries()) {
        // A condition names an earlier question by list position; it is kept by id, as Postgres does.
        const showIf = q.showIf && saved[q.showIf.questionIndex] ? { questionId: saved[q.showIf.questionIndex].id, values: [...q.showIf.values] } : null;
        saved.push({
          id: q.id !== null && own.has(q.id) ? q.id : randomUUID(), eventTypeId, label: q.label, kind: q.kind, required: q.required, choices: [...q.choices], position,
          showIf, firstBookingOnly: q.firstBookingOnly === true, minValue: q.minValue ?? null, maxValue: q.maxValue ?? null, templateId: q.templateId ?? null,
        });
      }
      db.questions = [...db.questions.filter((q) => q.eventTypeId !== eventTypeId), ...saved];
      return saved;
    },
  };

  async function deleteAccount(userId: string, now = new Date()) {
    deleted.set(userId, now);
    for (const e of db.eventTypes) if (e.userId === userId) e.active = false;
    const upcoming = db.bookings.filter((b) => b.hostId === userId && b.status === "confirmed" && b.startAt.getTime() > now.getTime());
    for (const b of upcoming) Object.assign(b, { status: "cancelled", cancelledAt: now, cancelledBy: "host", cancelReason: "The host closed their account" });
    return upcoming;
  }

  async function purgeDeletedAccounts(now = new Date()) {
    const cutoff = now.getTime() - 30 * 24 * 60 * MIN;
    const gone = new Set([...deleted].filter(([, at]) => at.getTime() < cutoff).map(([id]) => id));
    const types = new Set(db.eventTypes.filter((e) => gone.has(e.userId)).map((e) => e.id));
    const schedules = new Set(db.schedules.filter((sc) => gone.has(sc.userId)).map((sc) => sc.id));
    db.users = db.users.filter((u) => !gone.has(u.id));
    db.eventTypes = db.eventTypes.filter((e) => !gone.has(e.userId));
    db.locations = db.locations.filter((l) => !types.has(l.eventTypeId));
    db.questions = db.questions.filter((q) => !types.has(q.eventTypeId));
    db.schedules = db.schedules.filter((sc) => !gone.has(sc.userId));
    db.rules = db.rules.filter((r) => !schedules.has(r.scheduleId));
    db.bookings = db.bookings.filter((b) => !gone.has(b.hostId));
    db.connections = db.connections.filter((c) => !gone.has(c.userId));
    db.calendars = db.calendars.filter((c) => !gone.has(c.userId));
    db.busyBlocks = db.busyBlocks.filter((b) => !gone.has(b.userId));
    for (const id of gone) deleted.delete(id);
    return gone.size;
  }

  function ownsEventType(userId: string, eventTypeId: string): boolean {
    return db.eventTypes.some((e) => e.userId === userId && e.id === eventTypeId);
  }

  function ownedSchedule(userId: string, scheduleId: string): AvailabilitySchedule {
    const schedule = db.schedules.find((sc) => sc.userId === userId && sc.id === scheduleId);
    if (!schedule) throw new NotFoundError("Schedule");
    return schedule;
  }

  /** Same rule as the unique index on (user_id, lower(name)). */
  function assertScheduleNameFree(userId: string, name: string, exceptId: string | null) {
    if (db.schedules.some((sc) => sc.userId === userId && sc.id !== exceptId && sc.name.toLowerCase() === name.toLowerCase())) throw new ScheduleNameTakenError();
  }

  function setOverride(scheduleId: string, date: string, intervals: Interval[]) {
    db.rules = db.rules.filter((r) => !(r.scheduleId === scheduleId && r.kind === "date" && r.onDate === date));
    db.rules.push({ id: randomUUID(), scheduleId, kind: "date", weekday: null, onDate: date, intervals: intervals.map((i) => ({ ...i })) });
  }
}
