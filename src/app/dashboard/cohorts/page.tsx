import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { focusRing } from "@/components/ui/focus";
import { Input, Label } from "@/components/ui/Input";
import { authEnabled } from "@/lib/auth/auth";
import { requireHost } from "@/lib/auth/session";
import { listCohorts, listEnrolments, MAX_COHORTS, MAX_SESSIONS, type Cohort, type Enrolment, type EnrolmentStatus } from "@/lib/cohorts/cohorts";
import { getPool } from "@/lib/data/pg-store";
import type { HostKey } from "@/lib/i18n/host";
import { getHostI18n } from "@/lib/i18n/host/server";
import { commissionRuleText, commissionSplitText } from "@/lib/payments/commission-copy";
import { hostPaymentSettings } from "@/lib/payments/platform";
import { refundEnrolmentAction, saveCohortAction } from "./actions";

export const dynamic = "force-dynamic";

const RESULTS: Record<string, [HostKey, boolean]> = {
  saved: ["cohorts.rSaved", true], refunding: ["cohorts.rRefunding", true],
  invalid_slug: ["cohorts.rSlug", false], invalid_title: ["cohorts.rTitle", false], invalid_description: ["cohorts.rDescription", false],
  invalid_price: ["cohorts.rPrice", false], invalid_seatLimit: ["cohorts.rSeats", false], invalid_duration: ["cohorts.rDuration", false],
  invalid_sessions: ["cohorts.rSessions", false], invalid_dates: ["cohorts.rDates", false], invalid_joinUrl: ["cohorts.rJoinUrl", false],
  invalid_communityUrl: ["cohorts.rCommunityUrl", false], invalid_active: ["cohorts.rActive", false], invalid_limit: ["cohorts.rLimit", false],
  invalid_id: ["cohorts.rNotFound", false], not_found: ["cohorts.rNotFound", false], not_refundable: ["cohorts.rNotRefundable", false],
  demo: ["cohorts.rDemo", false],
};

const STATUS: Record<EnrolmentStatus, HostKey> = {
  pending: "cohorts.sPending", paid: "cohorts.sPaid", failed: "cohorts.sFailed", refund_pending: "cohorts.sRefundPending", refunded: "cohorts.sRefunded",
};

const field = `mt-1 block w-full rounded-md border border-border-input bg-card px-3 py-2 text-base text-text ${focusRing}`;

/** A moment as the value of a datetime-local input in `tz`: "2026-12-07T18:30". */
function localValue(d: Date, tz: string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Cohorts (B31): the host's cohorts with their dates, and the people who joined them. */
export default async function CohortsPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const user = await requireHost();
  const { result } = await searchParams;
  const { t, date, time, money } = await getHostI18n();
  const pool = authEnabled() ? getPool(process.env.DATABASE_URL as string) : null;
  const now = new Date();
  const [cohorts, enrolments] = pool ? await Promise.all([listCohorts(pool, user.id, now), listEnrolments(pool, user.id)]) : [[] as Cohort[], [] as Enrolment[]];
  const message = result ? RESULTS[result] : undefined;
  const tz = user.timezone;
  // Paid places are split through Route (5 Dec 2026), so they need the host's linked Razorpay account.
  const canSellPaid = pool ? Boolean((await hostPaymentSettings(pool, user.id))?.routeAccount) : false;

  const form = (c: Cohort | null) => {
    const k = c?.id ?? "new";
    const rows = Math.min(MAX_SESSIONS, Math.max(6, (c?.sessions.length ?? 0) + 3));
    return (
      <form action={saveCohortAction} className="grid gap-4">
        {c && <input type="hidden" name="id" value={c.id} />}
        <div><Label htmlFor={`title-${k}`}>{t("cohorts.titleLabel")}</Label>
          <Input id={`title-${k}`} name="title" required maxLength={120} defaultValue={c?.title ?? ""} /></div>
        <div><Label htmlFor={`slug-${k}`}>{t("cohorts.slugLabel")}</Label>
          <Input id={`slug-${k}`} name="slug" required maxLength={60} pattern="[a-z0-9\-]+" defaultValue={c?.slug ?? ""} className="w-64" /></div>
        <div><Label htmlFor={`description-${k}`}>{t("cohorts.descriptionLabel")}</Label>
          <textarea id={`description-${k}`} name="description" maxLength={2000} rows={3} defaultValue={c?.description ?? ""} className={field} /></div>
        <div className="flex flex-wrap gap-4">
          <div><Label htmlFor={`price-${k}`}>{t("cohorts.price")}</Label>
            <Input id={`price-${k}`} name="price" inputMode="decimal" defaultValue={String((c?.priceMinor ?? 0) / 100)} className="w-40" aria-describedby={`price-help-${k}`} />
            <p id={`price-help-${k}`} className="mt-1 text-sm text-text-muted">
              {commissionRuleText(t, money)}{c && c.priceMinor > 0 ? ` ${commissionSplitText(t, money, c.priceMinor)}` : ""}{canSellPaid ? "" : ` ${t("products.noRoute")}`}
            </p></div>
          <div><Label htmlFor={`seats-${k}`}>{t("cohorts.seats")}</Label>
            <Input id={`seats-${k}`} name="seatLimit" type="number" min={1} max={500} required defaultValue={String(c?.seatLimit ?? 20)} className="w-28" /></div>
          <div><Label htmlFor={`duration-${k}`}>{t("cohorts.duration")}</Label>
            <Input id={`duration-${k}`} name="duration" type="number" min={15} max={480} step={5} required readOnly={c?.locked}
              defaultValue={String(c?.durationMinutes ?? 60)} className="w-28" /></div>
        </div>
        <fieldset className="grid gap-2">
          <legend className="text-sm font-medium text-text">{t("cohorts.sessions")}</legend>
          {c?.locked
            ? <>
                <p className="text-sm text-text-muted">{t("cohorts.sessionsLocked")}</p>
                <ol className="grid gap-1 text-text">
                  {c.sessions.map((s) => (
                    <li key={s.toISOString()}>
                      {date(s, tz)}, {time(s, tz)}
                      <input type="hidden" name="sessions" value={localValue(s, tz)} />
                    </li>
                  ))}
                </ol>
              </>
            : <>
                <p className="text-sm text-text-muted">{t("cohorts.sessionsHint", { zone: tz })}</p>
                {Array.from({ length: rows }, (_, i) => (
                  <Input key={i} id={`session-${k}-${i}`} aria-label={t("cohorts.sessionN", { n: i + 1 })} type="datetime-local" name="sessions"
                    defaultValue={c?.sessions[i] ? localValue(c.sessions[i], tz) : ""} className="max-w-64" />
                ))}
              </>}
        </fieldset>
        <div><Label htmlFor={`join-${k}`}>{t("cohorts.joinUrl")}</Label>
          <Input id={`join-${k}`} name="joinUrl" type="url" maxLength={500} defaultValue={c?.joinUrl ?? ""} />
          <p className="mt-1 text-sm text-text-muted">{t("cohorts.joinUrlHelp")}</p></div>
        <div><Label htmlFor={`community-${k}`}>{t("cohorts.communityUrl")}</Label>
          <Input id={`community-${k}`} name="communityUrl" type="url" maxLength={500} defaultValue={c?.communityUrl ?? ""} />
          <p className="mt-1 text-sm text-text-muted">{t("cohorts.communityUrlHelp")}</p></div>
        <label className="flex items-center gap-2 text-text">
          <input type="checkbox" name="active" defaultChecked={c?.active ?? false} className={focusRing} /> {t("cohorts.active")}
        </label>
        <div><Button type="submit" size="sm">{c ? t("cohorts.save") : t("cohorts.create")}</Button></div>
      </form>
    );
  };

  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-xl text-text">{t("cohorts.title")}</h1>
      <p className="mt-1 text-text-muted">{t("cohorts.intro")}</p>
      {message && <p role={message[1] ? "status" : "alert"} className={`mt-4 text-sm ${message[1] ? "text-success" : "text-danger"}`}>{t(message[0], { n: MAX_COHORTS })}</p>}

      <ul className="mt-6 grid gap-4">
        {cohorts.map((c) => (
          <li key={c.id} id={`c-${c.id}`}>
            <Card>
              <h2 className="mb-1 font-semibold text-text">{c.title}</h2>
              <p className="mb-1 text-sm text-text-muted">
                {c.active ? t("cohorts.live") : t("cohorts.off")} · {c.priceMinor > 0 ? money(c.priceMinor, "INR") : t("cohorts.free")} · {t("cohorts.seatsMeta", { paid: c.paidCount, limit: c.seatLimit })}
              </p>
              {c.active && (
                <p className="mb-3 text-sm">
                  <Link href={`/${user.slug}/cohorts/${c.slug}`} className={`text-accent underline ${focusRing}`}>{t("cohorts.pageUrl", { slug: user.slug, cohort: c.slug })}</Link>
                </p>
              )}
              {form(c)}
            </Card>
          </li>
        ))}
      </ul>

      {cohorts.length < MAX_COHORTS && (
        <Card className="mt-6">
          <h2 className="mb-3 font-semibold text-text">{t("cohorts.new")}</h2>
          {form(null)}
        </Card>
      )}

      <h2 id="enrolments" className="mt-8 font-semibold text-text">{t("cohorts.enrolments")}</h2>
      {enrolments.length === 0 && <p className="mt-2 text-text-muted">{t("cohorts.noEnrolments")}</p>}
      <ul className="mt-3 grid gap-3">
        {enrolments.map((e) => (
          <li key={e.id}>
            <Card>
              <p className="text-sm text-text-muted">{t("cohorts.enrolmentMeta", { name: e.guestName, email: e.guestEmail, date: date(e.createdAt, tz) })}</p>
              <p className="mt-1 text-text">{e.cohortTitle} · {e.priceMinor > 0 ? money(e.priceMinor, "INR") : t("cohorts.free")} · {t(STATUS[e.status])}</p>
              {e.status === "paid" && e.priceMinor > 0 && (
                <form action={refundEnrolmentAction} className="mt-2">
                  <input type="hidden" name="id" value={e.id} />
                  <Button type="submit" size="sm" variant="secondary">{t("cohorts.refund")}</Button>
                </form>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
