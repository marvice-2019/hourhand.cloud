import Link from "next/link";
import type { ReactNode } from "react";
import { Mark } from "@/components/landing/Mark";
import { buttonClasses } from "@/components/ui/Button";
import { focusRing } from "@/components/ui/focus";
import { HELP_CATEGORIES, type HelpIcon } from "@/lib/help/categories";

/** The address the public site already gives for support (site footer and schema.org data). */
export const SUPPORT_EMAIL = "support@hourhand.cloud";

const PATHS: Record<HelpIcon, ReactNode> = {
  rocket: <path d="M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2M15 9l-6 6M9 11l-4-1 3-4h5M13 15l1 4 4-3v-5M14 4c3-1 6-1 6-1s0 3-1 6l-7 7-5-5z" />,
  user: <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />,
  sync: <path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5" />,
  clock: <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2" />,
  grid: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
  calendar: <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />,
  rupee: <path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 0 0 0-10" />,
  bag: <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0" />,
  users: <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />,
  megaphone: <path d="M3 11l18-5v12L3 14zM11.6 16.8a3 3 0 1 1-5.8-1.6" />,
  plug: <path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4" />,
};

export function HelpIconSvg({ name, className = "size-5" }: { name: HelpIcon; className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}>
      {PATHS[name]}
    </svg>
  );
}

const navLink = `rounded-sm text-sm text-text-muted hover:text-text ${focusRing}`;
const footLink = `rounded-sm text-sm text-text-muted underline-offset-4 hover:text-text hover:underline ${focusRing}`;

/** Header and footer around every help centre page. English only, like the other public pages. */
export function HelpShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <a href="#help-main" className={`sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 ${focusRing}`}>
        Skip to content
      </a>
      <header className="border-b border-border bg-bg/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4">
          <div className="flex items-center gap-3">
            <Link href="/" aria-label="Hourhand home" className={`flex items-center gap-2 rounded-md ${focusRing}`}>
              <Mark />
              <span className="font-display text-lg text-text">hourhand</span>
            </Link>
            <span aria-hidden="true" className="h-5 w-px bg-border" />
            <Link href="/help" className={`rounded-sm text-sm font-semibold text-text ${focusRing}`}>
              Help centre
            </Link>
          </div>
          <nav aria-label="Main" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a href={`mailto:${SUPPORT_EMAIL}`} className={navLink}>
              Contact support
            </a>
            <Link href="/sign-in" className={navLink}>
              Sign in
            </Link>
            <Link href="/sign-up" className={buttonClasses({ size: "sm" })}>
              Start free
            </Link>
          </nav>
        </div>
      </header>
      <div id="help-main" className="flex-1">
        {children}
      </div>
      <footer className="mt-16 border-t border-border bg-surface">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="font-display text-lg text-text">hourhand</p>
            <p className="mt-2 text-sm text-text-muted">One booking link for coaches, tutors and therapists. Kept in sync, with a person when it isn&apos;t.</p>
          </div>
          <nav aria-label="Help topics" className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-text">Help centre</p>
            {HELP_CATEGORIES.slice(0, 6).map((c) => (
              <Link key={c.slug} href={`/help/${c.slug}`} className={footLink}>
                {c.title}
              </Link>
            ))}
            <Link href="/help" className={footLink}>
              All topics
            </Link>
          </nav>
          <nav aria-label="Product" className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-text">Product</p>
            <Link href="/features" className={footLink}>Features</Link>
            <Link href="/pricing" className={footLink}>Pricing</Link>
            <Link href="/experts" className={footLink}>Find an expert</Link>
            <Link href="/about" className={footLink}>About us</Link>
            <Link href="/contact" className={footLink}>Contact</Link>
          </nav>
          <nav aria-label="Support and legal" className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-text">Support</p>
            <a href={`mailto:${SUPPORT_EMAIL}`} className={footLink}>{SUPPORT_EMAIL}</a>
            <Link href="/privacy" className={footLink}>Privacy policy</Link>
            <Link href="/terms" className={footLink}>Terms of service</Link>
            <Link href="/refunds" className={footLink}>Cancellation and refunds</Link>
            <Link href="/grievance" className={footLink}>Grievance officer</Link>
          </nav>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-8 text-xs text-text-muted">© {new Date().getFullYear()} Marvice Media Private Limited, Bengaluru, India</div>
      </footer>
    </div>
  );
}

/** "Still stuck?" at the end of each article and category. */
export function ContactCard({ topic }: { topic?: string }) {
  const subject = encodeURIComponent(topic ? `Help with: ${topic}` : "Help with Hourhand");
  return (
    <aside aria-labelledby="still-stuck" className="mt-12 rounded-lg border border-border bg-card p-6 shadow-card">
      <h2 id="still-stuck" className="font-display text-lg text-text">Still stuck?</h2>
      <p className="mt-2 text-text-muted">Write to us and a person will answer. Tell us your booking link and what you were trying to do, and we can help faster.</p>
      <a href={`mailto:${SUPPORT_EMAIL}?subject=${subject}`} className={`${buttonClasses({ variant: "secondary" })} mt-4`}>
        Email {SUPPORT_EMAIL}
      </a>
    </aside>
  );
}

/** The search box. A plain GET form, so it works without JavaScript on any phone. */
export function HelpSearchForm({ defaultValue = "", large = false }: { defaultValue?: string; large?: boolean }) {
  return (
    <form action="/help" method="get" role="search" className="flex w-full max-w-xl gap-2">
      <label htmlFor="help-q" className="sr-only">
        Search the help centre
      </label>
      <input
        id="help-q"
        name="q"
        type="search"
        defaultValue={defaultValue}
        maxLength={100}
        placeholder="Search, for example: connect Google Calendar"
        className={`min-w-0 flex-1 rounded-md border border-border-input bg-card px-4 text-text placeholder:text-text-muted ${large ? "h-13 text-base" : "h-11 text-sm"} ${focusRing}`}
      />
      <button type="submit" className={buttonClasses({ size: large ? "lg" : "md" })}>
        Search
      </button>
    </form>
  );
}

export type Crumb = { href?: string; label: string };

/** Help centre > Category > Article. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-muted">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true">/</span>}
            {item.href ? (
              <Link href={item.href} className={`rounded-sm underline-offset-4 hover:text-text hover:underline ${focusRing}`}>
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="text-text">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
