import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HELP_DIR, readArticles } from "./articles";
import { HELP_CATEGORIES } from "./categories";
import type { Inline } from "./markdown";

// Checks every article in content/help, so a broken link or a missing field fails CI instead of the live page.
const articles = readArticles(HELP_DIR);
const ids = new Set(articles.map((a) => a.id));

function links(nodes: Inline[]): string[] {
  return nodes.flatMap((n) => (n.type === "link" ? [n.href, ...links(n.children)] : n.type === "strong" ? links(n.children) : []));
}

describe("help centre content", () => {
  it("has articles in every category", () => {
    for (const category of HELP_CATEGORIES) expect(articles.some((a) => a.category === category.slug), category.slug).toBe(true);
  });

  it("has only known category folders and markdown files", () => {
    const folders = readdirSync(HELP_DIR).filter((f) => !f.startsWith("."));
    expect(folders.filter((f) => !HELP_CATEGORIES.some((c) => c.slug === f))).toEqual([]);
    for (const folder of folders) {
      for (const file of readdirSync(path.join(HELP_DIR, folder))) expect(file, `${folder}/${file}`).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*\.md$/);
    }
  });

  it("gives every article a title, a short description and some sections", () => {
    for (const a of articles) {
      expect(a.title.length, a.id).toBeGreaterThan(3);
      expect(a.description.length, a.id).toBeLessThanOrEqual(160);
      expect(a.blocks.some((b) => b.type === "heading" && b.level === 2), a.id).toBe(true);
    }
  });

  it("uses unique titles", () => {
    const titles = articles.map((a) => a.title.toLowerCase());
    expect(titles.filter((t, i) => titles.indexOf(t) !== i)).toEqual([]);
  });

  it("points related articles and help links at articles that exist", () => {
    const broken: string[] = [];
    for (const a of articles) {
      for (const id of a.related) if (!ids.has(id) || id === a.id) broken.push(`${a.id} related ${id}`);
      const hrefs = a.blocks.flatMap((b) => (b.type === "list" ? b.items.flatMap(links) : b.type === "heading" ? [] : links(b.children)));
      for (const href of hrefs) {
        const target = href.split("#")[0];
        if (target.startsWith("/help/") && !ids.has(target.slice("/help/".length))) broken.push(`${a.id} links ${href}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it("links dashboard screens that exist", () => {
    const missing: string[] = [];
    for (const a of articles) {
      const hrefs = a.blocks.flatMap((b) => (b.type === "list" ? b.items.flatMap(links) : b.type === "heading" ? [] : links(b.children)));
      for (const href of hrefs.filter((h) => h.startsWith("/dashboard"))) {
        const route = href.split(/[?#]/)[0].replace(/\/$/, "");
        if (!existsSync(path.join(process.cwd(), "src", "app", route, "page.tsx"))) missing.push(`${a.id} links ${href}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("keeps to the supported markdown", () => {
    const problems: string[] = [];
    for (const a of articles) {
      const source = readFileSync(path.join(HELP_DIR, a.category, `${a.slug}.md`), "utf8");
      const body = source.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/`[^`\n]*`/g, "");
      if (/^#\s/m.test(body)) problems.push(`${a.id}: a level-one heading (the title is the page's only h1)`);
      if (/^\s*\|.*\|\s*$/m.test(body)) problems.push(`${a.id}: a table`);
      if (/!\[/.test(body)) problems.push(`${a.id}: an image`);
      if (/<\/?[a-z][^>]*>/i.test(body)) problems.push(`${a.id}: HTML`);
      if (/—/.test(source)) problems.push(`${a.id}: an em dash`);
    }
    expect(problems).toEqual([]);
  });
});
