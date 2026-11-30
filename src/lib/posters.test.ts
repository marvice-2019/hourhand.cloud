// B34: share-kit poster content (pure, no database or image rendering).
import { describe, expect, it } from "vitest";
import { isPosterFormat, isPosterTheme, POSTER_FORMATS, poster, posterLink, posterServices, whatsappLink } from "./posters";

const svc = (name: string, slug: string, more: object = {}) => ({
  name, slug, description: null as string | null, durationMinutes: 45, priceMinor: 150_000 as number | null, currency: "INR" as string | null,
  active: true, hidden: false, kind: "one_on_one", position: 0, ...more,
});
const services = [
  svc("Mock interview", "mock", { position: 2 }),
  svc("Career coaching", "coaching", { position: 1, description: "One hour   on your CV\nand next steps." }),
  svc("Secret retainer", "secret", { hidden: true }),
  svc("Paused class", "paused", { active: false }),
  svc("One-off chat", "chat", { kind: "one_off" }),
  svc("Intro call", "intro", { position: 3, priceMinor: null, currency: null, durationMinutes: 15 }),
  svc("Group class", "group", { position: 4, kind: "group" }),
];
const base = { base: "https://hourhand.cloud/", host: { name: "Priya Raman", slug: "priya" }, profile: { headline: "Career coach", area: "Bengaluru" }, photo: null, services };

describe("posters", () => {
  it("knows its sizes and colours, and nothing else", () => {
    expect(Object.keys(POSTER_FORMATS)).toEqual(["story", "post", "square", "print"]);
    expect([isPosterFormat("story"), isPosterFormat("print"), isPosterFormat("toString"), isPosterFormat(undefined)]).toEqual([true, true, false, false]);
    expect([isPosterTheme("warm"), isPosterTheme("night"), isPosterTheme("constructor")]).toEqual([true, true, false]);
    expect(POSTER_FORMATS.story.qr).toBe(false);
  });

  it("lists only services a guest can book, in page order", () => {
    expect(posterServices(services).map((s) => s.slug)).toEqual(["coaching", "mock", "intro", "group"]);
  });

  it("tags the poster link so analytics can count it", () => {
    expect(posterLink("https://hourhand.cloud/", "priya", null, "print"))
      .toBe("https://hourhand.cloud/priya?utm_source=poster&utm_medium=offline&utm_campaign=print");
    expect(posterLink("https://hourhand.cloud", "priya", "coaching", "story"))
      .toBe("https://hourhand.cloud/priya/coaching?utm_source=poster&utm_medium=social&utm_campaign=story");
    expect(whatsappLink("https://hourhand.cloud", "priya", null)).toBe("https://hourhand.cloud/priya?utm_source=whatsapp&utm_medium=social");
  });

  it("draws the whole page with the first three services", () => {
    const p = poster({ ...base, service: null, format: "post", theme: "warm" })!;
    expect(p).toMatchObject({ name: "Priya Raman", initials: "PR", headline: "Career coach", area: "Bengaluru", photo: null, focus: null, linkText: "hourhand.cloud/priya" });
    expect(p.services).toEqual([
      { name: "Career coaching", detail: "45 min · ₹1,500" }, { name: "Mock interview", detail: "45 min · ₹1,500" }, { name: "Intro call", detail: "15 min · Free" },
    ]);
  });

  it("makes one service the subject, and refuses one a guest can't book", () => {
    const p = poster({ ...base, service: "coaching", format: "square", theme: "bold" })!;
    expect(p.focus).toEqual({ name: "Career coaching", detail: "45 min · ₹1,500", description: "One hour on your CV and next steps." });
    expect(p.services).toEqual([]);
    expect(p.linkText).toBe("hourhand.cloud/priya/coaching");
    expect(p.link).toContain("/priya/coaching?utm_source=poster");
    for (const hidden of ["secret", "paused", "chat", "nope"]) expect(poster({ ...base, service: hidden, format: "post", theme: "warm" })).toBeNull();
  });

  it("draws a PNG or JPEG photo, and initials for anything else", () => {
    const png = poster({ ...base, photo: { mime: "image/png", data: new Uint8Array([1, 2, 3]) }, service: null, format: "post", theme: "warm" })!;
    expect(png.photo).toBe("data:image/png;base64,AQID");
    expect(poster({ ...base, photo: { mime: "image/webp", data: new Uint8Array([1]) }, service: null, format: "post", theme: "warm" })!.photo).toBeNull();
    expect(poster({ ...base, host: { name: "Arun", slug: "arun" }, service: null, format: "post", theme: "warm" })!.initials).toBe("AR");
  });
});
