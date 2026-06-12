import matter from 'gray-matter';
import GithubSlugger from 'github-slugger';
import { cleanHeadingText } from './manifest.ts';

type Located = { slug: string; level: number; line: number };

/**
 * Same heading detection as the TOC sidecar (levels 2–4, code fences
 * excluded, github-slugger slugs), but with line positions so a section can
 * be cut out of the file.
 */
function locateHeadings(body: string): { lines: string[]; headings: Located[] } {
  const lines = body.split('\n');
  const slugger = new GithubSlugger();
  const headings: Located[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^```/.test(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = lines[i].match(/^(#{2,4})\s+(.+?)\s*$/);
    if (!m) continue;
    const text = cleanHeadingText(m[2]);
    if (!text) continue;
    headings.push({ slug: slugger.slug(text), level: m[1].length, line: i });
  }
  return { lines, headings };
}

/** All addressable section slugs of a page, in document order. */
export function listSectionSlugs(raw: string): string[] {
  return locateHeadings(matter(raw).content).headings.map((h) => h.slug);
}

/**
 * Stage 3's section-targeted read as a tool call: the section runs from its
 * heading to the next heading of the same or higher level (subsections are
 * included), or to EOF. Returns null when the slug doesn't exist.
 */
export function extractSection(raw: string, slug: string): string | null {
  const { lines, headings } = locateHeadings(matter(raw).content);
  const idx = headings.findIndex((h) => h.slug === slug);
  if (idx === -1) return null;
  const start = headings[idx];
  const next = headings.slice(idx + 1).find((h) => h.level <= start.level);
  const end = next ? next.line : lines.length;
  return lines.slice(start.line, end).join('\n').trimEnd() + '\n';
}
