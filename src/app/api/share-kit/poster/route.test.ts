// B34: the share-kit poster route: a real PNG at each size for the signed-in host, nothing for anyone else, and
// nothing on the poster that their public page doesn't show.
import { NextRequest } from "next/server";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Poster } from "@/lib/posters";

const PRIVATE = { email: "priya.private@example.in", whatsapp: "+919876543210", bio: "Private bio line", hidden: "Secret VIP retainer" };
const priya = { id: "00000000-0000-4000-8000-000000000001", email: PRIVATE.email, name: "Priya Raman", slug: "priya", timezone: "Asia/Kolkata", locale: "en" };
const svc = (name: string, slug: string, more: object = {}) =>
  ({ userId: priya.id, name, slug, description: null, durationMinutes: 45, priceMinor: 150000, currency: "INR", active: true, hidden: false, kind: "one_on_one", position: 0, ...more });

let signedIn = true;
vi.mock("@/lib/auth/session", () => ({ getHostContext: async () => (signedIn ? { host: priya, actor: priya, acting: false } : null) }));
vi.mock("@/lib/data", () => ({
  store: { listEventTypes: async () => [svc("Career coaching", "coaching"), svc(PRIVATE.hidden, "vip", { hidden: true, position: 1 })] },
}));
vi.mock("@/lib/auth/auth", () => ({ authEnabled: () => true, resolveBaseUrl: () => "https://hourhand.cloud" }));
vi.mock("@/lib/data/pg-store", () => ({ getPool: () => ({}) }));
vi.mock("@/lib/profile", () => ({
  getProfile: async () => ({ headline: "Career coach", bio: PRIVATE.bio, area: "Bengaluru", whatsapp: PRIVATE.whatsapp, instagram: null, reviewsUrl: null, hasPhoto: false, photoVersion: 0 }),
  photoBySlug: async () => null,
}));

const drawn: { poster: Poster; qr: string | null }[] = [];
vi.mock("@/components/PosterImage", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/PosterImage")>();
  return { PosterImage: (props: { poster: Poster; qr: string | null }) => { drawn.push(props); return createElement(real.PosterImage, props); } };
});

const { GET } = await import("./route");
const get = (query: string) => GET(new NextRequest(`https://hourhand.cloud/api/share-kit/poster?${query}`));
const PNG = [0x89, 0x50, 0x4e, 0x47];

describe("share-kit poster route", () => {
  beforeEach(() => { drawn.length = 0; signedIn = true; });

  it("draws each size as a PNG of that size, with a QR code except on a Story", async () => {
    for (const [format, w, h] of [["story", 1080, 1920], ["post", 1080, 1350], ["square", 1080, 1080], ["print", 1240, 1748]] as const) {
      const r = await get(`format=${format}&theme=night`);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toBe("image/png");
      expect(r.headers.get("cache-control")).toBe("private, no-store");
      const png = new Uint8Array(await r.arrayBuffer());
      expect([...png.slice(0, 4)]).toEqual(PNG);
      const view = new DataView(png.buffer, png.byteOffset);
      expect([view.getUint32(16), view.getUint32(20)]).toEqual([w, h]);
    }
    expect(drawn.map((d) => d.qr === null)).toEqual([true, false, false, false]);
    expect(drawn[1].qr).toMatch(/^data:image\/png;base64,/);
  }, 60_000);

  it("offers a download with a file name", async () => {
    const r = await get("format=post&service=coaching&download=1");
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="hourhand-priya-coaching-post.png"');
    await r.arrayBuffer();
    expect(drawn[0].poster.focus?.name).toBe("Career coaching");
    expect(drawn[0].poster.link).toBe("https://hourhand.cloud/priya/coaching?utm_source=poster&utm_medium=social&utm_campaign=post");
  }, 30_000);

  it("refuses anyone signed out, a made-up size or colour, and a hidden service", async () => {
    signedIn = false;
    expect((await get("format=post")).status).toBe(401);
    signedIn = true;
    expect((await get("format=billboard")).status).toBe(400);
    expect((await get("theme=neon")).status).toBe(400);
    expect((await get("service=../x")).status).toBe(400);
    expect((await get("service=vip")).status).toBe(404);
    expect(drawn).toEqual([]);
  });

  it("never puts private details or hidden services on the poster", async () => {
    await (await get("format=post")).arrayBuffer();
    const text = JSON.stringify(drawn[0].poster);
    for (const secret of Object.values(PRIVATE)) expect(text).not.toContain(secret);
    expect(text).not.toContain("9876543210");
    expect(drawn[0].poster.services).toEqual([{ name: "Career coaching", detail: "45 min · ₹1,500" }]);
  }, 30_000);
});
