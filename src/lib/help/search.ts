// Searching the help centre: every word typed must appear somewhere in the article, and a match in the title counts
// for more than one in the body. Pure, so it is tested without the files.

export type Searchable = { id: string; order: number; title: string; description: string; keywords: string[]; headings: string[]; text: string };

export const QUERY_MAX = 100;

/** The words of a query: lowercase, letters and digits only, words of one letter dropped. */
export function queryWords(query: string): string[] {
  const words = query.slice(0, QUERY_MAX).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/);
  return [...new Set(words.filter((w) => w.length > 1))];
}

const tokens = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

function fieldScore(words: string[], word: string, weight: number): number {
  if (words.includes(word)) return weight;
  return words.some((w) => w.startsWith(word)) ? weight / 2 : 0;
}

/** Articles that match every word of the query, best first. An empty query matches nothing. */
export function searchArticles<T extends Searchable>(articles: T[], query: string, limit = 20): T[] {
  const words = queryWords(query);
  if (words.length === 0) return [];
  const scored: { article: T; score: number }[] = [];
  for (const article of articles) {
    const fields: [string[], number][] = [
      [tokens(article.title), 10],
      [article.keywords.flatMap(tokens), 6],
      [tokens(article.description), 4],
      [article.headings.flatMap(tokens), 3],
      [tokens(article.text), 1],
    ];
    let total = 0;
    let all = true;
    for (const word of words) {
      const score = fields.reduce((sum, [field, weight]) => sum + fieldScore(field, word, weight), 0);
      if (score === 0) {
        all = false;
        break;
      }
      total += score;
    }
    if (all) scored.push({ article, score: total });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.article.order - b.article.order || a.article.id.localeCompare(b.article.id))
    .slice(0, limit)
    .map((s) => s.article);
}
