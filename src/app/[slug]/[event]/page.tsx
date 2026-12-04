import type { Metadata } from "next";
import { BookingFooter } from "@/components/BookingFooter";
import Link from "next/link";
import { EmbedResize } from "@/components/EmbedResize";
import { notFound } from "next/navigation";
import { BookingFlow } from "@/components/BookingFlow";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { LOCATION_KEYS, resolveLocale, t } from "@/lib/i18n/guest";
import { ClockIcon, PinIcon } from "@/components/booking-icons";
import { formatAmount } from "@/lib/money";
import { durationChoices, guestDurations, lengthsLabel, priceRange } from "@/lib/durations";
import { authEnabled } from "@/lib/auth/auth";
import { store } from "@/lib/data";
import { getPool } from "@/lib/data/pg-store";
import { packagesForEventType } from "@/lib/packages/packages";
import { recordingForEvent } from "@/lib/products/products";
import { hostPlan } from "@/lib/billing/account";
import { whatsappOffered } from "@/lib/whatsapp-offer";
import { smsOffered } from "@/lib/sms/offer";
import { razorpayStatus } from "@/lib/payments/host-razorpay";
import { toIntakeQuestion } from "@/lib/intake/conditions";
import { paymentAccountFor } from "@/lib/clinic/payments";
import { countPageView } from "@/lib/analytics/page-view";
import { pagePricing } from "@/lib/offers/offers";
import { discountText } from "@/lib/offers/labels";
import { CampaignBanner } from "@/components/CampaignBanner";
import { rebookPrefill } from "@/lib/follow-ups/follow-ups";
import { linkKey } from "@/lib/follow-ups/tokens";
import { getHostContext } from "@/lib/auth/session";

export default async function PublicEventPage({ params, searchParams }: { params: Promise<{ slug: string; event: string }>; searchParams: Promise<{ at?: string; lang?: string; name?: string; email?: string; rebook?: string; onbehalf?: string } & Record<string, string | string[] | undefined>> }) {
  const { slug, event } = await params;
  const query = await searchParams;
  const { at, lang, name: prefillName, email: prefillEmail, rebook, onbehalf } = query;
  // ?name= and ?email= fill the form in, e.g. from a host's own site or CRM; the guest can still change them.
  let prefill = { name: typeof prefillName === "string" ? prefillName.slice(0, 100) : "", email: typeof prefillEmail === "string" ? prefillEmail.slice(0, 254) : "" };
  const found = await store.getPublicEventType(slug, event);
  if (!found) notFound();
  const { host, eventType } = found;
  // ?onbehalf=1 from the client file's "Book for them": only for someone signed in to this host's account (the owner or
  // their Duo second person). Anyone else gets the normal page. The booking API checks the session again. The host's own
  // visit isn't counted in their booking-page analytics.
  const onBehalf = onbehalf === "1" && (await getHostContext())?.host.id === host.id;
  const source = onBehalf ? undefined : await countPageView(host.id, eventType.id, query);
  // ?rebook= is a follow-up email's signed link: the guest's details come from their earlier booking with this host.
  // A link that doesn't check out just leaves the form as it is.
  if (typeof rebook === "string" && authEnabled()) {
    let key: Buffer | null = null;
    try { key = linkKey(); } catch { /* no signing key on this server */ }
    const fromBooking = key ? await rebookPrefill(getPool(process.env.DATABASE_URL as string), key, rebook, host.id, new Date()) : null;
    if (fromBooking) prefill = fromBooking;
  }
  const paidEvent = eventType.priceMinor !== null || eventType.depositMinor !== null;
  const locale = resolveLocale(lang, host.locale);
  const langQuery = typeof lang === "string" && lang === locale ? `?lang=${locale}` : "";
  const questions = (await store.listCustomQuestions(host.id, eventType.id))
    .sort((a, b) => a.position - b.position)
    // Consent questions are the client's to answer, so they aren't shown when the host books for them.
    .filter((q) => !onBehalf || q.kind !== "consent")
    .map(toIntakeQuestion);
  // Packages need Postgres, a paid plan and the host's Razorpay; offered only when a buyer could actually pay.
  const pool = authEnabled() ? getPool(process.env.DATABASE_URL as string) : null;
  const plan = pool ? await hostPlan(pool, host.id) : "free";
  const canSell = pool ? plan !== "free" && (await razorpayStatus(pool, await paymentAccountFor(pool, host.id))) !== null : false;
  const packages = pool && canSell ? await packagesForEventType(pool, host.id, eventType.id) : [];
  // B29: a recording of this event on sale, for guests who can't make it live (only once the product is live).
  const recording = pool ? await recordingForEvent(pool, host.slug, eventType.id) : null;
  // Offers on the price (never a deposit): today's campaign, a sliding scale, a code box, the first-session line.
  // Prices saved before the currency was recorded are rupees. pagePricing checks the plan; Razorpay or Stripe is the
  // booking route's business, so a Stripe host's offers show here too.
  const currency = eventType.currency ?? "INR";
  const money = (m: number) => formatAmount(m, currency);
  const pricing = pool && eventType.priceMinor !== null
    ? await pagePricing(pool, host.id, plan, { kind: "event_type", id: eventType.id, listMinor: eventType.priceMinor, currency }, new Date())
    : null;
  // Several lengths at different prices: the header shows the range, and each length carries today's campaign price
  // for it, so what the guest sees after picking a length is what they're charged.
  const lengthPrices = new Set(durationChoices(eventType).map((c) => c.priceMinor)).size > 1;
  const priceText = eventType.priceMinor === null ? null
    : pricing?.sliding ? `${money(pricing.sliding.minMinor)}–${money(pricing.sliding.maxMinor)}`
    : lengthPrices ? priceRange(eventType, money)
    : money(eventType.priceMinor);
  const choices = guestDurations(eventType, money);
  const durations = choices && pool && eventType.priceMinor !== null && !pricing?.sliding
    ? await Promise.all(choices.map(async (c) => ({
      ...c,
      campaignMinor: c.priceMinor === null ? null
        : (await pagePricing(pool, host.id, plan, { kind: "event_type", id: eventType.id, listMinor: c.priceMinor, currency }, new Date())).campaign?.chargeMinor ?? null,
    })))
    : choices;
  // Where the session happens, by kind only (the host's link, address or number is sent once booked).
  const places = [...new Set((await store.listEventLocations(host.id, eventType.id)).map((l) => t(locale, LOCATION_KEYS[l.kind])))].join(" · ");
  const initials = host.name.trim().split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0] ?? "").join("").toUpperCase();
  // The card's left panel: who, what, how long and where; then the smaller print. The booking flow adds the time zone between them.
  const info = (
    <>
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-accent text-sm font-semibold text-on-accent">{initials}</span>
        <Link href={`/${host.slug}${langQuery}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-accent underline">{host.name}</Link>
      </div>
      <h1 className="mt-3 font-display text-2xl text-text">{eventType.name}</h1>
      {eventType.description && <p className="mt-3 text-text">{eventType.description}</p>}
      <p className="mt-4 flex items-start gap-2 text-text-muted">
        <ClockIcon />
        <span>
          {t(locale, "minutes", { n: lengthsLabel(eventType) })}
          {priceText && (pricing?.campaign && !lengthPrices
            ? <> · <s>{priceText}</s> <span className="font-semibold text-text">{t(locale, "offerWith", { price: money(pricing.campaign.chargeMinor), name: pricing.campaign.name })}</span></>
            : ` · ${priceText}`)}
        </span>
      </p>
      {places && <p className="mt-2 flex items-start gap-2 text-text-muted"><PinIcon /><span><span className="sr-only">{t(locale, "where")}: </span>{places}</span></p>}
    </>
  );
  const notes = (
    <>
      {eventType.priceMinor === null && eventType.depositMinor !== null && (
        <p className="mt-4 rounded-md bg-surface p-3 text-sm text-text">
          {t(locale, "depositNote", { amount: formatAmount(eventType.depositMinor, eventType.currency), host: host.name })}
        </p>
      )}
      {recording && (
        <p className="mt-4 text-sm">
          <Link href={`/${host.slug}/shop/${recording.slug}${langQuery}`} className="font-semibold text-accent underline">
            {t(locale, "recordingAsk", { title: recording.title })}
          </Link>
          {recording.priceMinor > 0 && <span className="text-text-muted"> · {formatAmount(recording.priceMinor, "INR")}</span>}
        </p>
      )}
      {eventType.cancelPolicy && (
        <div className="mt-4 text-sm">
          <p className="font-semibold text-text">{t(locale, "cancelPolicy")}</p>
          <p className="whitespace-pre-line text-text-muted">{eventType.cancelPolicy}</p>
        </div>
      )}
      {packages.length > 0 && (
        <ul className="mt-3 grid text-sm">
          {packages.map((p) => (
            <li key={p.id}>
              <Link href={`/pkg/${p.id}`} className="inline-flex min-h-11 items-center font-semibold text-accent underline">
                {t(locale, "packageOffer", { n: p.sessions, price: formatAmount(p.priceMinor, p.currency) })}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {onBehalf && (
        <p role="note" className="mt-4 rounded-md border border-accent bg-surface p-3 text-sm text-text">
          {paidEvent
            ? "You're signed in as the host. Paid sessions can't be booked for a client here, because you would be the one paying. Send them the link instead."
            : "You're booking for your client. They get the confirmation email. Their consent questions and WhatsApp or SMS updates are left for them: the consent log records this booking as made by you."}
        </p>
      )}
    </>
  );
  return (
    <main lang={locale} className="mx-auto max-w-(--hh-content-max) px-4 py-10">
      <EmbedResize />
      <LanguageSwitcher locale={locale} path={`/${host.slug}/${eventType.slug}`} params={{ at: typeof at === "string" ? at : undefined }} />
      {pricing?.campaign && <CampaignBanner name={pricing.campaign.name} banner={pricing.campaign.banner} />}
      {onBehalf && paidEvent ? <div className="mt-6 rounded-lg border border-border bg-card p-6 shadow-card">{info}{notes}</div> : <BookingFlow
        info={info} infoNotes={notes}
        slug={host.slug} event={eventType.slug} host={{ name: host.name, timezone: host.timezone }} durations={durations} maxWeeks={eventType.priceMinor === null && eventType.depositMinor !== null ? 1 : eventType.maxRepeats} initialAt={typeof at === "string" ? at : undefined} bookingWindowDays={eventType.bookingWindowDays} questions={questions} waitlist={pool !== null} locale={locale} langQuery={langQuery} prefill={prefill} whatsapp={await whatsappOffered(host.id)} sms={await smsOffered(host.id)} source={source} onBehalf={onBehalf}
        offers={pricing && eventType.priceMinor !== null ? {
          listMinor: eventType.priceMinor, currency, campaign: pricing.campaign && { name: pricing.campaign.name, chargeMinor: pricing.campaign.chargeMinor },
          sliding: pricing.sliding, coupons: pricing.coupons, firstSession: pricing.firstSession && discountText(pricing.firstSession),
        } : null}
        paid={eventType.priceMinor !== null ? { price: formatAmount(eventType.priceMinor, eventType.currency), priceMinor: eventType.priceMinor, currency: eventType.currency, hostName: host.name, eventName: eventType.name }
          : eventType.depositMinor !== null ? { price: formatAmount(eventType.depositMinor, eventType.currency), hostName: host.name, eventName: eventType.name, deposit: true } : null}
      />}
      <BookingFooter hostId={host.id} locale={locale} />
    </main>
  );
}

/** The service's own title and line in link previews; the image is the host's card from ../opengraph-image.tsx. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string; event: string }> }): Promise<Metadata> {
  const { slug, event } = await params;
  const found = await store.getPublicEventType(slug, event);
  if (!found) return {};
  const { host, eventType } = found;
  const title = `${eventType.name} · ${host.name}`;
  const description = eventType.description ?? `Book ${eventType.name} with ${host.name}.`;
  const path = `/${host.slug}/${eventType.slug}`;
  // Setting openGraph here drops the image inherited from the host's segment, so it is named again.
  const images = [{ url: `/${host.slug}/opengraph-image`, width: 1200, height: 630, alt: `Book ${host.name}` }];
  return {
    title, description, alternates: { canonical: path },
    openGraph: { type: "website", siteName: "Hourhand", url: path, title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
