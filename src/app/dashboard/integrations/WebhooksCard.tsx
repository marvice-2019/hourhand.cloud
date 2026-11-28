import type pg from "pg";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Label } from "@/components/ui/Input";
import type { HostKey } from "@/lib/i18n/host";
import { getHostI18n } from "@/lib/i18n/host/server";
import type { Plan } from "@/lib/billing/plans";
import { endpointKey, listEndpoints, MAX_ENDPOINTS, MAX_HEADERS, WEBHOOK_EVENTS, type WebhookEvent } from "@/lib/webhooks/webhooks";
import { addWebhook, deleteWebhook, pingWebhook, setWebhookHeaders } from "./webhook-actions";

const EVENT_LABEL: Record<WebhookEvent, HostKey> = {
  "booking.created": "integrations.whEventCreated",
  "booking.cancelled": "integrations.whEventCancelled",
  "booking.rescheduled": "integrations.whEventRescheduled",
  "question.received": "integrations.whEventQuestion",
  "question.answered": "integrations.whEventAnswered",
  "product.sold": "integrations.whEventProductSold",
};
const NOTICE: Record<string, { key: HostKey; ok: boolean }> = {
  added: { key: "integrations.whAdded", ok: true },
  deleted: { key: "integrations.whDeleted", ok: true },
  ping: { key: "integrations.whPingQueued", ok: true },
  not_https: { key: "integrations.whNotHttps", ok: false },
  bad_url: { key: "integrations.whBadUrl", ok: false },
  private_address: { key: "integrations.whPrivate", ok: false },
  no_events: { key: "integrations.whNoEvents", ok: false },
  too_many: { key: "integrations.whTooMany", ok: false },
  hdr_saved: { key: "byo.hdrSaved", ok: true },
  hdr_bad_name: { key: "byo.hdrBadName", ok: false },
  hdr_reserved: { key: "byo.hdrReserved", ok: false },
  hdr_bad_value: { key: "byo.hdrBadValue", ok: false },
  hdr_too_many: { key: "byo.hdrTooMany", ok: false },
  hdr_duplicate: { key: "byo.hdrDuplicate", ok: false },
  hdr_plan: { key: "byo.hdrPlan", ok: false },
};

/** Webhooks: the host sends bookings, questions and product sales to their own n8n, Zapier, Make or CRM. */
export async function WebhooksCard({ pool, hostId, plan, notice }: { pool: pg.Pool | null; hostId: string; plan: Plan | null; notice?: string }) {
  const { t } = await getHostI18n();
  const ready = pool !== null && Boolean(process.env.TOKEN_ENCRYPTION_KEY);
  const endpoints = ready ? await listEndpoints(pool, hostId) : [];
  const keys = ready ? await Promise.all(endpoints.map((e) => endpointKey(pool, hostId, e.id))) : [];
  const n = notice && Object.hasOwn(NOTICE, notice) ? NOTICE[notice] : null;

  return (
    <Card className="mt-6 max-w-2xl" id="webhooks">
      <h2 className="font-semibold text-text">{t("integrations.whTitle")}</h2>
      <p className="mt-1 text-text-muted">{t("integrations.whBody")}</p>
      {n && <p role={n.ok ? "status" : "alert"} className={`mt-3 ${n.ok ? "text-success" : "text-danger"}`}>{t(n.key, { n: notice === "hdr_too_many" ? MAX_HEADERS : MAX_ENDPOINTS })}</p>}
      {!ready ? (
        <p className="mt-4 text-sm text-text-muted">{t("integrations.whNotSetUp")}</p>
      ) : (
        <>
          {endpoints.length > 0 && (
            <ul className="mt-4 grid gap-4">
              {endpoints.map((e, i) => (
                <li key={e.id} className="rounded-md border border-border p-3">
                  <p className="break-all font-semibold text-text">{e.url}</p>
                  <p className="mt-1 text-sm text-text-muted">{e.events.map((ev) => t(EVENT_LABEL[ev])).join(", ")}</p>
                  <p className="mt-1 text-sm text-text-muted">
                    {e.lastDeliveryAt === null ? t("integrations.whNeverSent")
                      : e.lastError === null ? t("integrations.whLastOk", { status: String(e.lastStatus ?? "") })
                      : t("integrations.whLastFailed", { error: e.lastError })}
                  </p>
                  <details className="mt-2 text-sm">
                    <summary className="min-h-11 cursor-pointer font-semibold text-accent">{t("integrations.whShowKey")}</summary>
                    <code className="mt-1 block break-all rounded bg-surface px-2 py-1 text-text">{keys[i]}</code>
                    <p className="mt-1 text-text-muted">{t("integrations.whKeyHint")}</p>
                  </details>
                  <details className="mt-2 text-sm">
                    <summary className="min-h-11 cursor-pointer font-semibold text-accent">{t("byo.hdrSummary", { n: e.headerNames.length })}</summary>
                    {e.headerNames.length > 0 && <p className="mt-1 break-all text-text">{t("byo.hdrSet", { names: e.headerNames.join(", ") })}</p>}
                    {plan !== null && plan !== "free" ? (
                      <form action={setWebhookHeaders} className="mt-2 grid gap-2">
                        <input type="hidden" name="id" value={e.id} />
                        <p className="text-text-muted">{t("byo.hdrHelp")}</p>
                        {Array.from({ length: MAX_HEADERS }, (_, h) => (
                          <div key={h} className="grid gap-2 sm:grid-cols-2">
                            <div><Label htmlFor={`h${h + 1}name-${e.id}`}>{t("byo.hdrName", { n: h + 1 })}</Label><Input id={`h${h + 1}name-${e.id}`} name={`h${h + 1}name`} maxLength={64} autoComplete="off" defaultValue={e.headerNames[h] ?? ""} /></div>
                            <div><Label htmlFor={`h${h + 1}value-${e.id}`}>{t("byo.hdrValue", { n: h + 1 })}</Label><Input id={`h${h + 1}value-${e.id}`} name={`h${h + 1}value`} type="password" maxLength={1000} autoComplete="off" /></div>
                          </div>
                        ))}
                        <div><Button type="submit" variant="secondary">{t("byo.hdrSave")}</Button></div>
                      </form>
                    ) : <p className="mt-1 text-text-muted">{t("byo.hdrPlan")}</p>}
                  </details>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <form action={pingWebhook}><input type="hidden" name="id" value={e.id} /><Button type="submit" variant="secondary">{t("integrations.whTest")}</Button></form>
                    <form action={deleteWebhook}><input type="hidden" name="id" value={e.id} /><Button type="submit" variant="secondary">{t("integrations.whRemove")}</Button></form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {endpoints.length < MAX_ENDPOINTS && (
            <form action={addWebhook} className="mt-4 grid gap-3">
              <div>
                <Label htmlFor="wh-url">{t("integrations.whUrl")}</Label>
                <Input id="wh-url" name="url" type="url" required inputMode="url" autoComplete="off" />
              </div>
              <fieldset>
                <legend className="text-sm font-semibold text-text">{t("integrations.whEvents")}</legend>
                {WEBHOOK_EVENTS.map((ev) => (
                  <label key={ev} className="flex min-h-11 items-center gap-3 text-text">
                    <input type="checkbox" name={ev} defaultChecked className="size-5 shrink-0" />
                    {t(EVENT_LABEL[ev])}
                  </label>
                ))}
              </fieldset>
              <div><Button type="submit">{t("integrations.whAdd")}</Button></div>
            </form>
          )}
        </>
      )}
    </Card>
  );
}
