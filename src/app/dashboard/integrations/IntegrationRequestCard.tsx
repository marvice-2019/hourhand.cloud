import type pg from "pg";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { focusRing } from "@/components/ui/focus";
import { Input, Label } from "@/components/ui/Input";
import type { HostKey } from "@/lib/i18n/host";
import { getHostI18n } from "@/lib/i18n/host/server";
import { LIMITS, listForHost, MAX_OPEN, type RequestStatus } from "@/lib/integration-requests/requests";
import { sendIntegrationRequest } from "./integration-request-actions";

const STATUS: Record<RequestStatus, HostKey> = {
  new: "intReq.sNew", quoted: "intReq.sQuoted", accepted: "intReq.sAccepted", declined: "intReq.sDeclined", done: "intReq.sDone",
};
const NOTICE: Record<string, { key: HostKey; ok: boolean }> = {
  sent: { key: "intReq.sent", ok: true },
  invalid: { key: "intReq.invalid", ok: false },
  too_many: { key: "intReq.tooMany", ok: false },
  demo: { key: "intReq.demo", ok: false },
};
const field = `mt-1 block w-full rounded-md border border-border-input bg-card px-3 py-2 text-base text-text ${focusRing}`;

/** B29: "Need a custom integration?" A paid service, quoted by Hourhand's team after review. Shows no price. */
export async function IntegrationRequestCard({ pool, hostId, email, timezone, notice, what }: { pool: pg.Pool | null; hostId: string; email: string; timezone: string; notice?: string; /** Prefilled from a coming-soon app's Ask button. */ what?: string }) {
  const { t, date } = await getHostI18n();
  const requests = pool ? await listForHost(pool, hostId) : [];
  const n = notice && Object.hasOwn(NOTICE, notice) ? NOTICE[notice] : null;

  return (
    <Card className="mt-6 max-w-2xl" id="custom">
      <h2 className="font-semibold text-text">{t("intReq.title")}</h2>
      <p className="mt-1 text-text-muted">{t("intReq.body")}</p>
      {n && <p role={n.ok ? "status" : "alert"} className={`mt-3 ${n.ok ? "text-success" : "text-danger"}`}>{t(n.key, { n: MAX_OPEN })}</p>}
      <form action={sendIntegrationRequest} className="mt-4 grid gap-3">
        <div><Label htmlFor="ir-what">{t("intReq.what")}</Label><Input id="ir-what" name="what" required maxLength={LIMITS.what} defaultValue={what} /></div>
        <div>
          <Label htmlFor="ir-details">{t("intReq.details")}</Label>
          <textarea id="ir-details" name="details" rows={4} required maxLength={LIMITS.details} className={field} />
        </div>
        <div><Label htmlFor="ir-contact">{t("intReq.contact")}</Label><Input id="ir-contact" name="contact" type="email" required maxLength={LIMITS.contact} defaultValue={email} autoComplete="email" /></div>
        <div><Label htmlFor="ir-phone">{t("intReq.phone")}</Label><Input id="ir-phone" name="phone" type="tel" maxLength={LIMITS.phone} autoComplete="tel" /></div>
        <div><Button type="submit">{t("intReq.send")}</Button></div>
      </form>
      {requests.length > 0 && (
        <>
          <h3 className="mt-6 font-semibold text-text">{t("intReq.yours")}</h3>
          <ul className="mt-2 grid gap-3">
            {requests.map((r) => (
              <li key={r.id} className="rounded-md border border-border p-3">
                <p className="text-text">{t("intReq.row", { what: r.what, date: date(r.createdAt, timezone), status: t(STATUS[r.status]) })}</p>
                {r.adminNote && <p className="mt-1 whitespace-pre-line text-sm text-text-muted">{t("intReq.note", { note: r.adminNote })}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
