import { ImageResponse } from "next/og";
import { NextResponse, type NextRequest } from "next/server";
import { PosterImage } from "@/components/PosterImage";
import { authEnabled, resolveBaseUrl } from "@/lib/auth/auth";
import { getHostContext } from "@/lib/auth/session";
import { store } from "@/lib/data";
import { getPool } from "@/lib/data/pg-store";
import { isPosterFormat, isPosterTheme, POSTER_FORMATS, poster, posterQr } from "@/lib/posters";
import { getProfile, photoBySlug } from "@/lib/profile";

export const dynamic = "force-dynamic";

/**
 * GET ?format=story|post|square|print&theme=warm|night|bold&service=<slug>&download=1: one of the host's share-kit
 * posters (B34) as a PNG, for Dashboard > Get booked. Only the host (or their Duo second person, like that page) can
 * draw it, and it carries only what their public page shows. It lives under /api because the poster's words are the
 * guest-facing English of the share card, not dashboard copy.
 */
export async function GET(request: NextRequest) {
  const ctx = await getHostContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const host = ctx.host;
  const q = request.nextUrl.searchParams;
  const format = q.get("format") ?? "post";
  const theme = q.get("theme") ?? "warm";
  const service = q.get("service") || null;
  if (!isPosterFormat(format) || !isPosterTheme(theme) || (service !== null && !/^[a-z0-9-]{1,80}$/.test(service))) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const db = authEnabled() ? getPool(process.env.DATABASE_URL as string) : null;
  const [profile, photo, services] = await Promise.all([
    db ? getProfile(db, host.id) : null,
    db ? photoBySlug(db, host.slug) : null,
    store.listEventTypes(host.id),
  ]);
  const p = poster({ base: resolveBaseUrl() ?? "https://hourhand.cloud", host, profile, photo, services, service, format, theme });
  if (!p) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const size = POSTER_FORMATS[format];
  const qr = size.qr ? await posterQr(p.link, Math.round((260 * size.width) / 1080)) : null;
  const name = `hourhand-${host.slug}${service ? `-${service}` : ""}-${format}.png`;
  return new ImageResponse(<PosterImage poster={p} qr={qr} />, {
    width: size.width,
    height: size.height,
    headers: {
      "cache-control": "private, no-store",
      ...(q.get("download") ? { "content-disposition": `attachment; filename="${name}"` } : {}),
    },
  });
}
