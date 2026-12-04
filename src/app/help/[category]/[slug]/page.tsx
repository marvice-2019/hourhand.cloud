import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HelpMarkdown } from "@/components/help/HelpMarkdown";
import { Breadcrumbs, ContactCard } from "@/components/help/HelpShell";
import { focusRing } from "@/components/ui/focus";
import { allArticles, articlesIn, findArticle, relatedArticles } from "@/lib/help/articles";
import { findCategory } from "@/lib/help/categories";

type Props = { params: Promise<{ category: string; slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return allArticles().map((a) => ({ category: a.category, slug: a.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category, slug } = await params;
  const article = findArticle(category, slug);
  if (!article) return {};
  const title = `${article.title} · Hourhand help centre`;
  return {
    title,
    description: article.description,
    alternates: { canonical: article.href },
    openGraph: { siteName: "Hourhand", type: "article", url: article.href, title, description: article.description },
  };
}

/** schema.org breadcrumbs, so search results show Help centre > Topic > Article. */
function breadcrumbJson(base: string, items: { name: string; path: string }[]): string {
  const data = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: `${base}${item.path}` })),
  };
  // Escaping "<" keeps any text in the data from closing the script tag.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default async function HelpArticlePage({ params }: Props) {
  const { category: categorySlug, slug } = await params;
  const article = findArticle(categorySlug, slug);
  const category = findCategory(categorySlug);
  if (!article || !category) notFound();

  const sections = article.blocks.flatMap((b) => (b.type === "heading" && b.level === 2 ? [{ id: b.id, text: b.text }] : []));
  const related = relatedArticles(article);
  const siblings = articlesIn(category.slug);
  const index = siblings.findIndex((a) => a.id === article.id);
  const previous = index > 0 ? siblings[index - 1] : undefined;
  const next = index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : undefined;
  const base = (process.env.BETTER_AUTH_URL ?? "https://hourhand.cloud").replace(/\/+$/, "");

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: breadcrumbJson(base, [
            { name: "Help centre", path: "/help" },
            { name: category.title, path: `/help/${category.slug}` },
            { name: article.title, path: article.href },
          ]),
        }}
      />
      <Breadcrumbs items={[{ href: "/help", label: "Help centre" }, { href: `/help/${category.slug}`, label: category.title }, { label: article.title }]} />
      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_16rem]">
        <article className="min-w-0 max-w-3xl">
          <header className="border-b border-border pb-6">
            <h1 className="font-display text-display text-text">{article.title}</h1>
            <p className="mt-3 text-lg text-text-muted">{article.description}</p>
          </header>

          {sections.length > 2 && (
            <nav aria-label="On this page" className="mt-6 rounded-lg border border-border bg-surface p-4 lg:hidden">
              <p className="text-sm font-semibold text-text">On this page</p>
              <ul className="mt-2 space-y-1 text-sm">
                {sections.map((s) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className={`rounded-sm text-text-muted underline-offset-4 hover:text-text hover:underline ${focusRing}`}>{s.text}</a>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          <div className="mt-8">
            <HelpMarkdown blocks={article.blocks} />
          </div>

          {related.length > 0 && (
            <section aria-labelledby="related" className="mt-12">
              <h2 id="related" className="font-display text-lg text-text">Related articles</h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {related.map((a) => (
                  <li key={a.id}>
                    <Link href={a.href} className={`flex h-full flex-col rounded-lg border border-border bg-card p-4 hover:border-accent ${focusRing}`}>
                      <span className="font-semibold text-text">{a.title}</span>
                      <span className="mt-1 text-sm text-text-muted">{a.description}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <ContactCard topic={article.title} />

          {(previous || next) && (
            <nav aria-label="More in this topic" className="mt-8 flex flex-wrap justify-between gap-4 border-t border-border pt-6 text-sm">
              {previous ? (
                <Link href={previous.href} className={`rounded-sm text-text-muted hover:text-text ${focusRing}`}>
                  <span aria-hidden="true">← </span>{previous.title}
                </Link>
              ) : <span />}
              {next && (
                <Link href={next.href} className={`rounded-sm text-right text-text-muted hover:text-text ${focusRing}`}>
                  {next.title}<span aria-hidden="true"> →</span>
                </Link>
              )}
            </nav>
          )}
        </article>

        <aside className="hidden lg:block">
          <div className="sticky top-6 space-y-8">
            {sections.length > 1 && (
              <nav aria-label="On this page">
                <p className="text-sm font-semibold text-text">On this page</p>
                <ul className="mt-3 space-y-2 border-l border-border text-sm">
                  {sections.map((s) => (
                    <li key={s.id}>
                      <a href={`#${s.id}`} className={`-ml-px block border-l border-transparent pl-3 text-text-muted hover:border-accent hover:text-text ${focusRing}`}>{s.text}</a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            <nav aria-label={`More in ${category.title}`}>
              <p className="text-sm font-semibold text-text">{category.title}</p>
              <ul className="mt-3 space-y-1 text-sm">
                {siblings.map((a) => (
                  <li key={a.id}>
                    <Link
                      href={a.href}
                      aria-current={a.id === article.id ? "page" : undefined}
                      className={`block rounded-md px-3 py-1.5 ${a.id === article.id ? "bg-surface font-semibold text-text" : "text-text-muted hover:bg-surface hover:text-text"} ${focusRing}`}
                    >
                      {a.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </aside>
      </div>
    </main>
  );
}
