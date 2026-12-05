import { describe, expect, it } from "vitest";
import { freeSlots } from "./booking";
import { createMemoryStore } from "./data/memory-store";
import { buildSeed } from "./data/seed";
import { NotFoundError, type DataStore } from "./data/types";
import { handleCancel, handleHostReschedule, handleReschedule } from "./manage";

const now = new Date("2026-10-10T04:00:00Z");
const DAY = 86_400_000;
const MIN = 60_000;
const fresh = () => createMemoryStore(buildSeed(now));

async function coachingSlots(store: DataStore): Promise<Date[]> {
  const found = await store.getPublicEventType("priya", "coaching");
  return freeSlots(store, found!.host, found!.eventType, now, new Date(now.getTime() + 14 * DAY), now);
}

async function bookCoaching(store: DataStore, start: Date, key = "seed-key-0001") {
  return store.createBooking({
    eventTypeId: "evt_coaching", startAt: start, idempotencyKey: key,
    invitee: {
      name: "Meera Iyer", email: "meera@example.com", timezone: "Asia/Kolkata", phone: "+91 98765 43210",
      answers: [{ questionId: "q_goal", label: "What would you like to work on?", answer: "Planning a career move." }],
    },
  });
}

describe("handleCancel", () => {
  it("cancels a booking as the guest, with the reason", async () => {
    const store = fresh();
    const res = await handleCancel(store, "tok_bkg_1", "Something came up.", now);
    expect(res).toEqual({ status: 200, body: { status: "cancelled" } });
    const b = await store.getBookingByManageToken("tok_bkg_1");
    expect(b).toMatchObject({ status: "cancelled", cancelledBy: "guest", cancelReason: "Something came up." });
  });

  it("returns 404 for an unknown token", async () => {
    expect((await handleCancel(fresh(), "nope", undefined, now)).status).toBe(404);
  });

  it("refuses once the start is inside the cut-off", async () => {
    const store = fresh();
    const intro = (await store.getBookingByManageToken("tok_bkg_2"))!; // intro call, 120-min cut-off
    const res = await handleCancel(store, "tok_bkg_2", undefined, new Date(intro.startAt.getTime() - 60 * MIN));
    expect(res).toEqual({ status: 409, body: { error: "past_cutoff" } });
    expect((await store.getBookingByManageToken("tok_bkg_2"))!.status).toBe("confirmed");
    const early = await handleCancel(store, "tok_bkg_2", undefined, new Date(intro.startAt.getTime() - 180 * MIN));
    expect(early.status).toBe(200);
  });

  it("doesn't cancel when the no-refund window started after the screen showed a refund, until the guest confirms", async () => {
    const base = fresh();
    const booking = (await base.getBookingByManageToken("tok_bkg_1"))!;
    // The same store, with the booking's event type set to a 10-hour no-refund window.
    const store: DataStore = { ...base, getEventType: async (hostId, id) => {
      const e = await base.getEventType(hostId, id);
      return e && { ...e, refundCutoffMinutes: 600 };
    } };
    const at = (minutesBefore: number) => new Date(booking.startAt.getTime() - minutesBefore * MIN);
    expect((await store.getEventType(booking.hostId, booking.eventTypeId))!.cancelCutoffMinutes).toBeLessThan(500);
    // The screen showed a refund; by the time the guest pressed Cancel the window had started.
    expect(await handleCancel(store, "tok_bkg_1", undefined, at(500), { refundShown: true })).toEqual({ status: 409, body: { error: "refund_window_started" } });
    expect((await store.getBookingByManageToken("tok_bkg_1"))!.status).toBe("confirmed");
    // Confirming (the screen no longer shows a refund) cancels.
    expect(await handleCancel(store, "tok_bkg_1", undefined, at(500), { refundShown: false })).toEqual({ status: 200, body: { status: "cancelled" } });
    expect((await store.getBookingByManageToken("tok_bkg_1"))!.status).toBe("cancelled");
  });

  it("cancels at once when the refund shown still holds", async () => {
    const base = fresh();
    const booking = (await base.getBookingByManageToken("tok_bkg_1"))!;
    const store: DataStore = { ...base, getEventType: async (hostId, id) => {
      const e = await base.getEventType(hostId, id);
      return e && { ...e, refundCutoffMinutes: 600 };
    } };
    const res = await handleCancel(store, "tok_bkg_1", undefined, new Date(booking.startAt.getTime() - 700 * MIN), { refundShown: true });
    expect(res).toEqual({ status: 200, body: { status: "cancelled" } });
  });

  it("is idempotent: cancelling twice still returns cancelled", async () => {
    const store = fresh();
    await handleCancel(store, "tok_bkg_1", "First reason", now);
    const again = await handleCancel(store, "tok_bkg_1", "Second reason", now);
    expect(again).toEqual({ status: 200, body: { status: "cancelled" } });
    expect((await store.getBookingByManageToken("tok_bkg_1"))!.cancelReason).toBe("First reason");
  });
});

describe("handleReschedule", () => {
  it("moves the booking: old cancelled, new confirmed with a new token and the same guest details", async () => {
    const store = fresh();
    const slots = await coachingSlots(store);
    const old = await bookCoaching(store, slots[0]);
    const res = await handleReschedule(store, old.invitee.manageToken, { start: slots[3].toISOString(), idempotencyKey: "move-key-0001" }, now);
    expect(res.status).toBe(201);
    const { bookingId, manageToken } = res.body as { bookingId: string; manageToken: string };
    expect(manageToken).not.toBe(old.invitee.manageToken);

    const before = (await store.getBookingByManageToken(old.invitee.manageToken))!;
    expect(before).toMatchObject({ status: "cancelled", cancelledBy: "guest", cancelReason: "Rescheduled" });
    const moved = (await store.getBookingByManageToken(manageToken))!;
    expect(moved).toMatchObject({ id: bookingId, status: "confirmed", rescheduledFromId: old.id, startAt: slots[3] });
    expect(moved.invitee).toMatchObject({ name: "Meera Iyer", email: "meera@example.com", timezone: "Asia/Kolkata", phone: "+91 98765 43210" });
    expect(moved.invitee.answers).toEqual(old.invitee.answers);

    // A repeated submit returns the same new booking instead of failing on the now-cancelled old one.
    const repeat = await handleReschedule(store, old.invitee.manageToken, { start: slots[3].toISOString(), idempotencyKey: "move-key-0001" }, now);
    expect(repeat).toEqual({ status: 200, body: { bookingId, manageToken } });
  });

  it("returns slot_taken with three next times when the new time is booked", async () => {
    const store = fresh();
    const slots = await coachingSlots(store);
    const mine = await bookCoaching(store, slots[0]);
    await bookCoaching(store, slots[4], "other-key-0001");
    const res = await handleReschedule(store, mine.invitee.manageToken, { start: slots[4].toISOString(), idempotencyKey: "move-key-0002" }, now);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: "slot_taken" });
    expect((res.body as { nextSlots: string[] }).nextSlots).toHaveLength(3);
    expect((await store.getBookingByManageToken(mine.invitee.manageToken))!.status).toBe("confirmed");
  });

  it("allows a time that overlaps only the booking's own buffered window", async () => {
    const store = fresh();
    const slots = await coachingSlots(store);
    const start = slots.find((s) => slots.some((t) => t.getTime() === s.getTime() + 30 * MIN))!;
    const target = new Date(start.getTime() + 30 * MIN);
    const mine = await bookCoaching(store, start);
    // Sanity: for anyone else, the target is now blocked by this booking's buffers.
    expect((await coachingSlots(store)).some((s) => s.getTime() === target.getTime())).toBe(false);

    const res = await handleReschedule(store, mine.invitee.manageToken, { start: target.toISOString(), idempotencyKey: "move-key-0003" }, now);
    expect(res.status).toBe(201);
  });

  it("refuses to move a cancelled booking", async () => {
    const res = await handleReschedule(fresh(), "tok_bkg_3", { start: now.toISOString(), idempotencyKey: "move-key-0004" }, now);
    expect(res).toEqual({ status: 409, body: { error: "cancelled" } });
  });

  it("rejects a short request key", async () => {
    const res = await handleReschedule(fresh(), "tok_bkg_1", { start: now.toISOString(), idempotencyKey: "short" }, now);
    expect(res).toMatchObject({ status: 400, body: { fields: { idempotencyKey: expect.any(String) } } });
  });

  describe("one online move per booking", () => {
    const move = (store: DataStore, token: string, start: Date, key: string) => handleReschedule(store, token, { start: start.toISOString(), idempotencyKey: key }, now);
    const tokenOf = (res: { body: unknown }) => (res.body as { manageToken: string }).manageToken;

    it("lets the guest move once, refuses a second move, and still answers a retry of the first", async () => {
      const store = fresh();
      const slots = await coachingSlots(store);
      const original = await bookCoaching(store, slots[0]);
      const first = await move(store, original.invitee.manageToken, slots[3], "once-key-0001");
      expect(first.status).toBe(201);

      const second = await move(store, tokenOf(first), slots[5], "once-key-0002");
      expect(second).toEqual({ status: 409, body: { error: "reschedule_limit" } });
      expect((await store.getBookingByManageToken(tokenOf(first)))!).toMatchObject({ status: "confirmed", startAt: slots[3] });

      const retry = await move(store, original.invitee.manageToken, slots[3], "once-key-0001");
      expect(retry).toEqual({ status: 200, body: first.body });
    });

    it("doesn't count the host's moves, and the host can still move a booking the guest moved", async () => {
      const store = fresh();
      const slots = await coachingSlots(store);
      const original = await bookCoaching(store, slots[0]);
      const byHost = await handleHostReschedule(store, original.hostId, original.id, { start: slots[2].toISOString(), idempotencyKey: "once-host-0001" }, now);
      expect(byHost.status).toBe(201);
      const byGuest = await move(store, tokenOf(byHost), slots[4], "once-key-0003");
      expect(byGuest.status).toBe(201);
      expect((await move(store, tokenOf(byGuest), slots[6], "once-key-0004")).body).toEqual({ error: "reschedule_limit" });

      const guestMoved = (await store.getBookingByManageToken(tokenOf(byGuest)))!;
      const again = await handleHostReschedule(store, original.hostId, guestMoved.id, { start: slots[6].toISOString(), idempotencyKey: "once-host-0002" }, now);
      expect(again.status).toBe(201);
      // The guest's one move is still used after the host's.
      expect((await move(store, tokenOf(again), slots[8], "once-key-0005")).body).toEqual({ error: "reschedule_limit" });
    });

    it("lets the guest move again when the host asked them to pick a new time", async () => {
      const store = fresh();
      const slots = await coachingSlots(store);
      const original = await bookCoaching(store, slots[0]);
      const first = await move(store, original.invitee.manageToken, slots[3], "once-key-0006");
      const moved = (await store.getBookingByManageToken(tokenOf(first)))!;
      expect(await store.askToReschedule(moved.hostId, moved.id, null, now)).toBe("asked");
      expect((await move(store, tokenOf(first), slots[5], "once-key-0007")).status).toBe(201);
    });
  });
});

describe("host actions from the dashboard", () => {
  async function setup() {
    const store = fresh();
    const host = (await store.getUserBySlug("priya"))!;
    const booking = (await store.getBooking(host.id, "bkg_1"))!; // confirmed coaching booking
    const slot = (await coachingSlots(store)).find((s) => s.getTime() !== booking.startAt.getTime())!;
    return { store, host, booking, slot };
  }

  it("host reschedule moves the booking to a free time and records the host as the canceller", async () => {
    const { store, host, booking, slot } = await setup();
    const res = await handleHostReschedule(store, host.id, booking.id, { start: slot.toISOString(), idempotencyKey: "host-move-1" }, now);
    expect(res.status).toBe(201);
    expect(await store.getBooking(host.id, booking.id)).toMatchObject({ status: "cancelled", cancelledBy: "host", cancelReason: "Rescheduled" });
  });

  it("host reschedule refuses a taken time and another host's booking", async () => {
    const { store, host, booking, slot } = await setup();
    await store.createBooking({ eventTypeId: booking.eventTypeId, startAt: slot, idempotencyKey: "someone-else-1", invitee: booking.invitee });
    const taken = await handleHostReschedule(store, host.id, booking.id, { start: slot.toISOString(), idempotencyKey: "host-move-2" }, now);
    expect(taken.status).toBe(409);
    const stranger = await handleHostReschedule(store, "someone-else", booking.id, { start: slot.toISOString(), idempotencyKey: "host-move-3" }, now);
    expect(stranger.status).toBe(404);
    expect((await store.getBooking(host.id, booking.id))!.status).toBe("confirmed");
  });

  it("host reschedule refuses a booking that already happened, but a repeated submit still returns the move", async () => {
    const { store, host, booking, slot } = await setup();
    const after = new Date(booking.startAt.getTime() + 60_000);
    expect(await handleHostReschedule(store, host.id, booking.id, { start: slot.toISOString(), idempotencyKey: "host-move-past" }, after))
      .toMatchObject({ status: 409, body: { error: "not_upcoming" } });
    expect((await store.getBooking(host.id, booking.id))!.status).toBe("confirmed");
    const first = await handleHostReschedule(store, host.id, booking.id, { start: slot.toISOString(), idempotencyKey: "host-move-again" }, now);
    const again = await handleHostReschedule(store, host.id, booking.id, { start: slot.toISOString(), idempotencyKey: "host-move-again" }, now);
    expect(first.status).toBe(201);
    expect(again).toMatchObject({ status: 200, body: { bookingId: (first.body as { bookingId: string }).bookingId } });
  });

  it("no-show is only allowed once the booking has started, toggles both ways, and only for the host's own booking", async () => {
    const { store, host, booking } = await setup();
    const before = new Date(booking.startAt.getTime() - MIN);
    const after = new Date(booking.startAt.getTime() + MIN);
    await expect(store.setNoShow(host.id, booking.id, true, before)).rejects.toBeInstanceOf(NotFoundError);
    await expect(store.setNoShow("someone-else", booking.id, true, after)).rejects.toBeInstanceOf(NotFoundError);
    expect((await store.setNoShow(host.id, booking.id, true, after)).invitee.noShowAt).toEqual(after);
    expect((await store.setNoShow(host.id, booking.id, false, after)).invitee.noShowAt).toBeNull();
  });
});
