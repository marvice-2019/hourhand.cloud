import type { Metadata } from "next";
import Link from "next/link";
import { ContactCard, HelpIconSvg, HelpSearchForm } from "@/components/help/HelpShell";
import { focusRing } from "@/components/ui/focus";
import { allArticles, categoriesWithArticles, findArticle } from "@/lib/help/articles";
import { findCategory } from "@/lib/help/categories";
import { QUERY_MAX, searchArticles } from "@/lib/help/search";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TITLE = "Help centre";
const DESCRIPTION = "How to set up and use Hourhand: calendars, availability, event types, bookings, payments and more, with fixes for common problems.";

/** Articles a new host usually needs first, shown on the landing page when they exist. */
const START_HERE = ["getting-started/first-steps", "calendars/connect-google", "availability/working-hours", "event-types/create-event-type", "payments/take-payments", "calendars/sync-light"];

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, QUERY_MAX).trim() : "");

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = one((await searchParams).q);
  return {
    title: `${TITLE} · Hourhand`,
    description: DESCRIPTION,
    alternates: { canonical: "/help" },
    openGraph: { siteName: "Hourhand", url: "/help", title: `${TITLE} · Hourhand`, description: DESCRIPTION },
    // Search result pages are not indexed; the landing page is.
    ...(q ? { robots: { index: false, follow: true } } : {}),
  };
}

const cardLink = `group flex h-full flex-col rounded-lg border border-border bg-card p-5 shadow-card transition-colors hover:border-accent ${focusRing}`;

export default async function HelpHome({ searchParams }: Props) {
  const q = one((await searchParams).q);
  const results = q ? searchArticles(allArticles(), q) : [];
  const sections = categoriesWithArticles();
  const startHere = START_HERE.flatMap((id) => {
    const [c, s] = id.split("/");
    const a = findArticle(c, s);
    return a ? [a] : [];
  });

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
      <header className="max-w-2xl">
        <h1 className="font-display text-display text-text">How can we help?</h1>
        <p className="mt-3 text-lg text-text-muted">Step-by-step guides for every part of Hourhand, how each one works, and what to do when something goes wrong.</p>
        <div className="mt-6">
          <HelpSearchForm defaultValue={q} large />
        </div>
      </header>

      {q && (
        <section aria-labelledby="results" className="mt-10 max-w-3xl">
          <h2 id="results" className="font-display text-xl text-text">
            {results.length === 0 ? `Nothing found for “${q}”` : `${results.length} ${results.length === 1 ? "article" : "articles"} for “${q}”`}
          </h2>
          {results.length === 0 ? (
            <p className="mt-3 text-text-muted">Try fewer or different words, or browse the topics below. You can also write to us and a person will answer.</p>
          ) : (
            <ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-card">
              {results.map((a) => (
                <li key={a.id}>
                  <Link href={a.href} className={`block px-5 py-4 hover:bg-surface ${focusRing}`}>
                    <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">{findCategory(a.category)?.title}</span>
                    <span className="mt-1 block font-semibold text-text">{a.title}</span>
                    <span className="mt-1 block text-sm text-text-muted">{a.description}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {!q && startHere.length > 0 && (
        <section aria-labelledby="start-here" className="mt-12">
          <h2 id="start-here" className="font-display text-xl text-text">Start here</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {startHere.map((a) => (
              <li key={a.id}>
                <Link href={a.href} className={cardLink}>
                  <span className="font-semibold text-text group-hover:text-accent">{a.title}</span>
                  <span className="mt-1 text-sm text-text-muted">{a.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="topics" className="mt-12">
        <h2 id="topics" className="font-display text-xl text-text">Browse by topic</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sections.map(({ category, articles }) => (
            <li key={category.slug} className="flex flex-col rounded-lg border border-border bg-card p-5 shadow-card">
              <Link href={`/help/${category.slug}`} className={`flex items-start gap-3 rounded-md ${focusRing}`}>
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-surface text-accent">
                  <HelpIconSvg name={category.icon} />
                </span>
                <span>
                  <span className="block font-semibold text-text hover:text-accent">{category.title}</span>
                  <span className="mt-1 block text-sm text-text-muted">{category.description}</span>
                </span>
              </Link>
              <ul className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
                {articles.slice(0, 4).map((a) => (
                  <li key={a.id}>
                    <Link href={a.href} className={`rounded-sm text-text underline-offset-4 hover:text-accent hover:underline ${focusRing}`}>
                      {a.title}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href={`/help/${category.slug}`} className={`mt-auto pt-4 text-sm font-semibold text-accent underline-offset-4 hover:underline ${focusRing}`}>
                {articles.length > 4 ? `All ${articles.length} articles` : "Open this topic"}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="max-w-3xl">
        <ContactCard />
      </div>
    </main>
  );
}
