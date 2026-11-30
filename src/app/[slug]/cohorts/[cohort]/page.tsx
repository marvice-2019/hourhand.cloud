import Link from "next/link";
import { notFound } from "next/navigation";
import { BookingFooter } from "@/components/BookingFooter";
import { JoinCohort } from "@/components/JoinCohort";
import { Card } from "@/components/ui/Card";
import { focusRing } from "@/components/ui/focus";
import { authEnabled } from "@/lib/auth/auth";
import { publicCohort } from "@/lib/cohorts/cohorts";
import { getPool } from "@/lib/data/pg-store";
import { formatDate, formatTime, zoneName } from "@/lib/format";
import { formatAmount } from "@/lib/money";

export const dynamic = "force-dynamic";

/** One cohort (B31): its dates, seats and price, with the form to join. */
export default async function CohortPage({ params }: { params: Promise<{ slug: string; cohort: string }> }) {
  const { slug, cohort } = await params;
  const found = authEnabled() ? await publicCohort(getPool(process.env.DATABASE_URL as string), slug, cohort, new Date()) : null;
  if (!found) notFound();
  const { host, cohort: c } = found;
  const price = c.priceMinor > 0 ? formatAmount(c.priceMinor, "INR") : null;
  const tz = host.timezone;
  return (
    <main className="mx-auto max-w-(--hh-booking-max) px-4 py-10">
      <p className="text-sm font-semibold text-text-muted"><Link href={`/${host.slug}`} className={`underline ${focusRing}`}>{host.name}</Link></p>
      <h1 className="font-display text-xl text-text">{c.title}</h1>
      <p className="mt-1 text-text-muted">
        {price ?? "Free"} · {c.sessions.length} {c.sessions.length === 1 ? "live session" : "live sessions"} of {c.durationMinutes} minutes
      </p>
      {c.description && <p className="mt-3 whitespace-pre-line text-text">{c.description}</p>}
      <Card className="mt-4">
        <h2 className="font-semibold text-text">Dates ({zoneName(tz)})</h2>
        <ol className="mt-2 grid gap-1 text-text">
          {c.sessions.map((s) => (
            <li key={s.toISOString()}>{formatDate(s, tz)}, {formatTime(s, tz)}</li>
          ))}
        </ol>
        <p className="mt-2 text-sm text-text-muted">One place covers every session. Your private page shows the dates in your own time zone.</p>
      </Card>
      {c.seatsLeft > 0
        ? <>
            <p className="mt-4 text-text">{c.seatsLeft === 1 ? "1 seat left." : `${c.seatsLeft} seats left.`}</p>
            <JoinCohort slug={host.slug} cohort={c.slug} hostName={host.name} title={c.title} price={price} />
          </>
        : <p className="mt-4 text-text" role="status">Every seat is taken. Seats held by unfinished payments free up within 30 minutes, so check back soon.</p>}
      <BookingFooter hostId={host.id} />
    </main>
  );
}
