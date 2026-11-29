// B27: a guest who started paying for a booking but didn't finish (the UPI app timed out, the card was declined, the tab
// closed) loses the time when the hold lapses, and nobody tells them. When the host switches this on, the guest gets one
// email in the language they booked in, with a link back to that event's booking page.
//
// Sent at most once per guest and host a week, never when the guest has booked with the host again since, never when a
// late payment landed (that one is being refunded and its own email says so), and only while the event type is bookable.
import type pg from "pg";
import { isLocale } from "./i18n/guest";
import { hostDisplayName } from "./display-name";
import { renderCheckoutNudgeMail, type RenderedMail } from "./mail/templates";

type Db = Pick<pg.Pool, "query">;

export const CHECKOUT_NUDGE_KIND = "checkout_nudge_guest" as const;
const MINUTE = 60_000;
/** Past the reconciler's 30-minute late-payment window, so a payment that did land has been found first. */
export const NUDGE_AFTER_MS = 35 * MINUTE;
/** Older lapsed holds are left alone: a day later the nudge would be a surprise rather than a help. */
export const NUDGE_WITHIN_MS = 24 * 60 * MINUTE;
export const NUDGE_EVERY_MS = 7 * 24 * 60 * MINUTE;

/** Queues the follow-up for every lapsed paid hold that qualifies. Returns how many were queued. */
export async function queueCheckoutNudges(db: Db, now: Date): Promise<number> {
  const { rows } = await db.query(
    `insert into notifications (booking_id, user_id, channel, kind, recipient, send_at, dedupe_key)
     select distinct on (b.host_id, lower(i.email::text)) b.id, b.host_id, 'email', $5, i.email::text, $1, 'checkout-nudge:' || b.id
     from bookings b
       join invitees i on i.booking_id = b.id
       join users u on u.id = b.host_id
       join event_types e on e.id = b.event_type_id
     where b.status = 'cancelled' and b.cancelled_by = 'system' and b.cancel_reason = 'Payment not completed'
       and b.cancelled_at <= $1::timestamptz - $2 * interval '1 millisecond'
       and b.cancelled_at > $1::timestamptz - $3 * interval '1 millisecond'
       and u.checkout_nudge and u.deleted_at is null and u.slug is not null and e.active and e.kind <> 'one_off'
       -- The booking that carried the payment (a weekly series pays on its first week only).
       and exists (select 1 from payments p where p.booking_id = b.id)
       and not exists (select 1 from payments p where p.booking_id = b.id and p.status in ('paid', 'refund_pending', 'refunded'))
       and not exists (
         select 1 from bookings b2 join invitees i2 on i2.booking_id = b2.id
         where b2.host_id = b.host_id and lower(i2.email::text) = lower(i.email::text) and b2.created_at > b.created_at
           and b2.status in ('confirmed', 'pending_payment', 'pending_approval'))
       and not exists (
         select 1 from notifications n
         where n.kind = $5 and n.user_id = b.host_id and lower(n.recipient) = lower(i.email::text)
           -- send_at is the job's own clock (created_at is the database's), so the week is measured the same way.
           and n.send_at > $1::timestamptz - $4 * interval '1 millisecond')
     order by b.host_id, lower(i.email::text), b.cancelled_at desc
     on conflict (dedupe_key) do nothing
     returning id`,
    [now, NUDGE_AFTER_MS, NUDGE_WITHIN_MS, NUDGE_EVERY_MS, CHECKOUT_NUDGE_KIND]);
  return rows.length;
}

/** The email for one queued follow-up, checked again at send time. */
export async function checkoutNudgeMail(db: Db, bookingId: string | null, baseUrl: string): Promise<RenderedMail | { skip: string }> {
  if (!bookingId) return { skip: "booking no longer exists" };
  const { rows: [r] } = await db.query(
    `select i.name as guest_name, i.locale, e.name as event_name, e.slug as event_slug, e.active, u.name as host_name, u.email::text as host_email,
       u.slug as host_slug, u.deleted_at, u.checkout_nudge,
       exists (select 1 from bookings b2 join invitees i2 on i2.booking_id = b2.id
               where b2.host_id = b.host_id and lower(i2.email::text) = lower(i.email::text) and b2.created_at > b.created_at
                 and b2.status in ('confirmed', 'pending_payment', 'pending_approval')) as rebooked,
       exists (select 1 from payments p where p.booking_id = b.id and p.status in ('paid', 'refund_pending', 'refunded')) as paid_late
     from bookings b join invitees i on i.booking_id = b.id join event_types e on e.id = b.event_type_id join users u on u.id = b.host_id
     where b.id = $1`, [bookingId]);
  if (!r) return { skip: "booking no longer exists" };
  if (!r.checkout_nudge) return { skip: "host switched follow-ups off" };
  if (r.deleted_at || !r.host_slug || !r.active) return { skip: "event no longer bookable" };
  if (r.rebooked) return { skip: "guest booked again" };
  if (r.paid_late) return { skip: "payment landed late" };
  const locale = isLocale(r.locale) ? r.locale : "en";
  const lang = locale === "en" ? "" : `?lang=${locale}`;
  return renderCheckoutNudgeMail({
    locale, guestName: r.guest_name, hostName: hostDisplayName(r.host_name, r.host_email), hostEmail: r.host_email,
    eventName: r.event_name, url: `${baseUrl.replace(/\/+$/, "")}/${r.host_slug}/${r.event_slug}${lang}`,
  });
}

export async function checkoutNudgeOn(db: Db, hostId: string): Promise<boolean> {
  const { rows: [r] } = await db.query("select checkout_nudge from users where id = $1", [hostId]);
  return Boolean(r?.checkout_nudge);
}

export async function setCheckoutNudge(db: Db, hostId: string, on: boolean): Promise<void> {
  await db.query("update users set checkout_nudge = $2 where id = $1", [hostId, on]);
}
