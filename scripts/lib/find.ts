import type { CosmicConfig } from './config.ts';
import { loadIndex, type PageEntry } from './manifest.ts';

export type FindOptions = {
  type?: string;
  /** All given tags must be present (AND). */
  tags?: string[];
  /** Words to look for, case-insensitive. Best matches first. */
  query?: string;
};

export type FindResult = {
  pages: PageEntry[];
  /** True when no page matched every word and these match only some. */
  partial: boolean;
};

const PARTIAL_LIMIT = 10;

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Stage 1 of Progressive Disclosure as a tool call: return only the manifest
 * entries matching the filters, so an agent never has to load the full
 * manifest to find its 3–10 candidate pages.
 *
 * Every word of the query must occur somewhere in a page's metadata or
 * headings. A question asked in natural language rarely meets that, so if no
 * page does, the best partial matches are returned and marked as such.
 */
export async function findPages(config: CosmicConfig, opts: FindOptions): Promise<FindResult> {
  const { pages: all, toc } = await loadIndex(config);
  const pages = all.filter(
    (p) => (!opts.type || p.type === opts.type) && (opts.tags ?? []).every((t) => p.tags?.includes(t)),
  );
  const terms = [...new Set(words(opts.query ?? ''))];
  if (terms.length === 0) return { pages: opts.query?.trim() ? [] : pages, partial: false };

  const indexed = pages.map((page) => ({
    page,
    // Where a word is found says how much the page is about it.
    fields: (
      [
        [8, [page.title, ...(page.aliases ?? [])].join('\n')],
        [6, page.id],
        [5, (page.tags ?? []).join('\n')],
        [4, (page.covers ?? []).join('\n')],
        [3, page.summary ?? ''],
        [2, (toc[page.id] ?? []).map((h) => h.text).join('\n')],
      ] as Array<[number, string]>
    ).map(([weight, text]) => ({ weight, text: text.toLowerCase(), words: new Set(words(text)) })),
  }));
  const perTerm = terms.map((term) => {
    const scores = indexed.map(({ fields }) =>
      Math.max(0, ...fields.map((f) => (f.words.has(term) ? f.weight : f.text.includes(term) ? f.weight / 2 : 0))),
    );
    // A word that is on every page says nothing about which page to read.
    const rarity = Math.log(1 + pages.length / Math.max(1, scores.filter((s) => s > 0).length));
    return { term, scores, rarity };
  });
  const byScore = (a: { page: PageEntry; score: number }, b: { page: PageEntry; score: number }) =>
    b.score - a.score || a.page.id.localeCompare(b.page.id);
  const rank = (subset: typeof perTerm) =>
    indexed
      .map(({ page }, i) => ({ page, score: subset.reduce((sum, t) => sum + t.scores[i] * t.rarity, 0) }))
      .sort(byScore);

  const full = new Set(indexed.filter((_, i) => perTerm.every((t) => t.scores[i] > 0)).map(({ page }) => page));
  if (full.size > 0) return { pages: rank(perTerm).map((r) => r.page).filter((p) => full.has(p)), partial: false };

  // Short words ("the", "to") occur inside other words everywhere.
  const partial = rank(perTerm.filter((t) => t.term.length > 3))
    .filter((r) => r.score > 0)
    .slice(0, PARTIAL_LIMIT);
  return { pages: partial.map((r) => r.page), partial: partial.length > 0 };
}
