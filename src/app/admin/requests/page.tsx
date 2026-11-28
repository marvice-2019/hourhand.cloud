import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { focusRing } from "@/components/ui/focus";
import { requireStaff } from "@/lib/admin/session";
import { getPool } from "@/lib/data/pg-store";
import { formatDate } from "@/lib/format";
import { LIMITS, listAll, REQUEST_STATUSES } from "@/lib/integration-requests/requests";
import { updateRequestAction } from "./actions";

export const dynamic = "force-dynamic";

const STATUS_NAMES: Record<string, string> = { new: "New", quoted: "Quoted", accepted: "Accepted", declined: "Declined", done: "Done" };
const RESULTS: Record<string, [string, boolean]> = {
  saved: ["Saved. The host is emailed when the status changes.", true],
  invalid: ["Check the status and keep the note under 2,000 characters.", false],
  not_found: ["That request no longer exists.", false],
  not_allowed: ["Only a super admin can change requests.", false],
};
const field = `mt-1 block w-full rounded-md border border-border-input bg-card px-3 py-2 text-base text-text ${focusRing}`;

/** B29: hosts' custom integration requests. Paid work, quoted by the team; this page tracks where each one stands. */
export default async function AdminRequestsPage({ searchParams }: { searchParams: Promise<{ status?: string; result?: string }> }) {
  await requireStaff("manage_requests");
  const q = await searchParams;
  const requests = await listAll(getPool(process.env.DATABASE_URL as string), q.status);
  const message = q.result ? RESULTS[q.result] : undefined;
  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-xl text-text">Custom integration requests</h1>
      <p className="mt-2 text-text-muted">Hosts ask here for integrations Hourhand doesn&apos;t offer out of the box. It&apos;s paid work: review the request, send the host a quote, then move it on. Changing the status emails the host, with your note.</p>
      {message && <p role={message[1] ? "status" : "alert"} className={`mt-4 ${message[1] ? "text-success" : "text-danger"}`}>{message[0]}</p>}
      <nav aria-label="Filter by status" className="mt-4">
        <ul className="flex flex-wrap gap-1">
          {[undefined, ...REQUEST_STATUSES].map((s) => (
            <li key={s ?? "all"}>
              <Link href={s ? `/admin/requests?status=${s}` : "/admin/requests"} aria-current={q.status === s ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-md px-3 text-sm ${q.status === s ? "bg-surface text-text" : "text-text-muted hover:bg-surface"} ${focusRing}`}>
                {s ? STATUS_NAMES[s] : "All"}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {requests.length === 0 && <p className="mt-6 text-text-muted">No requests.</p>}
      <ul className="mt-6 grid gap-4">
        {requests.map((r) => (
          <li key={r.id}>
            <Card>
              <p className="font-semibold text-text">{r.what} <span className="ml-2 rounded-md bg-surface px-2 py-0.5 text-sm font-normal text-text-muted">{STATUS_NAMES[r.status]}</span></p>
              <p className="mt-1 text-sm text-text-muted">{r.hostName || r.hostEmail} ({r.hostEmail}) · {formatDate(r.createdAt, "Asia/Kolkata")}</p>
              <p className="mt-3 whitespace-pre-line text-text">{r.details}</p>
              <p className="mt-3 text-sm text-text-muted">Contact: {r.contact}{r.phone ? ` · ${r.phone}` : ""}</p>
              <form action={updateRequestAction} className="mt-4 grid gap-3 sm:grid-cols-[12rem_1fr] sm:items-end">
                <input type="hidden" name="id" value={r.id} />
                <div>
                  <label htmlFor={`status-${r.id}`} className="block text-sm font-semibold text-text">Status</label>
                  <select id={`status-${r.id}`} name="status" defaultValue={r.status} className={`${field} h-11`}>
                    {REQUEST_STATUSES.map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor={`note-${r.id}`} className="block text-sm font-semibold text-text">Note to the host</label>
                  <textarea id={`note-${r.id}`} name="note" rows={2} maxLength={LIMITS.note} defaultValue={r.adminNote ?? ""} className={field} />
                </div>
                <div className="sm:col-span-2"><Button type="submit" size="sm">Save</Button></div>
              </form>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
