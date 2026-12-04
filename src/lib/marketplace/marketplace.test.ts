// B35: the directory's input handling, without a database.
import { describe, expect, it } from "vitest";
import { LISTING_FIELDS, isListingField } from "./fields";
import { likePattern, normalizeQuery, pageNumber, QUERY_MAX, searchExperts, validateListing } from "./marketplace";

describe("expert search input", () => {
  it("escapes LIKE wildcards and the escape character", () => {
    expect(likePattern("coach")).toBe("%coach%");
    expect(likePattern("100%_off\\")).toBe("%100\\%\\_off\\\\%");
  });

  it("collapses spaces, caps the length and drops empty searches", () => {
    expect(normalizeQuery("  career   coach ")).toBe("career coach");
    expect(normalizeQuery("x".repeat(200))).toHaveLength(QUERY_MAX);
    expect(normalizeQuery("   ")).toBeNull();
    expect(normalizeQuery(["a", "b"])).toBeNull();
    expect(normalizeQuery(undefined)).toBeNull();
  });

  it("reads a page number, defaulting to 1", () => {
    expect(pageNumber("3")).toBe(3);
    expect(pageNumber("0")).toBe(1);
    expect(pageNumber("-2")).toBe(1);
    expect(pageNumber("abc")).toBe(1);
    expect(pageNumber(undefined)).toBe(1);
  });

  it("sends the search, field and paging only as parameters", async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const db = { query: async (sql: string, params: unknown[]) => { calls.push({ sql, params }); return { rows: [] }; } };
    const evil = "x' or 1=1 --";
    await searchExperts(db as never, { query: evil, field: "career", page: 3 });
    expect(calls[0].sql).not.toContain(evil);
    expect(calls[0].params.slice(1)).toEqual(["career", `%${evil}%`, 24, 48]);
    await searchExperts(db as never, { query: "", field: evil });
    expect(calls[1].params.slice(1)).toEqual([null, null, 24, 0]);
  });
});

describe("listing toggle", () => {
  it("needs a field from the list to switch on", () => {
    expect(validateListing({ listed: "on", field: "career" })).toEqual({ ok: true, value: { listed: true, field: "career" } });
    expect(validateListing({ listed: "on", field: "" }).ok).toBe(false);
    expect(validateListing({ listed: "on", field: "crypto" }).ok).toBe(false);
    expect(validateListing({ field: "tech" })).toEqual({ ok: true, value: { listed: false, field: "tech" } });
    expect(validateListing({})).toEqual({ ok: true, value: { listed: false, field: null } });
  });

  it("keeps the field list in step with the database's", () => {
    expect(LISTING_FIELDS.map((f) => f.slug)).toEqual(["career", "tech", "data-ai", "product-design", "business", "marketing", "finance",
      "legal", "health", "fitness-yoga", "psychology", "astrology", "education", "study-abroad", "creative", "other"]);
    expect(isListingField("other")).toBe(true);
    expect(isListingField("Other")).toBe(false);
  });
});
