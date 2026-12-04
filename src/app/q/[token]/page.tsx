import { notFound } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { focusRing } from "@/components/ui/focus";
import { authEnabled } from "@/lib/auth/auth";
import { getPool } from "@/lib/data/pg-store";
import { formatDate } from "@/lib/format";
import { formatAmount } from "@/lib/money";
import { filesByToken, MAX_FILES_PER_SIDE, type QuestionFile } from "@/lib/questions/files";
import { questionByToken, type QuestionStatus } from "@/lib/questions/questions";

export const dynamic = "force-dynamic";

const STATUS: Record<QuestionStatus, string> = {
  pending: "Waiting for your payment. If you paid, this page updates within a minute or two.",
  open: "Sent. You'll get the answer by email.",
  answered: "Answered.",
  declined: "Declined: they can't answer this one.",
  failed: "Not sent: the payment didn't go through, and nothing was charged.",
  refund_pending: "Declined: your payment is being refunded in full.",
  refunded: "Declined: your payment was refunded in full. Banks usually take 5 to 7 working days.",
};
/** A question closed because it wasn't answered by its due date (B21). */
const EXPIRED: Partial<Record<QuestionStatus, string>> = {
  declined: "Closed: it wasn't answered by the date promised.",
  refund_pending: "Closed: it wasn't answered by the date promised, so your payment is being refunded in full.",
  refunded: "Closed: it wasn't answered by the date promised, so your payment was refunded in full. Banks usually take 5 to 7 working days.",
};

/** What happened to a file the guest just attached (B32). */
const FILE_RESULTS: Record<string, [string, boolean]> = {
  saved: ["File attached.", true],
  too_big: ["That file is over 5 MB.", false],
  bad_type: ["That kind of file can't be attached. Use PDF, images, Word, Excel, PowerPoint, ZIP, EPUB, MP3, text or CSV.", false],
  too_many: [`You can attach up to ${MAX_FILES_PER_SIDE} files.`, false],
  host_full: ["This person can't take more files right now. Add a link to the file in a new question, or email them.", false],
  closed: ["Files can only be added while the question waits for an answer.", false],
  no_file: ["Pick a file first.", false],
  upload_failed: ["One of your files didn't attach. Add it again below.", false],
};

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** The guest's private page for their question (B19), from the link in their emails. */
export default async function QuestionPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ result?: string }> }) {
  const { token } = await params;
  const { result } = await searchParams;
  const pool = authEnabled() ? getPool(process.env.DATABASE_URL as string) : null;
  const q = pool ? await questionByToken(pool, token) : null;
  if (!q || !pool) notFound();
  const files = await filesByToken(pool, token);
  const mine = files.filter((f) => f.side === "guest"), theirs = files.filter((f) => f.side === "host");
  const canAttach = (q.status === "pending" || q.status === "open") && mine.length < MAX_FILES_PER_SIDE;
  const message = result ? FILE_RESULTS[result] : undefined;
  const list = (items: QuestionFile[]) => (
    <ul className="mt-2 grid gap-1">
      {items.map((f) => (
        <li key={f.id} className="text-sm">
          <a href={`/api/question-files/${token}/${f.id}`} className={`text-accent underline ${focusRing}`}>{f.filename}</a>
          <span className="text-text-muted"> · {size(f.sizeBytes)}</span>
        </li>
      ))}
    </ul>
  );
  const tz = "Asia/Kolkata";
  return (
    <main className="mx-auto max-w-(--hh-booking-max) px-4 py-10">
      <p className="text-sm font-semibold text-text-muted">{q.hostName}</p>
      <h1 className="font-display text-xl text-text">Your question</h1>
      <p role="status" className="mt-2 text-text">{(q.expired && EXPIRED[q.status]) || STATUS[q.status]}</p>
      {q.status === "open" && q.dueAt && <p className="mt-1 text-text-muted">{q.hostName} aims to answer by {formatDate(q.dueAt, tz)}. If it isn&apos;t answered within a day after that, it&apos;s closed{q.priceMinor > 0 ? " and your payment is refunded in full" : ""}.</p>}
      <Card className="mt-4">
        <p className="text-sm text-text-muted">Asked {formatDate(q.createdAt, tz)}{q.priceMinor > 0 ? ` · ${formatAmount(q.priceMinor, "INR")}` : ""}</p>
        <p className="mt-2 whitespace-pre-line text-text">{q.question}</p>
        <div id="files">
          {mine.length > 0 && <><p className="mt-3 text-sm font-medium text-text">Your files</p>{list(mine)}</>}
          {message && <p role={message[1] ? "status" : "alert"} className={`mt-3 text-sm ${message[1] ? "text-success" : "text-danger"}`}>{message[0]}</p>}
          {canAttach && (
            <form action={`/api/question-files/${token}`} method="post" encType="multipart/form-data" className="mt-3 grid gap-2">
              <label htmlFor="file" className="text-sm font-medium text-text">Add a file for {q.hostName}</label>
              <div className="flex flex-wrap items-center gap-2">
                <input id="file" name="file" type="file" required aria-describedby="file-help"
                  accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.pptx,.zip,.epub,.mp3,.txt,.csv" className={`text-sm text-text ${focusRing}`} />
                <Button type="submit" size="sm" variant="secondary">Attach</Button>
              </div>
              <p id="file-help" className="text-sm text-text-muted">Up to {MAX_FILES_PER_SIDE} files, 5 MB each: a CV, a screenshot, a document. Only you and {q.hostName} can open them.</p>
            </form>
          )}
        </div>
      </Card>
      {q.status === "answered" && (
        <Card className="mt-4">
          <h2 className="font-semibold text-text">{q.hostName}&apos;s answer</h2>
          {q.answer && <p className="mt-2 whitespace-pre-line text-text">{q.answer}</p>}
          {q.answerLink && (
            <p className="mt-2"><a href={q.answerLink} rel="noopener noreferrer nofollow" target="_blank" className={`text-accent underline ${focusRing}`}>Open the link {q.hostName} sent</a></p>
          )}
          {theirs.length > 0 && <><p className="mt-3 text-sm font-medium text-text">Files</p>{list(theirs)}</>}
          {q.answeredAt && <p className="mt-2 text-sm text-text-muted">Answered {formatDate(q.answeredAt, tz)}</p>}
        </Card>
      )}
      <p className="mt-6 text-sm text-text-muted">Keep this link private: anyone with it can read your question and the answer, and open the files.</p>
    </main>
  );
}
