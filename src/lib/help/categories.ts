// The help centre's sections, in the order they appear. Each one is a folder in content/help with the same slug.

export type HelpCategory = { slug: string; title: string; description: string; icon: HelpIcon };

export type HelpIcon = "rocket" | "user" | "sync" | "clock" | "grid" | "calendar" | "rupee" | "bag" | "users" | "megaphone" | "plug";

export const HELP_CATEGORIES: HelpCategory[] = [
  { slug: "getting-started", title: "Getting started", description: "Create your account, set up your booking link and choose a plan.", icon: "rocket" },
  { slug: "calendars", title: "Calendars", description: "Connect Google, Outlook or iCloud and keep them in sync.", icon: "sync" },
  { slug: "availability", title: "Availability", description: "Working hours, days off, holidays and why a time can or can't be booked.", icon: "clock" },
  { slug: "event-types", title: "Event types", description: "The sessions guests can book: lengths, locations, questions, groups and rules.", icon: "grid" },
  { slug: "bookings", title: "Bookings and guests", description: "What guests see, how bookings change, and the emails everyone gets.", icon: "calendar" },
  { slug: "payments", title: "Payments", description: "Take payment at booking, refunds, deposits, packages, invoices and earnings.", icon: "rupee" },
  { slug: "selling", title: "Selling", description: "Digital products, recordings, paid questions and cohorts.", icon: "bag" },
  { slug: "clients", title: "Clients", description: "Client records, private notes, intake forms, the client portal and feedback.", icon: "users" },
  { slug: "grow", title: "Grow", description: "Your page, posters, the expert directory, WhatsApp, referrals and analytics.", icon: "megaphone" },
  { slug: "integrations", title: "Integrations", description: "Webhooks, API keys, AI assistants and other connections.", icon: "plug" },
  { slug: "account", title: "Account and plan", description: "Settings, your plan, a second person, practices, and your data.", icon: "user" },
];

export function findCategory(slug: string): HelpCategory | undefined {
  return HELP_CATEGORIES.find((c) => c.slug === slug);
}
