import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { focusRing } from "@/components/ui/focus";
import { Input, Label } from "@/components/ui/Input";
import { authEnabled, resolveBaseUrl } from "@/lib/auth/auth";
import { requireHost } from "@/lib/auth/session";
import { tokenKey } from "@/lib/crypto/seal";
import { getPool } from "@/lib/data/pg-store";
import type { HostKey } from "@/lib/i18n/host";
import { getHostI18n } from "@/lib/i18n/host/server";
import {
  contactCounts, DAILY_CAP, freeSendLink, getAccount, listCampaigns, listLiveContacts, listTemplates, MAX_IMPORT_LINES, termsAccepted,
  type CampaignRow, type MarketingAccount, type MarketingTemplate,
} from "@/lib/wa-marketing/marketing";
import { bookingSettings, BOOKING_LANGUAGES, checkBookingTemplates, TEMPLATE_GUIDE, type BookingSettings, type TemplateCheck, type TemplateState } from "@/lib/wa-marketing/bookings";
import { acceptTermsAction, bookingsAction, connectAction, disconnectAction, importAction, sendAction } from "./actions";

export const dynamic = "force-dynamic";

const RESULTS: Record<string, [HostKey, boolean]> = {
  connected: ["campaigns.rConnected", true], disconnected: ["campaigns.rDisconnected", true], imported: ["campaigns.imported", true],
  started: ["campaigns.rStarted", true], meta: ["campaigns.rMeta", false], invalid: ["campaigns.rInvalid", false],
  consent: ["campaigns.rConsent", false], empty: ["campaigns.rEmpty", false], tooMany: ["campaigns.rTooMany", false],
  full: ["campaigns.rFull", false], params: ["campaigns.rParams", false], noContacts: ["campaigns.rNoContacts", false],
  terms: ["campaigns.rTerms", false], termsAccepted: ["campaigns.rTermsAccepted", true], notConnected: ["campaigns.rNotConnected", false], template: ["campaigns.rTemplate", false],
  demo: ["campaigns.rDemo", false],
  bookingsOn: ["campaigns.rBookingsOn", true], bookingsOff: ["campaigns.rBookingsOff", true], bookingsNotReady: ["campaigns.rBookingsNotReady", false],
};
const T_STATE: Record<TemplateState, [HostKey, string]> = {
  ok: ["campaigns.tOk", "text-success"], missing: ["campaigns.tMissing", "text-text-muted"], pending: ["campaigns.tPending", "text-text-muted"], wrong_shape: ["campaigns.tWrong", "text-danger"],
};
const LANG: Record<(typeof BOOKING_LANGUAGES)[number], HostKey> = { en: "campaigns.langEn", hi: "campaigns.langHi" };
const STATUS: Record<string, HostKey> = { sending: "campaigns.sSending", done: "campaigns.sDone", cancelled: "campaigns.sCancelled" };
const PAGE = 50;
const field = `mt-1 block w-full rounded-md border border-border-input bg-card px-3 py-2 text-base text-text ${focusRing}`;

type Query = { result?: string; n?: string; added?: string; already?: string; invalid?: string; t?: string; free?: string; from?: string };

/** WhatsApp campaigns (B27): the host's own Cloud API number, their opt-in list, campaigns, and the free send-by-hand links. */
export default async function WhatsAppPage({ searchParams }: { searchParams: Promise<Query> }) {
  const user = await requireHost();
  const q = await searchParams;
  const { t, date } = await getHostI18n();
  const pool = authEnabled() ? getPool(process.env.DATABASE_URL as string) : null;
  const baseUrl = (resolveBaseUrl() ?? "https://hourhand.cloud").replace(/\/+$/, "");
  const allowed = pool ? await termsAccepted(pool, user.id) : false;
  const [account, counts, campaigns] = pool
    ? await Promise.all([getAccount(pool, user.id), contactCounts(pool, user.id), listCampaigns(pool, user.id)])
    : [null as MarketingAccount | null, { live: 0, optedOut: 0 }, [] as CampaignRow[]];
  let templates: MarketingTemplate[] | null = [];
  if (pool && account && allowed) templates = await listTemplates(pool, tokenKey(), user.id).catch(() => null);
  // B36: where the host's three booking templates stand with Meta, and whether booking messages go from their number.
  let bookingCheck: TemplateCheck | null = null;
  let bookings: BookingSettings | null = null;
  if (pool && account && allowed) {
    [bookingCheck, bookings] = await Promise.all([checkBookingTemplates(pool, tokenKey(), user.id).catch(() => null), bookingSettings(pool, user.id)]);
  }
  const chosen = templates?.find((x) => `${x.name}:${x.language}` === q.t) ?? null;
  const freeMessage = (q.free ?? "").slice(0, 1000);
  const from = Math.max(0, Number(q.from) || 0);
  const free = pool && allowed && freeMessage ? await listLiveContacts(pool, user.id, PAGE, from) : [];
  const message = q.result ? RESULTS[q.result] : undefined;

  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-xl text-text">{t("campaigns.title")}</h1>
      <p className="mt-1 text-text-muted">{t("campaigns.intro")}</p>
      {message && (
        <p role={message[1] ? "status" : "alert"} className={`mt-4 text-sm ${message[1] ? "text-success" : "text-danger"}`}>
          {t(message[0], { n: q.n ?? 0, added: q.added ?? 0, already: q.already ?? 0, invalid: q.invalid ?? 0 })}
        </p>
      )}
      {!allowed && (
        <Card className="mt-6">
          <h2 id="terms" className="mb-1 font-semibold text-text">{t("campaigns.termsHeading")}</h2>
          <p className="text-text">{t("campaigns.termsBody")}</p>
          <p className="mt-2 text-sm text-text-muted">{t("campaigns.termsRules")}</p>
          <form action={acceptTermsAction} className="mt-4 grid gap-3">
            <label className="flex items-start gap-2 text-text">
              <input type="checkbox" name="agree" required className={`mt-1 ${focusRing}`} /> {t("campaigns.termsCheck")}
            </label>
            <div><Button type="submit" size="sm">{t("campaigns.termsAccept")}</Button></div>
          </form>
        </Card>
      )}

      {allowed && (<>
      <p className="mt-4 text-sm text-text-muted">{t("campaigns.termsReminder")}</p>
      <Card className="mt-6">
        <h2 id="list" className="mb-1 font-semibold text-text">{t("campaigns.listHeading")}</h2>
        <p className="text-sm text-text-muted">{t("campaigns.listCount", { live: counts.live, out: counts.optedOut })}</p>
        <form action={importAction} className="mt-4 grid gap-3">
          <div>
            <Label htmlFor="lines">{t("campaigns.importLabel")}</Label>
            <textarea id="lines" name="lines" rows={4} required placeholder={t("campaigns.importPlaceholder")} className={field} aria-describedby="lines-max" />
            <p id="lines-max" className="mt-1 text-sm text-text-muted">{MAX_IMPORT_LINES.toLocaleString("en-IN")}</p>
          </div>
          <label className="flex items-start gap-2 text-text">
            <input type="checkbox" name="consent" required className={`mt-1 ${focusRing}`} /> {t("campaigns.consent")}
          </label>
          <div><Button type="submit" size="sm">{t("campaigns.import")}</Button></div>
        </form>
      </Card>

      <Card className="mt-6">
        <h2 id="free" className="mb-1 font-semibold text-text">{t("campaigns.freeHeading")}</h2>
        <p className="text-sm text-text-muted">{t("campaigns.freeHelp")}</p>
        <form method="get" action="/dashboard/whatsapp#free" className="mt-4 grid gap-3">
          <div>
            <Label htmlFor="free-message">{t("campaigns.freeMessage")}</Label>
            <textarea id="free-message" name="free" rows={3} maxLength={1000} required defaultValue={freeMessage} className={field} aria-describedby="free-help" />
            <p id="free-help" className="mt-1 text-sm text-text-muted">{t("campaigns.paramHelp")}</p>
          </div>
          <div><Button type="submit" size="sm" variant="secondary">{t("campaigns.freeShow")}</Button></div>
        </form>
        {freeMessage && free.length === 0 && <p className="mt-4 text-text-muted">{t("campaigns.freeNone")}</p>}
        {free.length > 0 && (
          <ul className="mt-4 divide-y divide-border">
            {free.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <span className="text-text">{c.name ?? `+${c.phone}`}</span>
                <a href={freeSendLink(c, freeMessage, baseUrl)} target="_blank" rel="noopener noreferrer" className={`text-accent underline ${focusRing}`}>{t("campaigns.freeSend")}</a>
              </li>
            ))}
          </ul>
        )}
        {free.length === PAGE && (
          <p className="mt-3"><Link href={`/dashboard/whatsapp?${new URLSearchParams({ free: freeMessage, from: String(from + PAGE) })}#free`} className={`text-accent underline ${focusRing}`}>{t("campaigns.freeMore", { n: PAGE })}</Link></p>
        )}
      </Card>
      </>)}

      {allowed && (
        <Card className="mt-6">
          <h2 id="number" className="mb-1 font-semibold text-text">{t("campaigns.connectHeading")}</h2>
          {account ? (
            <>
              <p className="text-text">{t("campaigns.connected", { number: account.displayNumber ?? account.phoneNumberId, name: account.verifiedName ?? "" })}</p>
              <h3 className="mt-4 font-semibold text-text">{t("campaigns.webhookHeading")}</h3>
              <p className="text-sm text-text-muted">{t("campaigns.webhookHelp")}</p>
              <dl className="mt-2 grid gap-1 text-sm">
                <dt className="text-text-muted">{t("campaigns.callbackUrl")}</dt>
                {/* i18n-ignore: a URL, not copy */}
                <dd className="break-all font-mono text-text">{`${baseUrl}/api/whatsapp/marketing/${account.webhookToken}`}</dd>
                <dt className="text-text-muted">{t("campaigns.verifyToken")}</dt>
                <dd className="break-all font-mono text-text">{account.verifyToken}</dd>
              </dl>
              <form action={disconnectAction} className="mt-4"><Button type="submit" size="sm" variant="secondary">{t("campaigns.disconnect")}</Button></form>
            </>
          ) : (
            <>
              <p className="text-sm text-text-muted">{t("campaigns.connectHelp")}</p>
              <form action={connectAction} className="mt-4 grid gap-3">
                <div><Label htmlFor="wabaId">{t("campaigns.wabaId")}</Label><Input id="wabaId" name="wabaId" inputMode="numeric" required /></div>
                <div><Label htmlFor="phoneNumberId">{t("campaigns.phoneNumberId")}</Label><Input id="phoneNumberId" name="phoneNumberId" inputMode="numeric" required /></div>
                <div><Label htmlFor="accessToken">{t("campaigns.accessToken")}</Label><Input id="accessToken" name="accessToken" type="password" autoComplete="off" required /></div>
                <div><Label htmlFor="appSecret">{t("campaigns.appSecret")}</Label><Input id="appSecret" name="appSecret" type="password" autoComplete="off" required /></div>
                <div><Button type="submit" size="sm">{t("campaigns.connect")}</Button></div>
              </form>
            </>
          )}
        </Card>
      )}

      {allowed && account && (
        <Card className="mt-6">
          <h2 id="bookings" className="mb-1 font-semibold text-text">{t("campaigns.bookingsHeading")}</h2>
          <p className="text-sm text-text-muted">{t("campaigns.bookingsHelp", { cap: DAILY_CAP })}</p>
          <p className={`mt-3 ${bookings?.enabled ? "text-success" : "text-text"}`}>{t(bookings?.enabled ? "campaigns.bookingsOn" : "campaigns.bookingsOff")}</p>
          <p className="mt-3 text-sm text-text">{t("campaigns.bookingsSteps")}</p>
          {bookingCheck === null && <p className="mt-3 text-danger">{t("campaigns.tCheckFailed")}</p>}
          <ul className="mt-3 grid gap-3">
            {TEMPLATE_GUIDE.map((g) => (
              <li key={g.name} className="rounded-md border border-border p-3">
                <p className="font-mono font-semibold text-text">{g.name}</p>
                {BOOKING_LANGUAGES.map((lang) => (
                  <div key={lang} className="mt-2">
                    <p className="text-sm text-text">
                      {t(LANG[lang])}
                      {bookingCheck && <span className={`ms-2 ${T_STATE[bookingCheck[g.name][lang]][1]}`}>{t(T_STATE[bookingCheck[g.name][lang]][0])}</span>}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm text-text-muted">{g[lang].body}</p>
                    <p className="mt-1 text-sm text-text-muted">{t("campaigns.bookingsButtonLabel")}: {g[lang].button}</p>
                  </div>
                ))}
              </li>
            ))}
          </ul>
          <dl className="mt-3 grid gap-1 text-sm">
            <dt className="text-text-muted">{t("campaigns.bookingsButtonUrl")}</dt>
            {/* i18n-ignore: a URL, not copy */}
            <dd className="break-all font-mono text-text">{`${baseUrl}/b/{{1}}`}</dd>
          </dl>
          <div className="mt-4 flex flex-wrap gap-3">
            <form action={bookingsAction}><input type="hidden" name="on" value="1" /><Button type="submit" size="sm">{t(bookings?.enabled ? "campaigns.bookingsRecheck" : "campaigns.bookingsTurnOn")}</Button></form>
            {bookings?.enabled && <form action={bookingsAction}><input type="hidden" name="on" value="0" /><Button type="submit" size="sm" variant="secondary">{t("campaigns.bookingsTurnOff")}</Button></form>}
          </div>
        </Card>
      )}

      {allowed && account && (
        <Card className="mt-6">
          <h2 id="new" className="mb-1 font-semibold text-text">{t("campaigns.newHeading")}</h2>
          <p className="text-sm text-text-muted">{t("campaigns.templatesHelp")}</p>
          {templates === null && <p className="mt-3 text-danger">{t("campaigns.templatesFailed")}</p>}
          {templates?.length === 0 && <p className="mt-3 text-text-muted">{t("campaigns.noTemplates")}</p>}
          {templates && templates.length > 0 && !chosen && (
            <ul className="mt-3 grid gap-3">
              {templates.map((x) => (
                <li key={`${x.name}:${x.language}`} className="rounded-md border border-border p-3">
                  <p className="font-semibold text-text">{x.name} · {x.language}</p>
                  <p className="mt-1 whitespace-pre-line text-sm text-text">{x.body}</p>
                  <Link href={`/dashboard/whatsapp?t=${encodeURIComponent(`${x.name}:${x.language}`)}#new`} className={`mt-2 inline-block text-accent underline ${focusRing}`}>{t("campaigns.useTemplate")}</Link>
                </li>
              ))}
            </ul>
          )}
          {chosen && (
            <form action={sendAction} className="mt-3 grid gap-3">
              <input type="hidden" name="template" value={chosen.name} />
              <input type="hidden" name="language" value={chosen.language} />
              <p className="whitespace-pre-line rounded-md border border-border p-3 text-sm text-text">{chosen.body}</p>
              {Array.from({ length: chosen.params }, (_, i) => (
                <div key={i}><Label htmlFor={`p${i + 1}`}>{t("campaigns.param", { n: i + 1 })}</Label><Input id={`p${i + 1}`} name={`p${i + 1}`} maxLength={1000} required /></div>
              ))}
              {chosen.params > 0 && <p className="text-sm text-text-muted">{t("campaigns.paramHelp")}</p>}
              <p className="text-sm text-text-muted">{t("campaigns.sendNote", { cap: DAILY_CAP })}</p>
              <div><Button type="submit" size="sm" disabled={counts.live === 0}>{t("campaigns.send", { n: counts.live })}</Button></div>
            </form>
          )}
        </Card>
      )}

      <h2 id="campaigns" className="mt-8 font-semibold text-text">{t("campaigns.history")}</h2>
      {campaigns.length === 0 && <p className="mt-2 text-text-muted">{t("campaigns.none")}</p>}
      <ul className="mt-3 grid gap-3">
        {campaigns.map((c) => (
          <li key={c.id}>
            <Card>
              <p className="font-semibold text-text">{t("campaigns.row", { template: c.templateName, date: date(c.createdAt, user.timezone), status: t(STATUS[c.status] ?? "campaigns.sDone") })}</p>
              <p className="mt-1 text-sm text-text-muted">{t("campaigns.counts", c.counts)}</p>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
