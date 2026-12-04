import { BookingFooter } from "@/components/BookingFooter";
import type { Metadata } from "next";
import Link from "next/link";
import { EmbedResize } from "@/components/EmbedResize";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Card } from "@/components/ui/Card";
import { focusRing } from "@/components/ui/focus";
import { authEnabled, resolveBaseUrl } from "@/lib/auth/auth";
import { formatAmount } from "@/lib/money";
import { lengthsLabel, priceRange } from "@/lib/durations";
import { store } from "@/lib/data";
import { getPool } from "@/lib/data/pg-store";
import { getProfile, profileJsonLd, type Profile } from "@/lib/profile";
import { publicReviews } from "@/lib/follow-ups/public-reviews";
import { formatDate } from "@/lib/format";
import { hostMetadata } from "@/lib/share-links";
import { waLink } from "@/lib/whatsapp";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ProductPrice } from "@/components/ProductPrice";
import { resolveLocale, t } from "@/lib/i18n/guest";
import { countPageView } from "@/lib/analytics/page-view";
import { carryQuery } from "@/lib/analytics/source";
import { CampaignBanner } from "@/components/CampaignBanner";
import { hostPlan } from "@/lib/billing/account";
import { campaignBanner } from "@/lib/offers/offers";
import { PracticePage } from "@/components/clinic/PracticePage";
import { practicePage } from "@/lib/clinic/page";
import { profileOfferings } from "@/lib/profile-offerings";

/** A Clinic practice's page, when the slug is a practice's rather than a host's. Read once per request. */
const loadPractice = cache(async (slug: string) => (authEnabled() ? practicePage(getPool(process.env.DATABASE_URL as string), slug) : null));

/** Read once per request; the metadata and the page both need it. */
const load = cache(async (slug: string) => {
  const host = await store.getUserBySlug(slug);
  if (!host) return null;
  const profile: Profile | null = authEnabled() ? await getProfile(getPool(process.env.DATABASE_URL as string), host.id) : null;
  return { host, profile };
});

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string } & Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const found = await load((await params).slug);
  if (!found) {
    const practice = await loadPractice((await params).slug);
    if (!practice) return {};
    const description = practice.practice.about?.slice(0, 160) ?? `Book a session with ${practice.practice.name}.`;
    return { title: practice.practice.name, description, openGraph: { title: practice.practice.name, description } };
  }
  const { host, profile } = found;
  const locale = resolveLocale((await searchParams).lang, host.locale);
  const description = profile?.headline || profile?.bio ? undefined : t(locale, "metaDescription", { name: host.name });
  return hostMetadata({ slug: host.slug, name: host.name, profile, description });
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const { lang } = query;
  const found = await load(slug);
  if (!found) {
    const practice = await loadPractice(slug);
    if (!practice) notFound();
    return <PracticePage data={practice} baseUrl={(resolveBaseUrl() ?? "").replace(/\/+$/, "")} locale={resolveLocale(lang, "en")} />;
  }
  const { host, profile } = found;
  const locale = resolveLocale(lang, host.locale);
  // Where this visit came from travels on to the event page, which otherwise would only see our own page as referrer.
  const carried = carryQuery(await countPageView(host.id, null, query));
  // Keep an explicit choice as guests click through; otherwise the host's default applies on the next page too.
  const langPart = typeof lang === "string" && lang === locale ? `lang=${locale}` : "";
  const q = [langPart, carried].filter(Boolean).join("&").replace(/^(?=.)/, "?");
  const eventTypes = (await store.listEventTypes(host.id))
    .filter((et) => et.active && !et.hidden)
    .sort((a, b) => a.position - b.position);
  const p = profile;
  const button = `inline-flex min-h-11 items-center rounded-md border border-border-input bg-card px-4 font-semibold text-text hover:bg-surface ${focusRing}`;
  const pool = authEnabled() ? getPool(process.env.DATABASE_URL as string) : null;
  const campaign = pool ? await campaignBanner(pool, host.id, await hostPlan(pool, host.id), new Date()) : null;
  // Only reviews the guest agreed to show and the host chose to, and only once the host switched reviews on.
  const reviews = pool ? await publicReviews(pool, host.id) : null;
  // B25: questions and products are listed here too, so guests find them without a separate link.
  const offerings = pool ? await profileOfferings(pool, host.slug) : null;
  const jsonLd = p && profileJsonLd({ baseUrl: (resolveBaseUrl() ?? "").replace(/\/+$/, ""), slug: host.slug, name: host.name, profile: p, services: eventTypes });
  return (
    <main lang={locale} className="mx-auto max-w-(--hh-booking-max) px-4 py-10">
      <EmbedResize />
      <LanguageSwitcher locale={locale} path={`/${host.slug}`} />
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- the host's own upload, served by our route */}
        {p?.hasPhoto && <img src={`/api/photo/${host.slug}?v=${p.photoVersion}`} alt={host.name} width={112} height={112} className="h-28 w-28 rounded-full object-cover" />}
        <div>
          <h1 className="font-display text-display text-text">{host.name}</h1>
          {p?.headline && <p className="mt-1 text-lg text-text">{p.headline}</p>}
          {p?.area && <p className="mt-1 text-text-muted">{p.area}</p>}
        </div>
      </header>
      {campaign && <CampaignBanner name={campaign.name} banner={campaign.banner} />}
      {p && (p.whatsapp || p.instagram || p.reviewsUrl) && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {p.whatsapp && <li><a className={button} href={waLink(p.whatsapp.slice(1), t(locale, "waGreeting", { name: host.name }))} rel="noopener noreferrer" target="_blank">{t(locale, "chatWhatsApp")}</a></li>}
          {p.reviewsUrl && <li><a className={button} href={p.reviewsUrl} rel="noopener noreferrer" target="_blank">{t(locale, "readReviews")}</a></li>}
          {p.instagram && <li><a className={button} href={`https://www.instagram.com/${p.instagram}/`} rel="noopener noreferrer" target="_blank">Instagram</a></li>}
        </ul>
      )}
      {p?.bio && (
        <section aria-labelledby="about" className="mt-8 max-w-2xl">
          <h2 id="about" className="font-display text-lg text-text">{t(locale, "about")}</h2>
          <p className="mt-2 whitespace-pre-line text-text">{p.bio}</p>
        </section>
      )}
      {/* No public event type: say so, unless a question, a product or a cohort is on offer below, which is then the page. */}
      {(eventTypes.length > 0 || !(offerings?.ask || offerings?.products.length || offerings?.cohorts.length)) && (
      <section aria-labelledby="services" className="mt-8">
        <h2 id="services" className="font-display text-lg text-text">{t(locale, p?.bio || p?.headline ? "services" : "bookATime")}</h2>
        <p className="mt-1 text-text-muted">{t(locale, eventTypes.length > 0 ? "pickService" : "noTimesLeft")}</p>
        {eventTypes.length > 0 && <ul className="mt-4 grid gap-4 md:grid-cols-2">
          {eventTypes.map((et) => (
            <li key={et.id}>
              <Link href={`/${host.slug}/${et.slug}${q}`} className={`block rounded-lg ${focusRing}`}>
                <Card className="h-full hover:border-border-input">
                  <h3 className="font-display text-lg text-text">{et.name}</h3>
                  <p className="mt-1 text-sm text-text-muted">{t(locale, "minutes", { n: lengthsLabel(et) })} · {priceRange(et, (m) => formatAmount(m, et.currency)) ?? t(locale, "free")}</p>
                  {et.description && <p className="mt-2 text-sm text-text">{et.description}</p>}
                  <span className="mt-3 inline-block font-semibold text-accent">{t(locale, "seeTimes")}</span>
                </Card>
              </Link>
            </li>
          ))}
        </ul>}
      </section>
      )}
      {offerings?.ask && (
        <section aria-labelledby="ask" className="mt-8">
          <Link href={`/${host.slug}/ask`} className={`block rounded-lg ${focusRing}`}>
            <Card className="hover:border-border-input">
              <h2 id="ask" className="font-display text-lg text-text">{t(locale, "offerAskHeading")}</h2>
              <p className="mt-1 text-sm text-text-muted">{offerings.ask.priceMinor > 0 ? formatAmount(offerings.ask.priceMinor, "INR") : t(locale, "free")}</p>
              <p className="mt-2 text-sm text-text">{offerings.ask.responseDays === 1 ? t(locale, "offerAskWithinDay") : t(locale, "offerAskWithin", { n: offerings.ask.responseDays })}</p>
              <span className="mt-3 inline-block font-semibold text-accent">{t(locale, "offerAskCta")}</span>
            </Card>
          </Link>
        </section>
      )}
      {offerings && offerings.products.length > 0 && (
        <section aria-labelledby="products" className="mt-8">
          <h2 id="products" className="font-display text-lg text-text">{t(locale, "offerShopHeading")}</h2>
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {offerings.products.map((pr) => (
              <li key={pr.id}>
                <Link href={`/${host.slug}/shop/${pr.slug}`} className={`block rounded-lg ${focusRing}`}>
                  <Card className="h-full hover:border-border-input">
                    <h3 className="font-display text-lg text-text">{pr.title}</h3>
                    <ProductPrice product={pr} locale={locale} className="mt-1 text-sm" />
                    {pr.description && <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-text">{pr.description}</p>}
                    <span className="mt-3 inline-block font-semibold text-accent">{t(locale, "offerProductCta")}</span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {offerings && offerings.cohorts.length > 0 && (
        <section aria-labelledby="cohorts" className="mt-8">
          <h2 id="cohorts" className="font-display text-lg text-text">{t(locale, "offerCohortHeading")}</h2>
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {offerings.cohorts.map((c) => (
              <li key={c.id}>
                <Link href={`/${host.slug}/cohorts/${c.slug}`} className={`block rounded-lg ${focusRing}`}>
                  <Card className="h-full hover:border-border-input">
                    <h3 className="font-display text-lg text-text">{c.title}</h3>
                    <p className="mt-1 text-sm text-text-muted">{c.priceMinor > 0 ? formatAmount(c.priceMinor, "INR") : t(locale, "free")}</p>
                    {c.description && <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-text">{c.description}</p>}
                    <span className="mt-3 inline-block font-semibold text-accent">{t(locale, "offerProductCta")}</span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {reviews && (
        <section aria-labelledby="reviews" className="mt-8 max-w-2xl">
          <h2 id="reviews" className="font-display text-lg text-text">{t(locale, "reviewsHeading")}</h2>
          <p className="mt-1 text-text-muted">{t(locale, "reviewsSummary", { average: reviews.average.toFixed(1), count: reviews.count })}</p>
          <ul className="mt-4 grid gap-3">
            {reviews.reviews.map((r, i) => (
              <li key={i}>
                <Card>
                  <p className="font-semibold text-text"><span aria-hidden="true">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span> <span className="sr-only">{t(locale, "reviewStars", { rating: r.rating })}</span></p>
                  {/* Plain text: React escapes it. */}
                  {r.comment && <p className="mt-2 whitespace-pre-line break-words text-text">{r.comment}</p>}
                  <p className="mt-2 text-sm text-text-muted">{r.name ?? t(locale, "reviewAnon")} · {formatDate(r.createdAt, host.timezone, locale)}</p>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
      <BookingFooter hostId={host.id} locale={locale} />
    </main>
  );
}
