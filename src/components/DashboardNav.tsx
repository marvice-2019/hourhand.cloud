"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { focusRing } from "./ui/focus";
import { useHostI18n } from "./HostI18nProvider";
import type { HostKey } from "@/lib/i18n/host";

/** 24px line icons, drawn with the current text colour. */
const ICONS = {
  calendar: <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />,
  grid: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
  clock: <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2" />,
  sync: <path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5" />,
  link: <path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5" />,
  poll: <path d="M9 11l2 2 4-4M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />,
  route: <path d="M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9" />,
  users: <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />,
  star: <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" />,
  bag: <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0" />,
  box: <path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8" />,
  cap: <path d="M22 10L12 5 2 10l10 5 10-5zM6 12v5c3 3 9 3 12 0v-5" />,
  help: <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" />,
  crown: <path d="M3 7l4 4 5-7 5 7 4-4-2 12H5z" />,
  tag: <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 7h.01" />,
  rupee: <path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 0 0 0-10" />,
  file: <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8" />,
  user: <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />,
  megaphone: <path d="M3 11l18-5v12L3 14zM11.6 16.8a3 3 0 1 1-5.8-1.6" />,
  chat: <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" />,
  gift: <path d="M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" />,
  chart: <path d="M18 20V10M12 20V4M6 20v-6" />,
  plug: <path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4" />,
  phone: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />,
  globe: <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />,
  building: <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6M9 10h.01M15 10h.01" />,
  card: <path d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM2 10h20" />,
  sliders: <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />,
  external: <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3" />,
  lifebuoy: <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.9 4.9l4.3 4.3M14.8 14.8l4.3 4.3M14.8 9.2l4.3-4.3M4.9 19.1l4.3-4.3" />,
};
type IconName = keyof typeof ICONS;

function NavIcon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={`size-4 shrink-0 ${className}`}>
      {ICONS[name]}
    </svg>
  );
}

type Item = { href: string; label: HostKey; icon: IconName };

/** The sidebar in sections, the way scheduling apps group it: run your calendar, look after clients, sell, grow, then the account. */
const groups: { heading: HostKey; items: Item[] }[] = [
  {
    heading: "nav.groupScheduling",
    items: [
      { href: "/dashboard/event-types", label: "nav.eventTypes", icon: "grid" },
      { href: "/dashboard/bookings", label: "nav.bookings", icon: "calendar" },
      { href: "/dashboard/availability", label: "nav.availability", icon: "clock" },
      { href: "/dashboard/calendars", label: "nav.calendars", icon: "sync" },
      { href: "/dashboard/links", label: "nav.links", icon: "link" },
      { href: "/dashboard/polls", label: "nav.polls", icon: "poll" },
      { href: "/dashboard/routing", label: "nav.routing", icon: "route" },
    ],
  },
  {
    heading: "nav.groupClients",
    items: [
      { href: "/dashboard/clients", label: "nav.clients", icon: "users" },
      { href: "/dashboard/feedback", label: "nav.feedback", icon: "star" },
    ],
  },
  {
    heading: "nav.groupSell",
    items: [
      { href: "/dashboard/products", label: "nav.products", icon: "bag" },
      { href: "/dashboard/packages", label: "nav.packages", icon: "box" },
      { href: "/dashboard/cohorts", label: "nav.cohorts", icon: "cap" },
      { href: "/dashboard/questions", label: "nav.questions", icon: "help" },
      { href: "/dashboard/memberships", label: "nav.memberships", icon: "crown" },
      { href: "/dashboard/offers", label: "nav.offers", icon: "tag" },
      { href: "/dashboard/earnings", label: "nav.earnings", icon: "rupee" },
      { href: "/dashboard/invoices", label: "nav.invoices", icon: "file" },
    ],
  },
  {
    heading: "nav.groupGrow",
    items: [
      { href: "/dashboard/profile", label: "nav.profile", icon: "user" },
      { href: "/dashboard/get-booked", label: "nav.getBooked", icon: "megaphone" },
      { href: "/dashboard/whatsapp", label: "campaigns.navLabel", icon: "chat" },
      { href: "/dashboard/referrals", label: "nav.referrals", icon: "gift" },
      { href: "/dashboard/analytics", label: "nav.analytics", icon: "chart" },
    ],
  },
  {
    heading: "nav.groupAccount",
    items: [
      { href: "/dashboard/integrations", label: "nav.integrations", icon: "plug" },
      { href: "/dashboard/voice", label: "nav.voice", icon: "phone" },
      { href: "/dashboard/domain", label: "nav.domain", icon: "globe" },
      { href: "/dashboard/practice", label: "nav.practice", icon: "building" },
      { href: "/dashboard/plan", label: "nav.plan", icon: "card" },
      { href: "/dashboard/settings", label: "nav.settings", icon: "sliders" },
      { href: "/help", label: "nav.help", icon: "lifebuoy" },
    ],
  },
];

/** Pages a Duo second person can use while managing the owner's account; the rest stay the owner's alone. */
const SHARED = new Set(["/help", "/dashboard/bookings", "/dashboard/clients", "/dashboard/feedback", "/dashboard/profile", "/dashboard/event-types", "/dashboard/links", "/dashboard/polls", "/dashboard/get-booked", "/dashboard/packages", "/dashboard/availability"]);

/** One sidebar row: 44px tall on touch screens, compact from 1024px. */
const row = `flex min-h-11 items-center gap-3 rounded-md px-3 text-sm lg:min-h-9 ${focusRing}`;

export function NavLinks({ onNavigate, acting = false }: { onNavigate?: () => void; acting?: boolean }) {
  const pathname = usePathname();
  const { t } = useHostI18n();
  const id = useId();
  return (
    <div className="flex flex-col gap-5">
      {groups.map((group, g) => {
        const visible = group.items.filter((item) => !acting || SHARED.has(item.href));
        if (visible.length === 0) return null;
        const headingId = `${id}-group-${g}`;
        return (
          <div key={group.heading}>
            <p id={headingId} className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">
              {t(group.heading)}
            </p>
            <ul aria-labelledby={headingId} className="flex flex-col gap-0.5">
              {visible.map((item) => {
                const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={current ? "page" : undefined}
                      className={`${row} ${current ? "bg-card font-semibold text-text shadow-card" : "text-text-muted hover:bg-card hover:text-text"}`}
                    >
                      <NavIcon name={item.icon} className={current ? "text-accent" : ""} />
                      <span className="min-w-0 truncate">{t(item.label)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function initials(name: string, slug: string): string {
  const letters = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0] ?? "");
  return (letters.join("") || Array.from(slug)[0] || "").toUpperCase();
}

/** The foot of the sidebar: whose account this is, and a way to see the public page guests book from. */
export function SidebarAccount({ name, slug }: { name: string; slug: string }) {
  const { t } = useHostI18n();
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-3">
      <div className="flex items-center gap-3 px-3 py-1">
        <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-on-accent">
          {initials(name, slug)}
        </span>
        <span className="min-w-0 truncate text-sm font-semibold text-text">{name}</span>
      </div>
      {slug && (
        <Link href={`/${slug}`} className={`${row} text-text-muted hover:bg-card hover:text-text`}>
          <NavIcon name="external" />
          <span className="min-w-0 truncate">{t("nav.viewPage")}</span>
        </Link>
      )}
    </div>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Below 1024px the sidebar becomes a sheet that slides over the page from the left. */
export function MobileMenu({ acting = false, brand, footer }: { acting?: boolean; brand?: ReactNode; footer?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { t } = useHostI18n();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // The sheet is hidden from lg up; close it there so the desktop page isn't left unable to scroll.
    const wide = window.matchMedia("(min-width: 1024px)");
    const onWide = (e: MediaQueryListEvent) => {
      if (e.matches) setOpen(false);
    };
    wide.addEventListener("change", onWide);
    return () => {
      wide.removeEventListener("change", onWide);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape" && open) {
      close();
      return;
    }
    if (e.key !== "Tab" || !open || !panelRef.current) return;
    const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // Any link in the sheet leaves the page, so the sheet closes with it.
  const onPanelClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("a")) setOpen(false);
  };

  return (
    <div className="lg:hidden" onKeyDown={onKeyDown}>
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls="mobile-nav"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-text hover:bg-surface ${focusRing}`}
      >
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" className="size-5">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
        {open ? t("nav.close") : t("nav.menu")}
      </button>
      {open && (
        <>
          <div aria-hidden="true" onClick={close} className="fixed inset-0 z-30 bg-bg/80 backdrop-blur-sm" />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={t("nav.main")}
            tabIndex={-1}
            onClick={onPanelClick}
            className="fixed inset-y-0 left-0 z-40 flex w-(--hh-sidebar) max-w-[85vw] flex-col border-r border-border bg-surface shadow-pop"
          >
            <div className="flex min-h-(--hh-header) items-center justify-between gap-2 px-4">
              {brand}
              <button
                ref={closeRef}
                type="button"
                onClick={close}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-text hover:bg-card ${focusRing}`}
              >
                <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" className="size-5">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
                {t("nav.close")}
              </button>
            </div>
            <nav id="mobile-nav" aria-label={t("nav.main")} className="flex-1 overflow-y-auto px-3 pb-4 pt-2">
              <NavLinks acting={acting} onNavigate={() => setOpen(false)} />
            </nav>
            {footer && <div className="px-3 pb-3">{footer}</div>}
          </div>
        </>
      )}
    </div>
  );
}
