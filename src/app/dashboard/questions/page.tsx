import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { focusRing } from "@/components/ui/focus";
import { Input, Label } from "@/components/ui/Input";
import { authEnabled } from "@/lib/auth/auth";
import { requireHost } from "@/lib/auth/session";
import { hostPlan } from "@/lib/billing/account";
import { getPool } from "@/lib/data/pg-store";
import type { HostKey } from "@/lib/i18n/host";
import { getHostI18n } from "@/lib/i18n/host/server";
import { filesForQuestions, type QuestionFile } from "@/lib/questions/files";
import { getOffer, listQuestions, MAX_ANSWER, type Question, type QuestionStatus } from "@/lib/questions/questions";
import { answerAction, declineAction, removeFileAction, saveOfferAction } from "./actions";

export const dynamic = "force-dynamic";

const RESULTS: Record<string, [HostKey, boolean]> = {
  saved: ["questions.rSaved", true], answered: ["questions.rAnswered", true], declined: ["questions.rDeclined", true],
  empty: ["questions.rEmpty", false], too_long: ["questions.rTooLong", false], not_open: ["questions.rNotOpen", false],
  not_found: ["questions.rNotFound", false], invalid_price: ["questions.rPrice", false], invalid_responseDays: ["questions.rResponseDays", false],
  invalid_intro: ["questions.rIntro", false], demo: ["questions.rDemo", false],
  bad_link: ["questions.rBadLink", false], file_saved: ["questions.rFileSaved", true], file_removed: ["questions.rFileRemoved", true],
  file_too_big: ["questions.rFileTooBig", false], file_bad_type: ["questions.rFileBadType", false], file_too_many: ["questions.rFileTooMany", false],
  file_host_full: ["questions.rFileHostFull", false], file_none: ["questions.rFileNone", false], file_closed: ["questions.rNotOpen", false],
  file_not_found: ["questions.rNotFound", false],
};

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

const STATUS: Record<QuestionStatus, HostKey> = {
  pending: "questions.sPending", open: "questions.sOpen", answered: "questions.sAnswered", declined: "questions.sDeclined",
  failed: "questions.sFailed", refund_pending: "questions.sRefundPending", refunded: "questions.sRefunded",
};
/** A question closed for missing its due date (B21) says so, whichever way it was closed. */
const EXPIRED: Partial<Record<QuestionStatus, HostKey>> = {
  declined: "questions.sExpired", refund_pending: "questions.sExpiredRefundPending", refunded: "questions.sExpiredRefunded",
};
const statusKey = (q: Question): HostKey => (q.expired && EXPIRED[q.status]) || STATUS[q.status];

/** Ask a question (B19): the host's offer, and the questions guests sent, to answer or decline. */
export default async function QuestionsPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const user = await requireHost();
  const { result } = await searchParams;
  const { t, date, money } = await getHostI18n();
  const pool = authEnabled() ? getPool(process.env.DATABASE_URL as string) : null;
  const [offer, questions, plan] = pool
    ? await Promise.all([getOffer(pool, user.id), listQuestions(pool, user.id), hostPlan(pool, user.id)])
    : [{ active: false, priceMinor: 0, currency: "INR" as const, responseDays: 3, intro: null }, [] as Question[], "free" as const];
  const files = pool ? await filesForQuestions(pool, user.id, questions.map((q) => q.id)) : new Map<string, QuestionFile[]>();
  const message = result ? RESULTS[result] : undefined;
  const tz = user.timezone;
  const open = questions.filter((q) => q.status === "open");
  /** One side's files on a question; the host's own can be taken off while the answer is unsent. */
  const fileList = (q: Question, side: "guest" | "host", heading: string) => {
    const list = (files.get(q.id) ?? []).filter((f) => f.side === side);
    if (!list.length) return null;
    return (
      <div className="mt-3">
        <p className="text-sm font-medium text-text">{heading}</p>
        <ul className="mt-1 grid gap-1">
          {list.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 text-sm">
              <a href={`/api/host-question-files/${q.id}/${f.id}`} className={`text-accent underline ${focusRing}`}>{f.filename}</a>
              <span className="text-text-muted">{kb(f.sizeBytes)}</span>
              {side === "host" && q.status === "open" && (
                <form action={removeFileAction}>
                  <input type="hidden" name="id" value={q.id} />
                  <input type="hidden" name="file" value={f.id} />
                  <Button type="submit" size="sm" variant="ghost" aria-label={`${t("questions.remove")}: ${f.filename}`}>{t("questions.remove")}</Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  };
  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-xl text-text">{t("questions.title")}</h1>
      <p className="mt-1 text-text-muted">{t("questions.intro")}</p>
      {message && <p role={message[1] ? "status" : "alert"} className={`mt-4 text-sm ${message[1] ? "text-success" : "text-danger"}`}>{t(message[0], { n: MAX_ANSWER })}</p>}

      <Card className="mt-6">
        <h2 className="mb-3 font-semibold text-text">{t("questions.offer")}</h2>
        <form action={saveOfferAction} className="grid gap-4">
          <label className="flex items-center gap-2 text-text">
            <input type="checkbox" name="active" defaultChecked={offer.active} className={focusRing} /> {t("questions.active")}
          </label>
          <div><Label htmlFor="price">{t("questions.price")}</Label>
            <Input id="price" name="price" inputMode="decimal" defaultValue={String(offer.priceMinor / 100)} className="w-40" /></div>
          <div><Label htmlFor="responseDays">{t("questions.responseDays")}</Label>
            <Input id="responseDays" name="responseDays" type="number" min={1} max={14} defaultValue={offer.responseDays} className="w-24" aria-describedby="responseDays-help" />
            <p id="responseDays-help" className="mt-1 text-sm text-text-muted">{t("questions.deadlineHelp")}</p></div>
          <div>
            <Label htmlFor="intro">{t("questions.introLabel")}</Label>
            <textarea id="intro" name="intro" maxLength={500} rows={3} defaultValue={offer.intro ?? ""}
              className={`mt-1 block w-full rounded-md border border-border-input bg-card px-3 py-2 text-base text-text ${focusRing}`} />
          </div>
          <div><Button type="submit" size="sm">{t("questions.save")}</Button></div>
        </form>
        {offer.active && (
          <p className="mt-4 text-text">{t("questions.yourPage")} <Link href={`/${user.slug}/ask`} className={`text-accent underline ${focusRing}`}>{t("questions.pageUrl", { slug: user.slug })}</Link></p>
        )}
        {offer.priceMinor > 0 && plan === "free" && (
          <p className="mt-3 text-sm text-danger">{t("questions.needsPlan")}</p>
        )}
      </Card>

      <h2 className="mt-8 font-semibold text-text">{open.length ? t("questions.waiting", { n: open.length }) : t("questions.list")}</h2>
      {questions.length === 0 && <p className="mt-2 text-text-muted">{t("questions.none")}</p>}
      <ul className="mt-3 grid gap-4">
        {questions.map((q) => (
          <li key={q.id} id={`q-${q.id}`}>
            <Card>
              <p className="text-sm text-text-muted">
                {t("questions.meta", { name: q.guestName, email: q.guestEmail, date: date(q.createdAt, tz) })} · {q.priceMinor > 0 ? t("questions.paid", { amount: money(q.priceMinor, "INR") }) : t("questions.free")}
              </p>
              <p className="mt-1 text-sm font-semibold text-text">{q.status === "open" && q.dueAt ? t("questions.by", { status: t(STATUS[q.status]), date: date(q.dueAt, tz) }) : t(statusKey(q))}</p>
              <p className="mt-2 whitespace-pre-line text-text">{q.question}</p>
              {fileList(q, "guest", t("questions.guestFiles", { name: q.guestName }))}
              {q.answer && <p className="mt-3 whitespace-pre-line border-l-2 border-border pl-3 text-text">{q.answer}</p>}
              {q.answerLink && <p className="mt-2 text-sm"><a href={q.answerLink} rel="noopener noreferrer" target="_blank" className={`text-accent underline ${focusRing}`}>{q.answerLink}</a></p>}
              {q.status !== "open" && fileList(q, "host", t("questions.answerFiles"))}
              {q.status === "open" && (
                <>
                  {fileList(q, "host", t("questions.answerFiles"))}
                  {(files.get(q.id) ?? []).filter((f) => f.side === "host").length < 3 && (
                    <form action={`/api/host-question-files/${q.id}`} method="post" encType="multipart/form-data" className="mt-3 grid gap-2">
                      <Label htmlFor={`file-${q.id}`}>{t("questions.fileLabel")}</Label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input id={`file-${q.id}`} name="file" type="file" required aria-describedby={`file-help-${q.id}`}
                          accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.pptx,.zip,.epub,.mp3,.txt,.csv" className={`text-sm text-text ${focusRing}`} />
                        <Button type="submit" size="sm" variant="secondary">{t("questions.attach")}</Button>
                      </div>
                      <p id={`file-help-${q.id}`} className="text-sm text-text-muted">{t("questions.filesHelp", { name: q.guestName })}</p>
                    </form>
                  )}
                  <form action={answerAction} className="mt-3 grid gap-2">
                    <input type="hidden" name="id" value={q.id} />
                    <Label htmlFor={`answer-${q.id}`}>{t("questions.answerLabel")}</Label>
                    <textarea id={`answer-${q.id}`} name="answer" maxLength={MAX_ANSWER} rows={5}
                      className={`block w-full rounded-md border border-border-input bg-card px-3 py-2 text-base text-text ${focusRing}`} />
                    <Label htmlFor={`link-${q.id}`}>{t("questions.linkLabel")}</Label>
                    <Input id={`link-${q.id}`} name="link" type="url" maxLength={500} placeholder="https://" aria-describedby={`link-help-${q.id}`} />
                    <p id={`link-help-${q.id}`} className="text-sm text-text-muted">{t("questions.linkHelp")}</p>
                    <div><Button type="submit" size="sm">{t("questions.send")}</Button></div>
                  </form>
                  <form action={declineAction} className="mt-2">
                    <input type="hidden" name="id" value={q.id} />
                    <Button type="submit" size="sm" variant="secondary">{q.priceMinor > 0 ? t("questions.declineRefund") : t("questions.decline")}</Button>
                  </form>
                </>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
