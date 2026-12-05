// B37: the Integrations page as an app marketplace. Every app here is one Hourhand already supports, set up on this
// page, on Calendars or on WhatsApp; a few more are listed as coming soon, never as working, and their button asks for
// them through a custom integration request (B29). The catalogue is plain data so the page and its tests agree.

export const CATEGORIES = ["calendar", "video", "payments", "messaging", "ai", "developer", "crm"] as const;
export type Category = (typeof CATEGORIES)[number];

export const APP_IDS = [
  "google_calendar", "microsoft_calendar", "icloud_calendar", "zoom", "razorpay", "stripe", "whatsapp_link", "whatsapp_number",
  "ai_key", "webhooks", "api", "hubspot", "salesforce", "instagram",
] as const;
export type AppId = (typeof APP_IDS)[number];

/** Where an app is set up: a card on this page (shown at ?app=<id>), another dashboard page, or not built yet. */
export type Setup = { kind: "here" } | { kind: "page"; href: string } | { kind: "soon" };

export interface App { id: AppId; category: Category; setup: Setup; /** Needs Solo, Duo or Clinic to use. */ paid?: boolean }

export const APPS: readonly App[] = [
  { id: "google_calendar", category: "calendar", setup: { kind: "page", href: "/dashboard/calendars" } },
  { id: "microsoft_calendar", category: "calendar", setup: { kind: "page", href: "/dashboard/calendars" } },
  { id: "icloud_calendar", category: "calendar", setup: { kind: "page", href: "/dashboard/calendars" } },
  { id: "zoom", category: "video", setup: { kind: "here" } },
  { id: "razorpay", category: "payments", setup: { kind: "here" }, paid: true },
  { id: "stripe", category: "payments", setup: { kind: "here" }, paid: true },
  { id: "whatsapp_link", category: "messaging", setup: { kind: "here" } },
  { id: "whatsapp_number", category: "messaging", setup: { kind: "page", href: "/dashboard/whatsapp" } },
  { id: "ai_key", category: "ai", setup: { kind: "here" }, paid: true },
  { id: "webhooks", category: "developer", setup: { kind: "here" } },
  { id: "api", category: "developer", setup: { kind: "here" } },
  { id: "hubspot", category: "crm", setup: { kind: "soon" } },
  { id: "salesforce", category: "crm", setup: { kind: "soon" } },
  { id: "instagram", category: "messaging", setup: { kind: "soon" } },
];

/** What the host has connected, read once for the whole page. */
export interface ConnectedFacts {
  calendars: ReadonlySet<string>; zoom: boolean; razorpay: boolean; stripe: boolean; whatsappLink: boolean; whatsappNumber: boolean;
  aiKey: boolean; webhooks: number; apiKeys: number;
}

export type AppStatus = "connected" | "available" | "soon";

export function appStatus(app: App, f: ConnectedFacts): AppStatus {
  if (app.setup.kind === "soon") return "soon";
  const on: Record<Exclude<AppId, "hubspot" | "salesforce" | "instagram">, boolean> = {
    google_calendar: f.calendars.has("google"), microsoft_calendar: f.calendars.has("microsoft"), icloud_calendar: f.calendars.has("icloud"),
    zoom: f.zoom, razorpay: f.razorpay, stripe: f.stripe, whatsapp_link: f.whatsappLink, whatsapp_number: f.whatsappNumber,
    ai_key: f.aiKey, webhooks: f.webhooks > 0, api: f.apiKeys > 0,
  };
  return on[app.id as keyof typeof on] ? "connected" : "available";
}

/** "custom" is the request form for an app that isn't listed. */
export type Detail = AppId | "custom";

/**
 * The app whose setup the page opens: ?app=<id>, or the app a setup flow just came back from (its notice in the
 * query), so connecting, saving or an error lands back on that app's card.
 */
export function detailFromParams(params: Record<string, string | undefined>): Detail | null {
  const app = params.app;
  if (app === "custom") return "custom";
  if (app && (APP_IDS as readonly string[]).includes(app)) {
    const found = APPS.find((a) => a.id === app)!;
    return found.setup.kind === "here" ? found.id : null;
  }
  if (params.zoom_error || params.zoom_connected || params.zoom_disconnected) return "zoom";
  if (params.stripe || params.stripe_error || params.stripe_disconnected) return "stripe";
  if (params.connected || params.disconnected || params.error) return "razorpay";
  if (params.whatsapp) return "whatsapp_link";
  if (params.ai) return "ai_key";
  if (params.webhook) return "webhooks";
  if (params.apikey) return "api";
  if (params.request) return "custom";
  return null;
}

/** The catalogue filtered by category and by a search over the app's own words (name and description, per language). */
export function filterApps(apps: readonly App[], words: (a: App) => string, category?: string, query?: string): App[] {
  const cat = (CATEGORIES as readonly string[]).includes(category ?? "") ? category : undefined;
  const q = (query ?? "").trim().toLowerCase().slice(0, 60);
  return apps.filter((a) => (!cat || a.category === cat) && (!q || words(a).toLowerCase().includes(q)));
}

/** Where an app's button goes. */
export function appHref(app: App): string {
  if (app.setup.kind === "page") return app.setup.href;
  if (app.setup.kind === "soon") return `/dashboard/integrations?app=custom&want=${app.id}#custom`;
  return `/dashboard/integrations?app=${app.id}`;
}
