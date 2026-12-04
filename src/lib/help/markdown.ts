// Help centre articles (content/help) are written in a small, fixed subset of markdown. This file turns that text
// into plain data that a React component renders, so no article text ever reaches the page as raw HTML.
// It has no imports on purpose: the content checks run it on every article.

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: Inline[] };

export type Block =
  | { type: "heading"; level: 2 | 3; id: string; text: string }
  | { type: "paragraph"; children: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "tip"; children: Inline[] };

export type Frontmatter = Record<string, string>;

/** Splits the `---` block at the top of a file from the body. A file without one has empty frontmatter. */
export function parseFrontmatter(source: string): { data: Frontmatter; body: string } {
  const text = source.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!match) return { data: {}, body: text };
  const data: Frontmatter = {};
  for (const line of match[1].split("\n")) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    data[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return { data, body: text.slice(match[0].length) };
}

/** A comma-separated frontmatter value as a list, blanks dropped. */
export function listValue(value: string | undefined): string[] {
  return (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

/** The id a heading gets for its #anchor: lowercase words joined by hyphens. */
export function slugify(text: string): string {
  return text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section";
}

/** Only links inside the site, to https sites and to email addresses are kept as links; anything else stays text. */
export function safeHref(href: string): string | null {
  if (/^\/(?!\/)/.test(href)) return href;
  if (/^https:\/\/[^\s/]+/.test(href)) return href;
  if (/^mailto:[^\s@]+@[^\s@]+$/.test(href)) return href;
  return null;
}

/** Bold, code and links inside one line of text. Unclosed markers are left as ordinary text. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let buffer = "";
  const flush = () => {
    if (buffer) out.push({ type: "text", text: buffer });
    buffer = "";
  };
  let i = 0;
  while (i < text.length) {
    if (text.startsWith("**", i)) {
      const end = text.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        out.push({ type: "strong", children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    if (text[i] === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: "code", text: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (text[i] === "[") {
      const close = text.indexOf("](", i + 1);
      const end = close > i ? text.indexOf(")", close + 2) : -1;
      if (close > i + 1 && end > close + 2) {
        const label = text.slice(i + 1, close);
        const href = safeHref(text.slice(close + 2, end).trim());
        flush();
        if (href) out.push({ type: "link", href, children: parseInline(label) });
        else out.push(...parseInline(label));
        i = end + 1;
        continue;
      }
    }
    buffer += text[i];
    i += 1;
  }
  flush();
  return out;
}

const BULLET = /^[-*] +(.*)$/;
const NUMBERED = /^\d+[.)] +(.*)$/;

/** The body of an article as blocks. Headings get unique ids, so the page can link to each section. */
export function parseBlocks(body: string): Block[] {
  const blocks: Block[] = [];
  const used = new Map<string, number>();
  const idFor = (text: string) => {
    const base = slugify(text);
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };

  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let tip: string[] = [];
  const close = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", children: parseInline(paragraph.join(" ")) });
    if (list) blocks.push({ type: "list", ordered: list.ordered, items: list.items.map(parseInline) });
    if (tip.length) blocks.push({ type: "tip", children: parseInline(tip.join(" ")) });
    paragraph = [];
    list = null;
    tip = [];
  };

  for (const raw of body.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) {
      close();
      continue;
    }
    const heading = /^(#{2,3}) +(.+)$/.exec(line);
    if (heading) {
      close();
      const text = heading[2].replace(/#+$/, "").trim();
      blocks.push({ type: "heading", level: heading[1].length as 2 | 3, id: idFor(text), text });
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (!list || list.ordered !== ordered) {
        close();
        list = { ordered, items: [] };
      }
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    if (line.startsWith(">")) {
      if (!tip.length) close();
      tip.push(line.replace(/^>\s?/, ""));
      continue;
    }
    // A plain line right under a list item, indented, carries that item on.
    if (list && /^\s+/.test(raw)) {
      list.items[list.items.length - 1] += ` ${line}`;
      continue;
    }
    if (list || tip.length) close();
    paragraph.push(line);
  }
  close();
  return blocks;
}

/** Inline content as plain words, for search and descriptions. */
export function inlineText(nodes: Inline[]): string {
  return nodes.map((n) => (n.type === "text" || n.type === "code" ? n.text : inlineText(n.children))).join("");
}

/** A whole article as plain text, one block per line. */
export function blocksText(blocks: Block[]): string {
  return blocks
    .map((b) => (b.type === "heading" ? b.text : b.type === "list" ? b.items.map(inlineText).join("\n") : inlineText(b.children)))
    .join("\n");
}
