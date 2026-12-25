import { parseFrontmatter } from './frontmatter.ts';
import { parseMarkdown } from './markdown.ts';

/** Heading levels that are addressable, in the TOC sidecar and by `section`. */
export const isSectionLevel = (level: number) => level >= 2 && level <= 4;

/** All addressable section slugs of a page, in document order. */
export function listSectionSlugs(raw: string): string[] {
  return parseMarkdown(parseFrontmatter(raw).body)
    .headings.filter((h) => isSectionLevel(h.level))
    .map((h) => h.slug);
}

/**
 * Stage 3's section-targeted read as a tool call: the section runs from its
 * heading to the next heading of the same or higher level (subsections are
 * included), or to EOF. Returns null when the slug doesn't exist.
 */
export function extractSection(raw: string, slug: string): string | null {
  const { body } = parseFrontmatter(raw);
  const { headings } = parseMarkdown(body);
  const idx = headings.findIndex((h) => h.slug === slug && isSectionLevel(h.level));
  if (idx === -1) return null;
  const lines = body.split('\n');
  const next = headings.slice(idx + 1).find((h) => h.level <= headings[idx].level);
  return lines.slice(headings[idx].line, next?.line ?? lines.length).join('\n').trimEnd() + '\n';
}
