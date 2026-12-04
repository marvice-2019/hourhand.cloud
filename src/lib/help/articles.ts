import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { HELP_CATEGORIES, type HelpCategory } from "./categories";
import { blocksText, listValue, parseBlocks, parseFrontmatter, type Block } from "./markdown";

// Help centre articles live as markdown files in content/help/<category>/<slug>.md, so anyone can edit one without
// touching code. They are read once per server process; a deploy brings new text.

export type HelpArticle = {
  /** "<category>/<slug>", the id used in `related:` lists. */
  id: string;
  category: string;
  slug: string;
  title: string;
  description: string;
  order: number;
  keywords: string[];
  related: string[];
  blocks: Block[];
  headings: string[];
  /** The article as plain text, for search. */
  text: string;
  href: string;
};

export const HELP_DIR = path.join(process.cwd(), "content", "help");

/** One article from its file text. Missing title or description is an error: the content checks catch it before a deploy. */
export function parseArticle(category: string, slug: string, source: string): HelpArticle {
  const { data, body } = parseFrontmatter(source);
  if (!data.title) throw new Error(`content/help/${category}/${slug}.md has no title`);
  if (!data.description) throw new Error(`content/help/${category}/${slug}.md has no description`);
  const blocks = parseBlocks(body);
  const order = Number.parseInt(data.order ?? "", 10);
  return {
    id: `${category}/${slug}`,
    category,
    slug,
    title: data.title,
    description: data.description,
    order: Number.isFinite(order) ? order : 1000,
    keywords: listValue(data.keywords),
    related: listValue(data.related),
    blocks,
    headings: blocks.flatMap((b) => (b.type === "heading" ? [b.text] : [])),
    text: blocksText(blocks),
    href: `/help/${category}/${slug}`,
  };
}

/** Every article in a folder of category folders, in category order and then by `order`. */
export function readArticles(dir: string = HELP_DIR): HelpArticle[] {
  const out: HelpArticle[] = [];
  for (const category of HELP_CATEGORIES) {
    const folder = path.join(dir, category.slug);
    if (!existsSync(folder)) continue;
    const files = readdirSync(folder).filter((f) => f.endsWith(".md")).sort();
    const articles = files.map((f) => parseArticle(category.slug, f.slice(0, -3), readFileSync(path.join(folder, f), "utf8")));
    out.push(...articles.sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug)));
  }
  return out;
}

let cache: HelpArticle[] | undefined;

export function allArticles(): HelpArticle[] {
  cache ??= readArticles();
  return cache;
}

export function articlesIn(category: string): HelpArticle[] {
  return allArticles().filter((a) => a.category === category);
}

export function findArticle(category: string, slug: string): HelpArticle | undefined {
  return allArticles().find((a) => a.category === category && a.slug === slug);
}

/** Categories that have at least one article, each with its articles. */
export function categoriesWithArticles(): { category: HelpCategory; articles: HelpArticle[] }[] {
  return HELP_CATEGORIES.map((category) => ({ category, articles: articlesIn(category.slug) })).filter((c) => c.articles.length > 0);
}

/** The related articles that exist; ids that point nowhere are left out (the content checks report them). */
export function relatedArticles(article: HelpArticle): HelpArticle[] {
  const all = allArticles();
  return article.related.flatMap((id) => all.filter((a) => a.id === id));
}
