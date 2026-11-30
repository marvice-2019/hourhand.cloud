"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./ui/Button";
import { Input, Label } from "./ui/Input";
import { focusRing } from "./ui/focus";
import { payWithRazorpay, type CheckoutPayment } from "./razorpay-checkout";

const MAX = 2000;
// B32: the same limits the server keeps, checked here first so a guest isn't charged and then told a file was refused.
const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const TYPES = ["pdf", "png", "jpg", "jpeg", "docx", "xlsx", "pptx", "zip", "epub", "mp3", "txt", "csv"];

function fileProblem(files: File[]): string | null {
  if (files.length > MAX_FILES) return `Attach up to ${MAX_FILES} files.`;
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) return `${f.name} is over 5 MB.`;
    if (!TYPES.includes(f.name.toLowerCase().split(".").pop() ?? "")) return `${f.name} can't be attached. Use PDF, images, Word, Excel, PowerPoint, ZIP, EPUB, MP3, text or CSV.`;
  }
  return null;
}

/** Attaches the files to the new question; returns how many didn't make it (they can be added again on the question page). */
async function uploadFiles(token: string, files: File[]): Promise<number> {
  let failed = 0;
  for (const file of files) {
    const body = new FormData();
    body.append("file", file);
    const res = await fetch(`/api/question-files/${encodeURIComponent(token)}`, { method: "POST", headers: { accept: "application/json" }, body }).catch(() => null);
    if (!res?.ok) failed += 1;
  }
  return failed;
}

/** Ask a host a question (B19): the question, then Razorpay Checkout when they charge, then the guest's own page. */
export function AskQuestion({ slug, hostName, price }: { slug: string; hostName: string; price: string | null }) {
  const router = useRouter();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [length, setLength] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  // A second press after closing Checkout returns the same question: its files are already there.
  const uploaded = useRef<{ token: string; failed: number } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const guest = { name: String(data.get("name") ?? ""), email: String(data.get("email") ?? "") };
    const files = data.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    const problem = fileProblem(files);
    if (problem) { setErrors({ files: problem }); return; }
    setBusy(true); setErrors({}); setMessage(null);
    try {
      const res = await fetch(`/api/questions/${encodeURIComponent(slug)}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...guest, question: String(data.get("question") ?? ""), idempotencyKey }),
      });
      const body = await res.json();
      if (res.status === 400) { setErrors(body.fields ?? {}); return; }
      if (res.status === 409) { setMessage(`${hostName} isn't taking payments online right now. Contact them directly.`); return; }
      if (res.status === 429) { setMessage("Too many tries from here. Try again later."); return; }
      if (!res.ok) { setMessage("Something went wrong and nothing was charged. Try again."); return; }
      // Files go up before payment, so the host sees them with the question. One that fails can be added on the question page.
      let done = uploaded.current;
      if (!done || done.token !== body.token) {
        done = { token: body.token, failed: files.length ? await uploadFiles(body.token, files) : 0 };
        uploaded.current = done;
      }
      const failed = done.failed;
      const page = `/q/${body.token}${failed ? "?result=upload_failed#files" : ""}`;
      if (!body.payment) { router.push(page); return; }
      const result = await payWithRazorpay(body.payment as CheckoutPayment, { name: hostName, description: "Your question", prefill: guest });
      if (!result) { setMessage("You haven't paid yet, so your question isn't sent. Press the button again when you're ready."); return; }
      // The server checks the payment with Razorpay; if this call is lost, it still confirms within a minute.
      await fetch("/api/questions/pay", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: body.token, paymentId: result.razorpay_payment_id, signature: result.razorpay_signature }),
      }).catch(() => undefined);
      router.push(page);
    } catch {
      setMessage("Something went wrong and nothing was charged. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-6 grid max-w-md gap-4">
      <div><Label htmlFor="name">Your name</Label><Input id="name" name="name" autoComplete="name" required maxLength={100} error={errors.name} /></div>
      <div><Label htmlFor="email">Email (your answer comes here)</Label><Input id="email" name="email" type="email" autoComplete="email" required error={errors.email} /></div>
      <div>
        <Label htmlFor="question">Your question</Label>
        <textarea id="question" name="question" required maxLength={MAX} rows={7} onChange={(e) => setLength(e.target.value.length)}
          aria-invalid={errors.question ? true : undefined} aria-describedby="question-count"
          className={`mt-1 block w-full rounded-md border bg-card px-3 py-2 text-base text-text ${errors.question ? "border-danger" : "border-border-input"} ${focusRing}`} />
        <p id="question-count" className="mt-1 text-sm text-text-muted">{length} / {MAX}</p>
        {errors.question && <p className="text-sm text-danger">{errors.question}</p>}
      </div>
      <div>
        <Label htmlFor="files">Files (optional)</Label>
        <input id="files" name="files" type="file" multiple accept={TYPES.map((t) => `.${t}`).join(",")} aria-describedby="files-help"
          aria-invalid={errors.files ? true : undefined} className={`mt-1 block text-sm text-text ${focusRing}`} />
        <p id="files-help" className="mt-1 text-sm text-text-muted">Up to {MAX_FILES} files, 5 MB each, such as a CV or a screenshot. Only you and {hostName} can open them.</p>
        {errors.files && <p className="text-sm text-danger" role="alert">{errors.files}</p>}
      </div>
      {message && <p className="text-danger" role="alert">{message}</p>}
      <Button type="submit" loading={busy}>{busy ? "Sending…" : price ? `Pay ${price} and send` : "Send question"}</Button>
      {price && <p className="text-sm text-text-muted">Pay by UPI, card or netbanking. If {hostName} can&apos;t answer, you get your money back in full.</p>}
    </form>
  );
}
