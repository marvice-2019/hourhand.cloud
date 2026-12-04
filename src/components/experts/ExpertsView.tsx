import type { Metadata } from "next";
import Link from "next/link";
import { focusRing } from "@/components/ui/focus";
import { authEnabled } from "@/lib/auth/auth";
import { getPool } from "@/lib/data/pg-store";
import { fieldLabel, LISTING_FIELDS, type ListingField } from "@/lib/marketplace/fields";
import { normalizeQuery, pageNumber, PAGE_SIZE, QUERY_MAX, searchExperts, type ExpertCard } from "@/lib/marketplace/marketplace";
import { formatAmount } from "@/lib/money";

// B35: the public "find an expert" directory. English only, like the other marketing pages.

export type ExpertsSearchParams = Promise<Record<string, string | string[] | undefined>>;

const path = (field: ListingField | null) => (field ? `/experts/${field}` : "/experts");
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

function href(field: ListingField | null, q: string | null, page = 1): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const s = params.toString();
  return s ? `${path(field)}?${s}` : path(field);
}

function copy(field: ListingField | null) {
  if (!field) return { title: "Find an expert", description: "Book 1:1 sessions with coaches, mentors, tutors and consultants on Hourhand. Search by name or topic, or browse by field." };
  const label = fieldLabel(field);
  return { title: `${label} experts`, description: `Book 1:1 sessions with ${label.toLowerCase()} experts on Hourhand: see their services and prices, and pick a time.` };
}

/** Title, description and the canonical address (no query, no trailing slash); searches themselves are not indexed. */
export async function expertsMetadata(field: ListingField | null, searchParams: ExpertsSearchParams): Promise<Metadata> {
  const { title, description } = copy(field);
  const sp = await searchParams;
  const searched = normalizeQuery(one(sp.q)) !== null || pageNumber(one(sp.page)) > 1;
  return {
    title, description,
    alternates: { canonical: path(field) },
    openGraph: { siteName: "Hourhand", url: path(field), title, description },
    ...(searched ? { robots: { index: false, follow: true } } : {}),
  };
}

export async function ExpertsView({ field, searchParams }: { field: ListingField | null; searchParams: ExpertsSearchParams }) {
  const sp = await searchParams;
  const q = normalizeQuery(one(sp.q));
  const page = pageNumber(one(sp.page));
  const { experts, total } = authEnabled()
    ? await searchExperts(getPool(process.env.DATABASE_URL as string), { query: q, field, page })
    : { experts: [], total: 0 };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const { title, description } = copy(field);
  const chip = `inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${focusRing}`;
  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <header className="max-w-2xl">
        <h1 className="font-display text-display text-text">{title}</h1>
        <p className="mt-2 text-lg text-text-muted">{description}</p>
      </header>

      <form action={path(field)} method="get" role="search" className="mt-6 flex max-w-2xl gap-2">
        <label htmlFor="experts-q" className="sr-only">Search experts</label>
        <input id="experts-q" name="q" type="search" defaultValue={q ?? ""} maxLength={QUERY_MAX} placeholder="Search by name, topic or service"
          className={`block h-11 w-full rounded-md border border-border-input bg-card px-3 text-base text-text placeholder:text-text-muted ${focusRing}`} />
        <button type="submit" className={`inline-flex h-11 items-center rounded-md bg-accent px-5 font-semibold text-on-accent hover:opacity-90 ${focusRing}`}>Search</button>
      </form>

      <nav aria-label="Fields" className="mt-6">
        <ul className="flex flex-wrap gap-2">
          {[{ slug: null, label: "All fields" }, ...LISTING_FIELDS].map((f) => {
            const current = f.slug === field;
            return (
              <li key={f.slug ?? "all"}>
                <Link href={href(f.slug, q)} aria-current={current ? "page" : undefined}
                  className={`${chip} ${current ? "border-accent bg-accent text-on-accent" : "border-border bg-card text-text hover:border-border-input"}`}>
                  {f.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <section aria-labelledby="experts-results" className="mt-8">
        <h2 id="experts-results" className="sr-only">Results</h2>
        <p role="status" className="text-sm text-text-muted">{total === 1 ? "1 expert" : `${total} experts`}{q ? ` for “${q}”` : ""}</p>
        {experts.length === 0 && total > 0 ? (
          <div className="mt-4 rounded-xl border border-border bg-card p-8 text-center">
            <p className="font-display text-lg text-text">No more results</p>
            <Link href={href(field, q, pages)} className={`mt-4 inline-flex min-h-11 items-center rounded-md font-semibold text-accent underline ${focusRing}`}>Back to the last page</Link>
          </div>
        ) : experts.length === 0 ? (
          <div className="mt-4 rounded-xl border border-border bg-card p-8 text-center">
            <p className="font-display text-lg text-text">No experts found</p>
            <p className="mt-1 text-text-muted">{q || field ? "Try other words, or look in all fields." : "Nobody is listed yet. Check back soon."}</p>
            {(q || field) && <Link href="/experts" className={`mt-4 inline-flex min-h-11 items-center rounded-md font-semibold text-accent underline ${focusRing}`}>See all experts</Link>}
          </div>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {experts.map((e) => <li key={e.slug}><ExpertCardView expert={e} /></li>)}
          </ul>
        )}
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-4">
            {page > 1 ? <Link href={href(field, q, Math.min(page - 1, pages))} rel="prev" className={`inline-flex min-h-11 items-center rounded-md border border-border-input bg-card px-4 font-semibold text-text hover:bg-surface ${focusRing}`}>Previous</Link> : <span />}
            <span className="text-sm text-text-muted">Page {Math.min(page, pages)} of {pages}</span>
            {page < pages ? <Link href={href(field, q, page + 1)} rel="next" className={`inline-flex min-h-11 items-center rounded-md border border-border-input bg-card px-4 font-semibold text-text hover:bg-surface ${focusRing}`}>Next</Link> : <span />}
          </nav>
        )}
      </section>
    </main>
  );
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]?.toUpperCase() ?? "").join("");
}

/** One card: the whole card is the link to the host's page. Nothing on it that the page itself doesn't show. */
function ExpertCardView({ expert: e }: { expert: ExpertCard }) {
  return (
    <Link href={`/${e.slug}`} className={`flex h-full flex-col rounded-xl border border-border bg-card p-5 hover:border-border-input ${focusRing}`}>
      <div className="flex items-center gap-3">
        {e.photoVersion !== null
          // eslint-disable-next-line @next/next/no-img-element -- the host's own upload, served by our route
          ? <img src={`/api/photo/${e.slug}?v=${e.photoVersion}`} alt="" width={56} height={56} loading="lazy" className="h-14 w-14 shrink-0 rounded-full object-cover" />
          : <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface font-display text-lg text-text">{initials(e.name)}</span>}
        <div className="min-w-0">
          <h3 className="truncate font-display text-lg text-text">{e.name}</h3>
          {e.area && <p className="truncate text-sm text-text-muted">{e.area}</p>}
        </div>
      </div>
      {e.headline && <p className="mt-3 line-clamp-2 text-sm text-text-muted">{e.headline}</p>}
      <p className="mt-3"><span className="inline-block rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-text-muted">{fieldLabel(e.field)}</span></p>
      {e.offerTitles.length > 0 && (
        <ul className="mt-3 grid gap-1 text-sm text-text">
          {e.offerTitles.map((title, i) => <li key={i} className="truncate">{title}</li>)}
        </ul>
      )}
      <p className="mt-auto pt-4 font-semibold text-text">{e.fromMinor > 0 ? `From ${formatAmount(e.fromMinor, e.currency)}` : "Free to start"}</p>
    </Link>
  );
}
