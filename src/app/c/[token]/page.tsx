import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { focusRing } from "@/components/ui/focus";
import { authEnabled } from "@/lib/auth/auth";
import { enrolmentByToken, type EnrolmentStatus } from "@/lib/cohorts/cohorts";
import { getPool } from "@/lib/data/pg-store";
import { formatDate, formatTime, zoneName } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

const STATUS: Record<EnrolmentStatus, string> = {
  pending: "Waiting for your payment. If you paid, this page updates within a minute or two.",
  paid: "You're in.",
  failed: "The payment didn't go through, and nothing was charged.",
  refund_pending: "Refunded: your payment is on its way back.",
  refunded: "Refunded in full. Banks usually take 5 to 7 working days.",
};

/** The guest's private page for their cohort place (B31), from the link in their receipt. */
export default async function CohortPlacePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const e = authEnabled() ? await enrolmentByToken(getPool(process.env.DATABASE_URL as string), token) : null;
  if (!e) notFound();
  const now = new Date().getTime();
  const button = `inline-block rounded-md bg-accent px-4 py-2 font-semibold text-on-accent ${focusRing}`;
  const ends = (s: Date) => s.getTime() + e.durationMinutes * 60_000;
  return (
    <main className="mx-auto max-w-(--hh-booking-max) px-4 py-10">
      <p className="text-sm font-semibold text-text-muted">{e.hostName}</p>
      <h1 className="font-display text-xl text-text">{e.cohortTitle}</h1>
      <p role="status" className="mt-2 text-text">
        {STATUS[e.status]}
        {e.refundReason === "full" && (e.status === "refund_pending" || e.status === "refunded") && " The last seat went before your payment came through, so none of it was kept."}
      </p>
      {e.status === "paid" && (
        <Card className="mt-4 grid gap-3">
          {e.joinUrl && <p><a href={e.joinUrl} rel="noopener noreferrer nofollow" className={button}>Join the live session</a></p>}
          {e.communityUrl && <p><a href={e.communityUrl} rel="noopener noreferrer nofollow" className={`text-accent underline ${focusRing}`}>Open the group</a></p>}
          <p className="text-sm text-text-muted">The same join link works for every session. You get a reminder by email a day before each one.</p>
        </Card>
      )}
      <Card className="mt-4">
        <h2 className="font-semibold text-text">Dates ({zoneName(e.timezone)})</h2>
        <ol className="mt-2 grid gap-1 text-text">
          {e.sessions.map((s) => (
            <li key={s.toISOString()} className={ends(s) < now ? "text-text-muted line-through" : undefined}>
              {formatDate(s, e.timezone)}, {formatTime(s, e.timezone)} to {formatTime(new Date(ends(s)), e.timezone)}
            </li>
          ))}
        </ol>
      </Card>
      <p className="mt-6 text-sm text-text-muted">Keep this link private: anyone with it can join the sessions.</p>
    </main>
  );
}
