import type pg from "pg";
import { hostDisplayName } from "../display-name";
import type { CohortEmailKind, NotificationKind } from "../data/notifications";
import { renderCohortMail, type RenderedMail } from "../mail/templates";
import { HOLD_MINUTES } from "./cohorts";

export const isCohortKind = (kind: NotificationKind | string): kind is CohortEmailKind =>
  kind === "cohort_sale_host" || kind === "cohort_receipt_guest" || kind === "cohort_reminder_guest" || kind === "cohort_refund_guest";

const KEY = /^cohort:([0-9a-f-]{36}):(cohort_sale_host|cohort_receipt_guest|cohort_refund_guest|cohort_reminder_guest)(?::(\d{1,15}))?$/;

/** The states an enrolment must still be in for each email, so one for a state it has left is skipped. */
const WANT: Record<CohortEmailKind, string[]> = {
  cohort_sale_host: ["paid", "refund_pending", "refunded"],
  cohort_receipt_guest: ["paid"],
  cohort_reminder_guest: ["paid"],
  cohort_refund_guest: ["refund_pending", "refunded"],
};

/**
 * Cohorts (B31): a queued email, built from the enrolment and the cohort as they are now. A reminder is skipped when its
 * session is gone or has started, or the place was refunded meanwhile.
 */
export async function renderCohort(pool: Pick<pg.Pool, "query">, c: { dedupe_key: string }, baseUrl: string, now: Date): Promise<RenderedMail | { skip: string }> {
  const m = KEY.exec(c.dedupe_key);
  if (!m) return { skip: "not a cohort email" };
  const kind = m[2] as CohortEmailKind;
  const { rows: [e] } = await pool.query(
    `select e.guest_name, e.guest_email::text as guest_email, e.guest_timezone, e.price_minor, e.status, e.refund_reason, e.token,
       c.title, c.seat_limit, u.name as host_name, u.email::text as host_email, u.host_locale,
       array(select s.starts_at from cohort_sessions s where s.cohort_id = c.id order by s.starts_at) as sessions,
       (select count(*)::int from cohort_enrolments x where x.cohort_id = c.id and (x.status = 'paid'
          or (x.status = 'pending' and x.created_at > $2::timestamptz - ${HOLD_MINUTES} * interval '1 minute'))) as taken
     from cohort_enrolments e join cohorts c on c.id = e.cohort_id join users u on u.id = e.host_id where e.id = $1`, [m[1], now]);
  if (!e) return { skip: "enrolment not found" };
  if (!WANT[kind].includes(e.status)) return { skip: `enrolment is ${e.status}` };
  // A host refund tells the host nothing new; a refund for a full cohort never had a sale notice.
  if (kind === "cohort_sale_host" && e.refund_reason === "full") return { skip: "the cohort was full" };
  const sessions = ((e.sessions as Date[] | null) ?? []).map((d) => new Date(d));
  let sessionStart: Date | undefined;
  if (kind === "cohort_reminder_guest") {
    const at = Number(m[3]);
    sessionStart = sessions.find((s) => s.getTime() === at);
    if (!sessionStart) return { skip: "session no longer exists" };
    if (sessionStart <= now) return { skip: "session has started" };
  }
  return renderCohortMail(kind, {
    hostName: hostDisplayName(e.host_name, e.host_email), hostEmail: e.host_email, guestName: e.guest_name, guestEmail: e.guest_email, cohortTitle: e.title,
    priceMinor: e.price_minor, sessions, guestTimezone: e.guest_timezone, seatsLeft: Math.max(0, e.seat_limit - e.taken),
    guestUrl: `${baseUrl}/c/${e.token}`, dashboardUrl: `${baseUrl}/dashboard/cohorts`, hostLocale: e.host_locale, sessionStart, refundReason: e.refund_reason ?? null,
  });
}
