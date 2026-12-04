import type pg from "pg";
import type { ClinicMailKind } from "../clinic/mail";
import { waNumber } from "../whatsapp";
import { whatsappConfig } from "../whatsapp-cloud";
import { queueFollowUp } from "../follow-ups/follow-ups";
import { ZOOM_READY_SQL } from "../zoom/sql";
import { smsConfig } from "../sms/config";
import { smsRecipient } from "../sms/outbox";
import { normaliseReminderMinutes } from "../reminders";
import { queueBookingWebhooks } from "../webhooks/webhooks";
import { pushConfig } from "../push/push";

// Queueing booking emails. These run inside the same transaction as the booking change, so a booking and its emails
// commit together or not at all (the outbox pattern). The job runner (src/lib/jobs) sends the due rows.

/** Emails about one booking. */
export type BookingEmailKind =
  | "booked_guest" | "booked_host" | "reminder_guest"
  | "cancelled_guest" | "cancelled_host" | "rescheduled_guest" | "rescheduled_host" | "late_host"
  // B9: a request waiting on the host, and how it ended if the host didn't approve it.
  | "requested_guest" | "requested_host" | "declined_guest" | "lapsed_guest"
  // B10: the host asked the guest to pick a new time (queued by the store's askToReschedule).
  | "reschedule_request_guest";
/** Writes to the host's calendar (channel 'calendar'). */
export type CalendarJobKind = "calendar_create" | "calendar_move" | "calendar_delete";
/** Writes to the host's Zoom (channel 'video'): a meeting per booking, moved on reschedule, deleted on cancel. */
export type VideoJobKind = "zoom_create" | "zoom_move" | "zoom_delete";
/** A session package was paid: the buyer gets their booking link, the host hears about the sale. */
export type PackageEmailKind = "package_guest" | "package_host";
/** A GST invoice or credit note, emailed to the guest with a link to view and print it. */
export type InvoiceEmailKind = "invoice_guest";
/** A membership's sign-up, renewals, failed payments and end, to the client and the host. */
export type MembershipEmailKind = "membership_guest" | "membership_host";
/** Last month's earnings, to the host on the 1st. */
export type EarningsEmailKind = "earnings_host";
export type NotificationKind = BookingEmailKind | CalendarJobKind | VideoJobKind | PackageEmailKind | InvoiceEmailKind | EarningsEmailKind | "waitlist_guest" | "seat_invite" | ClinicMailKind | "calendar_alert_host" | "zoom_alert_host" | "renewal_reminder_host" | PollEmailKind | "follow_up_guest" | "data_request_host" | MembershipEmailKind | "referral_reward_host" | QuestionEmailKind | ProductEmailKind | CohortEmailKind
  /** B22: a super admin approved, declined, suspended or reactivated the host's account. */
  | "account_review_host"
  /** B27: one email to a guest whose payment for a booking didn't finish. */
  | "checkout_nudge_guest"
  /** B29: a host's custom integration request, to each super admin; its status change, to the host. */
  | "integration_request_admin" | "integration_request_host";
/** Ask a question (B19): the host hears about a new one, the guest gets the answer or the news it was declined. */
export type QuestionEmailKind = "question_host" | "question_answer_guest" | "question_declined_guest"
  /** B21: the host's reminder a day before a question is due, and both sides' note that it was closed for missing it. */
  | "question_due_host" | "question_expired_guest" | "question_expired_host";
/** Digital products (B20): the host hears about a sale, the buyer gets a receipt with their link, or a refund notice. */
export type ProductEmailKind = "product_sale_host" | "product_receipt_buyer" | "product_refund_buyer";
/** Cohorts (B31): the host hears about a new place; the guest gets a receipt, a reminder a day before each session, or a refund notice. */
export type CohortEmailKind = "cohort_sale_host" | "cohort_receipt_guest" | "cohort_reminder_guest" | "cohort_refund_guest";
/** Meeting polls: an invitee's link to change their answers, and the host's nudge to pick a time once voting closes. */
export type PollEmailKind = "poll_voter_link" | "poll_host_closed";

// Guest reminders: the event type's reminder times (src/lib/reminders.ts; a day and an hour before unless the host
// changed them). A reminder whose time has already passed at booking is not queued. WhatsApp (or SMS) gets only one,
// at the earliest of them (a day ahead by default): each message is paid for, and the email reminders still go.

type Db = Pick<pg.PoolClient, "query">;
type Event = "booked" | "rescheduled" | "cancelled" | RequestEvent;
/** B9: a request came in, or ended without the host's approval (declined, or not answered in time). */
type RequestEvent = "requested" | "declined" | "lapsed" | "withdrawn";

const MIN = 60_000;

/**
 * Queues the emails for one booking change. `notifyHost: false` is for a host closing their own account: their guests
 * hear about it, the host does not get one email per booking. `confirm: false` queues a booking's reminders and
 * calendar write but not its confirmations. Each row has a dedupe key, so queueing twice sends once. The guest's
 * confirmation, day-ahead reminder and change notices also go on WhatsApp when they ticked it for their phone, haven't
 * replied STOP, and WhatsApp is set up here (`whatsapp`) or the host sends from their own number (B36); which number it
 * goes from, and whether the host's plan covers it, is decided when it sends.
 * The same messages go by SMS instead when the guest ticked "text me" for an Indian mobile and SMS is set up (`sms`),
 * but never on both channels: WhatsApp wins, and src/lib/sms falls back to a text if the WhatsApp message can't go.
 * The host's own emails also go as phone alerts when phone alerts are set up here (`push`) and the host turned them on
 * for at least one device (src/lib/push).
 */
export async function queueBookingNotifications(
  db: Db, bookingId: string, event: Event, now: Date,
  { notifyHost = true, confirm = true, whatsapp = whatsappConfig() !== null, sms = smsConfig() !== null, push = pushConfig() !== null } = {},
): Promise<void> {
  const { rows } = await db.query(
    `select b.host_id, b.start_at, (select e.reminder_minutes from event_types e where e.id = b.event_type_id) as reminder_minutes, i.email as guest_email, i.guests::text[] as extra_guests, u.email as host_email,
       i.phone as guest_phone, i.whatsapp_opt_in_at is not null as whatsapp_opt_in, i.sms_opt_in_at is not null as sms_opt_in,
       (select c.id from calendars c join calendar_connections cc on cc.id = c.connection_id
        where c.user_id = b.host_id and c.is_add_to and cc.status <> 'disconnected' and octet_length(cc.credentials_encrypted) > 0) as add_to_calendar,
       exists (select 1 from calendar_connections cc where cc.user_id = b.host_id) as has_calendar,
       exists (select 1 from push_subscriptions ps where ps.user_id = b.host_id) as host_push,
       -- B36: the host sends booking messages from their own WhatsApp number, so WhatsApp works here without Hourhand's.
       exists (select 1 from wa_marketing_accounts wa where wa.host_id = b.host_id and wa.bookings_enabled) as host_wa,
       b.external_event_id, b.location_kind, b.zoom_meeting_id,
       ${ZOOM_READY_SQL("b.host_id")} as zoom_ready,
       (select p.zoom_meeting_id from bookings p where p.id = b.rescheduled_from_id) as previous_zoom_meeting_id,
       -- Another live seat of the same group class: the class keeps one calendar event between all its seats.
       (select o.id from bookings o where b.class_key is not null and o.class_key = b.class_key and o.id <> b.id
          and (o.status = 'confirmed' or (o.status in ('pending_payment', 'pending_approval') and o.hold_expires_at > now()))
        order by (o.external_event_id is not null) desc, o.created_at limit 1) as class_mate
     from bookings b join invitees i on i.booking_id = b.id join users u on u.id = b.host_id where b.id = $1`, [bookingId]);
  const b = rows[0];
  if (!b) return;
  const start = new Date(b.start_at);
  const queued: { kind: NotificationKind; channel: "email" | "calendar" | "whatsapp" | "sms" | "video" | "push"; to: string; sendAt: Date; key: string }[] = [];
  const phone = (whatsapp || b.host_wa) && b.whatsapp_opt_in ? waNumber(b.guest_phone) : null;
  const optedOut = phone !== null && (await db.query("select 1 from whatsapp_opt_outs where phone = $1", [phone])).rowCount! > 0;
  const textTo = phone && !optedOut ? null : await smsRecipient(db, b.guest_phone, b.sms_opt_in, sms);
  const toWhatsApp = (kind: BookingEmailKind, sendAt: Date, suffix = "") => {
    if (phone && !optedOut) queued.push({ kind, channel: "whatsapp", to: phone, sendAt, key: `booking:${bookingId}:wa:${kind}${suffix}` });
    else if (textTo) queued.push({ kind, channel: "sms", to: textTo, sendAt, key: `booking:${bookingId}:sms:${kind}${suffix}` });
  };
  const now_ = (kind: BookingEmailKind, to: string) => queued.push({ kind, channel: "email", to, sendAt: now, key: `booking:${bookingId}:${kind}` });
  // A host email also goes as a phone alert. The worker finds the host's devices when it sends.
  const toHost = (kind: "booked_host" | "rescheduled_host" | "cancelled_host" | "requested_host") => {
    now_(kind, b.host_email);
    if (push && b.host_push) queued.push({ kind, channel: "push", to: b.host_id, sendAt: now, key: `booking:${bookingId}:push:${kind}` });
  };
  // Extra guests get each guest email too, under their own keys (the worker leaves out the manage link for them).
  const extras: string[] = b.extra_guests ?? [];
  const toGuests = (kind: BookingEmailKind, sendAt: Date, key: string) => {
    // A phone booking without an email has an address on the reserved .invalid domain (RFC 2606): nothing to send.
    if (!/\.invalid$/i.test(b.guest_email)) queued.push({ kind, channel: "email", to: b.guest_email, sendAt, key });
    for (const g of extras) queued.push({ kind, channel: "email", to: g, sendAt, key: `${key}:to:${g.toLowerCase()}` });
  };
  // Calendar jobs name the target calendar; a delete finds the event's own calendar from the booking when it runs.
  const calendarJob = (kind: CalendarJobKind, calendarId: string) =>
    queued.push({ kind, channel: "calendar", to: calendarId, sendAt: now, key: `booking:${bookingId}:${kind}` });
  // Zoom jobs work on the booking itself; the host's own Zoom is found when the job runs.
  const videoJob = (kind: VideoJobKind) => queued.push({ kind, channel: "video", to: "zoom", sendAt: now, key: `booking:${bookingId}:${kind}` });
  const isZoom = b.location_kind === "zoom";

  if (event === "requested" || event === "declined" || event === "lapsed" || event === "withdrawn") {
    // A request (B9) was never a booking: no calendar event, Zoom meeting, reminder or webhook exists for it yet, and
    // only email carries its news (WhatsApp templates and texts are for bookings).
    // Only the guest who asked hears about it; anyone they added hears once it's a booking.
    // A guest who withdrew needs no email about it; the host hears it as a cancellation.
    const kind = event === "requested" ? "requested_guest" : event === "declined" ? "declined_guest" : event === "lapsed" ? "lapsed_guest" : null;
    if (event === "withdrawn") toHost("cancelled_host");
    if (kind && !/\.invalid$/i.test(b.guest_email)) queued.push({ kind, channel: "email", to: b.guest_email, sendAt: now, key: `booking:${bookingId}:${kind}` });
    if (event === "requested") toHost("requested_host");
    else {
      await db.query(
        `update notifications set status = 'skipped', last_error = 'request ended', updated_at = $2
         where booking_id = $1 and status = 'queued' and kind in ('requested_guest', 'requested_host')`, [bookingId, now]);
    }
    for (const q of queued) {
      await db.query(
        `insert into notifications (booking_id, user_id, channel, kind, recipient, send_at, dedupe_key)
         values ($1, $2, $7, $3, $4, $5, $6) on conflict (dedupe_key) do nothing`,
        [bookingId, b.host_id, q.kind, q.to, q.sendAt, q.key, q.channel]);
    }
    return;
  }

  if (event === "cancelled") {
    // `confirm: false`: a later week cancelled along with an earlier one, whose email lists it.
    if (confirm) toGuests("cancelled_guest", now, `booking:${bookingId}:cancelled_guest`);
    if (confirm) toWhatsApp("cancelled_guest", now);
    if (confirm && notifyHost) toHost("cancelled_host");
    await db.query(
      `update notifications set status = 'skipped', last_error = 'booking cancelled', updated_at = $2
       where booking_id = $1 and status = 'queued' and kind not in ('cancelled_guest', 'cancelled_host')
         and not (channel in ('calendar', 'video') and locked_until > $2)`, [bookingId, now]); // a running calendar or Zoom write finishes; the delete waits for it
    // The meeting goes once no live booking uses it (seats of a class share one); the job checks that when it runs.
    if (isZoom || b.zoom_meeting_id) videoJob("zoom_delete");
    if (b.class_mate) {
      // The class goes on: its calendar event stays, now on a remaining seat (or is written for it, if this seat's
      // event was never written).
      if (b.external_event_id) {
        await db.query(
          `update bookings m set external_event_id = s.external_event_id, external_calendar_id = s.external_calendar_id, join_url = coalesce(m.join_url, s.join_url), updated_at = $3
           from bookings s where m.id = $1 and s.id = $2 and m.external_event_id is null`, [b.class_mate, bookingId, now]);
      } else if (b.add_to_calendar) {
        await db.query(
          `insert into notifications (booking_id, user_id, channel, kind, recipient, send_at, dedupe_key)
           values ($1, $2, 'calendar', 'calendar_create', $3, $4, $5) on conflict (dedupe_key) do nothing`,
          [b.class_mate, b.host_id, b.add_to_calendar, now, `booking:${b.class_mate}:calendar_create`]);
      }
    } else if (b.has_calendar) calendarJob("calendar_delete", "event");
  } else {
    // `confirm: false` is a later week of a series: the first week's confirmation already lists it.
    if (confirm) { const k = event === "booked" ? "booked_guest" : "rescheduled_guest"; toGuests(k, now, `booking:${bookingId}:${k}`); toWhatsApp(k, now); }
    if (confirm && notifyHost) toHost(event === "booked" ? "booked_host" : "rescheduled_host");
    if (event === "booked" && b.add_to_calendar && !b.class_mate) calendarJob("calendar_create", b.add_to_calendar);
    // A move updates the old booking's event wherever it is; with no old event it creates one in the add-to calendar.
    if (event === "rescheduled" && (b.add_to_calendar || b.has_calendar)) calendarJob("calendar_move", b.add_to_calendar ?? "event");
    // Every Zoom booking gets a meeting from the host's own Zoom. Seats of one class end up sharing the first one made.
    if (event === "booked" && isZoom && b.zoom_ready) videoJob("zoom_create");
    // A move keeps the old booking's meeting (moved to the new time), or makes one if it had none.
    if (event === "rescheduled" && ((isZoom && b.zoom_ready) || b.previous_zoom_meeting_id)) videoJob("zoom_move");
    const reminders = normaliseReminderMinutes(b.reminder_minutes);
    for (const offset of reminders) {
      const sendAt = new Date(start.getTime() - offset * MIN);
      if (sendAt > now) toGuests("reminder_guest", sendAt, `booking:${bookingId}:reminder_guest:${offset}`);
    }
    if (reminders.length) {
      const waReminderAt = new Date(start.getTime() - reminders[0] * MIN);
      if (waReminderAt > now) toWhatsApp("reminder_guest", waReminderAt, `:${reminders[0]}`);
    }
    // The after-session follow-up, when the event type has one switched on (src/lib/follow-ups).
    await queueFollowUp(db, bookingId);
  }

  // The host's own webhooks (n8n, Zapier, a CRM), in this same transaction.
  await queueBookingWebhooks(db, bookingId, event, now);
  for (const q of queued) {
    await db.query(
      `insert into notifications (booking_id, user_id, channel, kind, recipient, send_at, dedupe_key)
       values ($1, $2, $7, $3, $4, $5, $6) on conflict (dedupe_key) do nothing`,
      [bookingId, b.host_id, q.kind, q.to, q.sendAt, q.key, q.channel]);
  }
}
