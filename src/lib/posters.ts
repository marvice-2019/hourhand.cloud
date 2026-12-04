import QRCode from "qrcode";
import { formatAmount } from "@/lib/money";
import type { Profile } from "@/lib/profile";
import { pageUrl } from "@/lib/share-links";

// B34: the share kit. Ready-made posters for a host's page or one service, drawn from what their public page already
// shows (never an email, phone or hidden service), in Instagram and print sizes, with a QR code that analytics can
// tell apart from every other link.

export const POSTER_FORMATS = {
  /** Instagram or WhatsApp Story. Viewers can't scan their own screen, so a Story gets the link line and no QR. */
  story: { width: 1080, height: 1920, qr: false },
  /** Instagram portrait post (4:5), the size the feed shows largest. */
  post: { width: 1080, height: 1350, qr: true },
  /** Square post, for WhatsApp, LinkedIn and Facebook. */
  square: { width: 1080, height: 1080, qr: true },
  /** A5 at 150 dpi, for a counter, a clinic wall or a notice board. */
  print: { width: 1240, height: 1748, qr: true },
} as const;
export type PosterFormat = keyof typeof POSTER_FORMATS;
export const isPosterFormat = (v: unknown): v is PosterFormat => typeof v === "string" && Object.hasOwn(POSTER_FORMATS, v);

/** Colours as plain values: an image can't read the site's CSS variables. Each pair passes WCAG AA for its text. */
export const POSTER_THEMES = {
  warm: { bg: "#fffdf8", text: "#1f1a14", muted: "#62584b", accent: "#b4410e", onAccent: "#fffdf8", surface: "#f5efe4", border: "#e7dccb" },
  night: { bg: "#1f1a14", text: "#fffdf8", muted: "#d9cfc0", accent: "#f2a65a", onAccent: "#1f1a14", surface: "#2c251d", border: "#4a3f33" },
  bold: { bg: "#b4410e", text: "#fffdf8", muted: "#fbe3d2", accent: "#fffdf8", onAccent: "#b4410e", surface: "#9a370b", border: "#d0632d" },
} as const;
export type PosterTheme = keyof typeof POSTER_THEMES;
export const isPosterTheme = (v: unknown): v is PosterTheme => typeof v === "string" && Object.hasOwn(POSTER_THEMES, v);

interface PosterService { name: string; slug: string; description: string | null; durationMinutes: number; priceMinor: number | null; currency: string | null; active: boolean; hidden: boolean; kind?: string; position: number }

/** Only what the public page already shows. */
export interface Poster {
  format: PosterFormat;
  theme: PosterTheme;
  name: string;
  initials: string;
  headline: string | null;
  area: string | null;
  /** A data: URL of the host's photo, or null to draw their initials. */
  photo: string | null;
  /** One service, made the poster's subject. */
  focus: { name: string; detail: string; description: string | null } | null;
  /** Up to three services, when the poster is for the whole page. */
  services: { name: string; detail: string }[];
  /** What the poster prints as the address, e.g. hourhand.cloud/priya/coaching. */
  linkText: string;
  /** The address the QR code opens, tagged so analytics can count scans. */
  link: string;
}

const DRAWABLE = new Set(["image/png", "image/jpeg"]);

/** Services a guest can book from the page: live, listed and not one-off. */
export function posterServices<T extends Pick<PosterService, "active" | "hidden" | "kind" | "position">>(services: T[]): T[] {
  return services.filter((s) => s.active && !s.hidden && s.kind !== "one_off").sort((a, b) => a.position - b.position);
}

/**
 * The link a poster carries: the page or one service, tagged utm_source=poster, utm_medium=offline for print and
 * social for the rest, utm_campaign=<format>, so the host sees in analytics which poster brings bookings.
 */
export function posterLink(base: string, slug: string, service: string | null, format: PosterFormat): string {
  const url = new URL(service ? `${pageUrl(base, slug)}/${encodeURIComponent(service)}` : pageUrl(base, slug));
  url.searchParams.set("utm_source", "poster");
  url.searchParams.set("utm_medium", format === "print" ? "offline" : "social");
  url.searchParams.set("utm_campaign", format);
  return url.toString();
}

const detail = (s: PosterService) =>
  `${s.durationMinutes} min · ${s.priceMinor !== null ? formatAmount(s.priceMinor, s.currency) : "Free"}`;

/** The poster's content, or null when `service` names nothing a guest can book (so the route answers 404). */
export function poster(o: {
  base: string;
  host: { name: string; slug: string };
  profile: Pick<Profile, "headline" | "area"> | null;
  photo: { mime: string; data: Uint8Array } | null;
  services: PosterService[];
  service: string | null;
  format: PosterFormat;
  theme: PosterTheme;
}): Poster | null {
  const listed = posterServices(o.services);
  const one = o.service ? listed.find((s) => s.slug === o.service) ?? null : null;
  if (o.service && !one) return null;
  const words = o.host.name.trim().split(/\s+/).filter(Boolean);
  const initials = (words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
  const linkText = (one ? `${pageUrl(o.base, o.host.slug)}/${one.slug}` : pageUrl(o.base, o.host.slug)).replace(/^https?:\/\//, "");
  return {
    format: o.format,
    theme: o.theme,
    name: clip(o.host.name, 40),
    initials,
    headline: o.profile?.headline ? clip(o.profile.headline, 90) : null,
    area: o.profile?.area ? clip(o.profile.area, 60) : null,
    photo: o.photo && DRAWABLE.has(o.photo.mime) ? `data:${o.photo.mime};base64,${Buffer.from(o.photo.data).toString("base64")}` : null,
    focus: one ? { name: clip(one.name, 60), detail: detail(one), description: one.description ? clip(one.description.replace(/\s+/g, " "), 160) : null } : null,
    services: one ? [] : listed.slice(0, 3).map((s) => ({ name: clip(s.name, 48), detail: detail(s) })),
    linkText,
    link: posterLink(o.base, o.host.slug, one?.slug ?? null, o.format),
  };
}

/** The QR code as a PNG data URL the image renderer can draw. Medium error correction survives a smudged print. */
export function posterQr(link: string, size: number): Promise<string> {
  return QRCode.toDataURL(link, { errorCorrectionLevel: "M", margin: 1, width: size, color: { dark: "#1f1a14", light: "#ffffff" } });
}

function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
}

/** The link a pasted WhatsApp caption carries: the page or one service, counted as WhatsApp in analytics. */
export function whatsappLink(base: string, slug: string, service: string | null): string {
  const url = new URL(service ? `${pageUrl(base, slug)}/${encodeURIComponent(service)}` : pageUrl(base, slug));
  url.searchParams.set("utm_source", "whatsapp");
  url.searchParams.set("utm_medium", "social");
  return url.toString();
}
