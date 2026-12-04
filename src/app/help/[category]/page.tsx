import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs, ContactCard, HelpIconSvg, HelpSearchForm } from "@/components/help/HelpShell";
import { focusRing } from "@/components/ui/focus";
import { articlesIn, categoriesWithArticles } from "@/lib/help/articles";
import { findCategory } from "@/lib/help/categories";

type Props = { params: Promise<{ category: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return categoriesWithArticles().map(({ category }) => ({ category: category.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = findCategory((await params).category);
  if (!category) return {};
  const url = `/help/${category.slug}`;
  const title = `${category.title} · Hourhand help centre`;
  return { title, description: category.description, alternates: { canonical: url }, openGraph: { siteName: "Hourhand", url, title, description: category.description } };
}

export default async function HelpCategoryPage({ params }: Props) {
  const category = findCategory((await params).category);
  const articles = category ? articlesIn(category.slug) : [];
  if (!category || articles.length === 0) notFound();
  const others = categoriesWithArticles().filter((c) => c.category.slug !== category.slug);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <Breadcrumbs items={[{ href: "/help", label: "Help centre" }, { label: category.title }]} />
      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_16rem]">
        <div className="min-w-0">
          <header className="flex items-start gap-4">
            <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-md bg-surface text-accent">
              <HelpIconSvg name={category.icon} className="size-6" />
            </span>
            <div>
              <h1 className="font-display text-display text-text">{category.title}</h1>
              <p className="mt-2 text-lg text-text-muted">{category.description}</p>
            </div>
          </header>
          <div className="mt-6">
            <HelpSearchForm />
          </div>
          <ul className="mt-8 divide-y divide-border rounded-lg border border-border bg-card shadow-card">
            {articles.map((a) => (
              <li key={a.id}>
                <Link href={a.href} className={`flex items-start justify-between gap-4 px-5 py-4 hover:bg-surface ${focusRing}`}>
                  <span>
                    <span className="block font-semibold text-text">{a.title}</span>
                    <span className="mt-1 block text-sm text-text-muted">{a.description}</span>
                  </span>
                  <span aria-hidden="true" className="mt-1 text-text-muted">→</span>
                </Link>
              </li>
            ))}
          </ul>
          <ContactCard topic={category.title} />
        </div>
        <nav aria-label="Other topics" className="lg:sticky lg:top-6 lg:self-start">
          <p className="text-sm font-semibold text-text">Other topics</p>
          <ul className="mt-3 space-y-1">
            {others.map(({ category: c, articles: list }) => (
              <li key={c.slug}>
                <Link href={`/help/${c.slug}`} className={`flex min-h-11 items-center justify-between gap-3 rounded-md px-3 text-sm text-text-muted hover:bg-surface hover:text-text lg:min-h-9 ${focusRing}`}>
                  <span className="flex items-center gap-2">
                    <HelpIconSvg name={c.icon} className="size-4" />
                    {c.title}
                  </span>
                  <span className="text-xs">{list.length}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </main>
  );
}
