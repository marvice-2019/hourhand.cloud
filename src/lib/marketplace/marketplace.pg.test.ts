// B35: the /experts directory against real Postgres (only with TEST_DATABASE_URL; uses its own database <name>_market).
// Who is listed, what a card carries and what the search matches are all decided by the one query, so they are tested here.
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../../scripts/migrate";
import { getListing, saveListing, searchExperts } from "./marketplace";

const BASE = process.env.TEST_DATABASE_URL;

describe.skipIf(!BASE)("expert directory (Postgres)", () => {
  let pool: pg.Pool;
  const now = new Date("2026-12-01T06:00:00Z");
  const ids: Record<string, string> = {};
  const slugs = async (s: Parameters<typeof searchExperts>[1]) => (await searchExperts(pool, s, now)).experts.map((e) => e.slug);

  beforeAll(async () => {
    const u = new URL(BASE!);
    const name = `${u.pathname.slice(1)}_market`;
    if (!/^[a-z0-9_]*test[a-z0-9_]*$/.test(name)) throw new Error(`TEST_DATABASE_URL must name a test database, got "${name}"`);
    u.pathname = `/${name}`;
    const admin = new URL(BASE!);
    admin.pathname = "/postgres";
    const c = new pg.Client({ connectionString: admin.toString() });
    await c.connect();
    try {
      await c.query(`drop database if exists ${name} with (force)`);
      await c.query(`create database ${name}`);
    } finally {
      await c.end();
    }
    await migrate(u.toString());
    pool = new pg.Pool({ connectionString: u.toString() });
    const host = async (slug: string, o: { name?: string | null; status?: string; deleted?: boolean } = {}) => {
      const { rows: [r] } = await pool.query(
        "insert into users (email, name, slug, review_status, deleted_at) values ($1, $2, $3, $4, $5) returning id",
        [`${slug}@private.example`, o.name === undefined ? slug.replace(/^\w/, (x) => x.toUpperCase()) : o.name, slug, o.status ?? "approved", o.deleted ? now : null]);
      ids[slug] = r.id;
      return r.id as string;
    };
    const service = (u: string, name: string, slug: string, o: { price?: number | null; active?: boolean; hidden?: boolean; position?: number } = {}) => pool.query(
      "insert into event_types (user_id, name, slug, duration_minutes, price_minor, currency, active, hidden, position) values ($1, $2, $3, 60, $4, $5, $6, $7, $8)",
      [u, name, slug, o.price ?? null, o.price ? "INR" : null, o.active ?? true, o.hidden ?? false, o.position ?? 0]);
    const profile = (u: string, p: { headline?: string; area?: string; whatsapp?: string; listed?: boolean; field?: string }) => pool.query(
      "insert into profiles (user_id, headline, area, whatsapp, bio, listed, listing_field) values ($1, $2, $3, $4, 'Private-ish bio', $5, $6)",
      [u, p.headline ?? null, p.area ?? null, p.whatsapp ?? null, p.listed ?? false, p.field ?? null]);

    // Listed, with two paid services, a hidden one and an inactive one.
    const priya = await host("priya", { name: "Priya Raman" });
    await profile(priya, { headline: "Career coach for engineers", area: "Indiranagar, Bengaluru", whatsapp: "+919876543210", listed: true, field: "career" });
    await service(priya, "Mock interview", "mock", { price: 150000, position: 1 });
    await service(priya, "Resume review", "resume", { price: 99900, position: 0 });
    await service(priya, "Hidden VIP retainer", "vip", { price: 100, hidden: true });
    await service(priya, "Old free call", "old", { active: false });
    // Listed, only a product on sale (a link), in another field; its name has LIKE wildcards in it.
    const arjun = await host("arjun", { name: "Arjun 100%_Data" });
    await profile(arjun, { headline: "SQL tutor", listed: true, field: "data-ai" });
    await pool.query("insert into digital_products (host_id, title, slug, price_minor, delivery, link_url, active) values ($1, 'SQL cheat sheet', 'sql', 49900, 'link', 'https://example.com/x', true)", [arjun]);
    // Has services but never switched the listing on.
    const meera = await host("meera");
    await profile(meera, { headline: "Career coach" });
    await service(meera, "Coaching", "coaching", { price: 50000 });
    // Has no profile row at all.
    await service(await host("noprofile"), "Coaching", "coaching", { price: 50000 });
    // Listed but nothing to book or buy (only a hidden service and a product with nothing to deliver).
    const empty = await host("empty");
    await profile(empty, { headline: "Career coach", listed: true, field: "career" });
    await service(empty, "Hidden", "hidden", { price: 100, hidden: true });
    await pool.query("insert into digital_products (host_id, title, slug, price_minor, delivery, active) values ($1, 'Nothing yet', 'nothing', 100, 'file', true)", [empty]);
    // Listed and bookable, but closed, suspended or never approved.
    for (const [slug, o] of [["closed", { deleted: true }], ["suspended", { status: "suspended" }], ["pending", { status: "pending" }]] as const) {
      const u = await host(slug, o);
      await profile(u, { headline: "Career coach", listed: true, field: "career" });
      await service(u, "Coaching", "coaching", { price: 50000 });
    }
    // Listed and bookable, but no name to show.
    const nameless = await host("nameless", { name: "  " });
    await profile(nameless, { headline: "Career coach", listed: true, field: "career" });
    await service(nameless, "Coaching", "coaching", { price: 50000 });
  });

  afterAll(async () => { await pool?.end(); });

  it("lists only hosts who switched it on, have a name, something live, and an open approved account", async () => {
    expect(await slugs({})).toEqual(["arjun", "priya"]);
    expect((await searchExperts(pool, {}, now)).total).toBe(2);
  });

  it("is off by default, on once the host opts in, and off again when they switch it off", async () => {
    expect(await getListing(pool, ids.meera)).toEqual({ listed: false, field: null });
    expect(await getListing(pool, ids.noprofile)).toEqual({ listed: false, field: null });
    await saveListing(pool, ids.meera, { listed: true, field: "career" });
    await saveListing(pool, ids.noprofile, { listed: true, field: "tech" });
    expect(await slugs({})).toEqual(["arjun", "meera", "noprofile", "priya"]);
    await saveListing(pool, ids.meera, { listed: false, field: "career" });
    await saveListing(pool, ids.noprofile, { listed: false, field: "tech" });
    expect(await slugs({})).toEqual(["arjun", "priya"]);
    expect(await getListing(pool, ids.meera)).toEqual({ listed: false, field: "career" });
  });

  it("refuses a listing without a field or with a field outside the list", async () => {
    await expect(pool.query("update profiles set listed = true, listing_field = null where user_id = $1", [ids.meera])).rejects.toThrow();
    await expect(pool.query("update profiles set listing_field = 'crypto' where user_id = $1", [ids.meera])).rejects.toThrow();
  });

  it("carries only what the public page shows: the cheapest live price and up to three live offer titles", async () => {
    const { experts: [arjun, priya] } = await searchExperts(pool, {}, now);
    expect(priya).toEqual({
      slug: "priya", name: "Priya Raman", headline: "Career coach for engineers", area: "Indiranagar, Bengaluru", field: "career",
      photoVersion: null, fromMinor: 99900, currency: "INR", offerTitles: ["Resume review", "Mock interview"],
    });
    expect(arjun.offerTitles).toEqual(["SQL cheat sheet"]);
    const text = JSON.stringify([arjun, priya]);
    for (const hidden of ["private.example", "+919876543210", "Private-ish bio", "Hidden VIP retainer", "Old free call", ids.priya]) expect(text).not.toContain(hidden);
  });

  it("matches the name, the headline and an offer title, case-insensitively", async () => {
    expect(await slugs({ query: "priya" })).toEqual(["priya"]);
    expect(await slugs({ query: "SQL TUTOR" })).toEqual(["arjun"]);
    expect(await slugs({ query: "  mock   interview " })).toEqual(["priya"]);
    expect(await slugs({ query: "cheat sheet" })).toEqual(["arjun"]);
    expect(await slugs({ query: "VIP retainer" })).toEqual([]);
    expect(await slugs({ query: "nothing like this" })).toEqual([]);
  });

  it("treats %, _ and \\ in the search as plain characters", async () => {
    expect(await slugs({ query: "%" })).toEqual(["arjun"]);
    expect(await slugs({ query: "_" })).toEqual(["arjun"]);
    expect(await slugs({ query: "100%_d" })).toEqual(["arjun"]);
    expect(await slugs({ query: "r_y" })).toEqual([]);
    expect(await slugs({ query: "\\" })).toEqual([]);
  });

  it("filters by field and ignores a field that isn't on the list", async () => {
    expect(await slugs({ field: "career" })).toEqual(["priya"]);
    expect(await slugs({ field: "data-ai" })).toEqual(["arjun"]);
    expect(await slugs({ field: "legal" })).toEqual([]);
    expect(await slugs({ field: "career' or 1=1 --" })).toEqual(["arjun", "priya"]);
    expect(await slugs({ field: "career", query: "sql" })).toEqual([]);
  });

  it("pages 24 at a time", async () => {
    expect(await slugs({ page: 2 })).toEqual([]);
  });
});
