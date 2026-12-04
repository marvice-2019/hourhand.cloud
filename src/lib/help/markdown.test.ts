import { describe, expect, it } from "vitest";
import { blocksText, listValue, parseBlocks, parseFrontmatter, parseInline, safeHref, slugify } from "./markdown";

describe("help markdown", () => {
  it("reads frontmatter and leaves the body", () => {
    const { data, body } = parseFrontmatter("---\ntitle: Connect Google: the basics\norder: 20\nrelated: a/b, c/d\n---\nHello\n");
    expect(data.title).toBe("Connect Google: the basics");
    expect(data.order).toBe("20");
    expect(listValue(data.related)).toEqual(["a/b", "c/d"]);
    expect(body).toBe("Hello\n");
  });

  it("treats a file without frontmatter as all body", () => {
    expect(parseFrontmatter("Just text")).toEqual({ data: {}, body: "Just text" });
  });

  it("parses bold, code and links, and leaves unclosed markers as text", () => {
    expect(parseInline("Press **Save** then copy `abc` and see [this](/help/x/y).")).toEqual([
      { type: "text", text: "Press " },
      { type: "strong", children: [{ type: "text", text: "Save" }] },
      { type: "text", text: " then copy " },
      { type: "code", text: "abc" },
      { type: "text", text: " and see " },
      { type: "link", href: "/help/x/y", children: [{ type: "text", text: "this" }] },
      { type: "text", text: "." },
    ]);
    expect(parseInline("2 ** 3 and a ` tick")).toEqual([{ type: "text", text: "2 ** 3 and a ` tick" }]);
  });

  it("keeps only safe links", () => {
    expect(safeHref("/dashboard/calendars")).toBe("/dashboard/calendars");
    expect(safeHref("https://myaccount.google.com")).toBe("https://myaccount.google.com");
    expect(safeHref("mailto:support@hourhand.cloud")).toBe("mailto:support@hourhand.cloud");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("//evil.example")).toBeNull();
    expect(safeHref("http://plain.example")).toBeNull();
    expect(parseInline("[click](javascript:void)")).toEqual([{ type: "text", text: "click" }]);
  });

  it("splits a body into headings, paragraphs, lists and tips", () => {
    const blocks = parseBlocks("Intro line one\nline two.\n\n## How it works\nText.\n\n1. First\n2. Second\n   carried on\n- Bullet\n\n> A tip\n\n### Detail\n## How it works\n");
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "heading", "paragraph", "list", "list", "tip", "heading", "heading"]);
    expect(blocks[0]).toEqual({ type: "paragraph", children: [{ type: "text", text: "Intro line one line two." }] });
    expect(blocks[3]).toMatchObject({ type: "list", ordered: true, items: [[{ type: "text", text: "First" }], [{ type: "text", text: "Second carried on" }]] });
    expect(blocks[4]).toMatchObject({ type: "list", ordered: false });
    expect(blocks.filter((b) => b.type === "heading").map((b) => (b.type === "heading" ? b.id : ""))).toEqual(["how-it-works", "detail", "how-it-works-2"]);
    expect(blocksText(blocks)).toContain("Second carried on");
  });

  it("never lets raw HTML through as markup", () => {
    const blocks = parseBlocks("<script>alert(1)</script>");
    expect(blocks).toEqual([{ type: "paragraph", children: [{ type: "text", text: "<script>alert(1)</script>" }] }]);
  });

  it("makes stable heading ids", () => {
    expect(slugify("If something goes wrong")).toBe("if-something-goes-wrong");
    expect(slugify("Café & UPI")).toBe("cafe-upi");
    expect(slugify("!!!")).toBe("section");
  });
});
