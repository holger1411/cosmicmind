import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import matter from 'gray-matter';
import GithubSlugger from 'github-slugger';
import type { CosmicConfig } from './config.ts';

export type Scope = {
  title?: string;
  subject?: string;
  granularity?: string;
  default_types?: Record<string, string>;
  spinoff_rules?: string[];
  in_scope?: string[];
  out_of_scope?: string[];
  on_out_of_scope?: string;
  tag_namespace_hint?: string;
  proactive_suggestion?: string;
};

export type PageEntry = {
  id: string;
  title: string;
  type?: string;
  tags?: string[];
  summary?: string;
  covers?: string[];
  aliases?: string[];
  created?: string;
  updated?: string;
  word_count: number;
  heading_count: number;
  backlink_count: number;
  has_sources: boolean;
  publish: boolean;
};

export type Heading = { level: number; slug: string; text: string };
export type TocMap = Record<string, Heading[]>;
export type BacklinkMap = Record<
  string,
  Array<{ id: string; title: string; publish: boolean }>
>;

export type Collected = {
  scope: Scope | null;
  pages: PageEntry[];
  pageById: Map<string, PageEntry>;
  allLinks: Map<string, Set<string>>; // targetId -> set of sourceIds
  tagCounts: Map<string, number>;
  tocMap: TocMap;
};

export type ManifestData = {
  $schema: string;
  generated: string;
  site: { title: string; description: string; url: string };
  scope: Scope | null;
  stats: {
    total_pages: number;
    published: number;
    drafts: number;
    total_words: number;
    tag_count: number;
  };
  pages: PageEntry[];
  tags: Record<string, { count: number; related: string[] }>;
};

export type Sidecars = {
  manifest: ManifestData;
  backlinks: BacklinkMap;
  toc: TocMap;
};

async function loadScope(wikiDir: string): Promise<Scope | null> {
  try {
    const raw = await readFile(join(wikiDir, '_scope.md'), 'utf-8');
    return matter(raw).data as Scope;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

async function walkMarkdownFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    if (entry.name === 'assets') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkMarkdownFiles(full)));
    } else if (entry.name.endsWith('.md') && entry.name !== 'log.md') {
      files.push(full);
    }
  }
  return files;
}

function normalizeLinkPath(linkPath: string, currentId: string): string {
  const [pathPart] = linkPath.split('#');
  let cleaned = pathPart.replace(/\.md$/, '').replace(/^\.\//, '');
  if (!cleaned.startsWith('/')) {
    const currentDir = currentId.split('/').slice(0, -1).join('/');
    const segments = (currentDir ? `${currentDir}/${cleaned}` : cleaned).split('/');
    const resolved: string[] = [];
    for (const seg of segments) {
      if (seg === '..') resolved.pop();
      else if (seg && seg !== '.') resolved.push(seg);
    }
    cleaned = resolved.join('/');
  }
  return cleaned.replace(/^\//, '');
}

function normaliseDate(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string') return value;
  return String(value);
}

/** Strip inline markdown from a heading so its slug matches rehype-slug's. */
export function cleanHeadingText(text: string): string {
  return text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

function extractHeadings(body: string): Heading[] {
  const segments = body.split(/^```[^\n]*\n/m);
  const outsideCode = segments.filter((_, i) => i % 2 === 0).join('\n');
  const headingRe = /^(#{2,4})\s+(.+?)\s*$/gm;
  const slugger = new GithubSlugger();
  const headings: Heading[] = [];
  for (const match of outsideCode.matchAll(headingRe)) {
    const level = match[1].length;
    const text = cleanHeadingText(match[2]);
    if (!text) continue;
    headings.push({ level, slug: slugger.slug(text), text });
  }
  return headings;
}

const linkPattern = /\[([^\]]*)\]\(([^)\s]+\.md(?:#[^)]*)?)\)/g;

/** Pass 1: read every file, collect frontmatter, links, tags, headings. */
export async function collectPages(config: CosmicConfig): Promise<Collected> {
  const scope = await loadScope(config.wikiDir);
  const files = await walkMarkdownFiles(config.wikiDir);
  const pages: PageEntry[] = [];
  const allLinks = new Map<string, Set<string>>();
  const tagCounts = new Map<string, number>();
  const tocMap: TocMap = {};

  for (const file of files) {
    const raw = await readFile(file, 'utf-8');
    const parsed = matter(raw);
    const data = parsed.data as Record<string, unknown>;
    const body = parsed.content;

    const id = relative(config.wikiDir, file).replace(/\\/g, '/').replace(/\.md$/, '');
    if (id.startsWith('_')) continue;

    const headings = extractHeadings(body);
    if (headings.length > 0) tocMap[id] = headings;

    for (const match of body.matchAll(linkPattern)) {
      const targetRaw = match[2];
      if (/^[a-z][a-z0-9+.-]*:/i.test(targetRaw)) continue;
      const targetId = normalizeLinkPath(targetRaw, id);
      if (!targetId) continue;
      if (!allLinks.has(targetId)) allLinks.set(targetId, new Set());
      allLinks.get(targetId)!.add(id);
    }

    const tags = Array.isArray(data.tags) ? (data.tags as string[]) : [];
    for (const tag of tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);

    // Omit absent optional fields entirely (no `key: undefined`) so the
    // in-memory entry is deep-equal to its JSON.stringify/parse round-trip.
    const created = normaliseDate(data.created);
    const updated = normaliseDate(data.updated);
    pages.push({
      id,
      title: typeof data.title === 'string' ? data.title : id,
      ...(typeof data.type === 'string' ? { type: data.type } : {}),
      ...(tags.length > 0 ? { tags } : {}),
      ...(typeof data.summary === 'string' ? { summary: data.summary } : {}),
      ...(Array.isArray(data.covers) ? { covers: data.covers as string[] } : {}),
      ...(Array.isArray(data.aliases) ? { aliases: data.aliases as string[] } : {}),
      ...(created ? { created } : {}),
      ...(updated ? { updated } : {}),
      word_count: body.trim().split(/\s+/).filter(Boolean).length,
      heading_count: headings.length,
      backlink_count: 0,
      has_sources: Array.isArray(data.sources) && data.sources.length > 0,
      publish: data.publish === true,
    });
  }

  const pageById = new Map(pages.map((p) => [p.id, p]));
  return { scope, pages, pageById, allLinks, tagCounts, tocMap };
}

/** Pass 2+3: build the three sidecar objects from a Collected result. */
export function buildSidecars(c: Collected, config: CosmicConfig): Sidecars {
  const backlinks: BacklinkMap = {};
  for (const [targetId, sourceIds] of c.allLinks.entries()) {
    if (!c.pageById.has(targetId)) continue; // drop broken links
    const sources = [...sourceIds]
      .map((sid) => {
        const src = c.pageById.get(sid);
        return src ? { id: src.id, title: src.title, publish: src.publish } : null;
      })
      .filter((x): x is { id: string; title: string; publish: boolean } => x !== null)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (sources.length > 0) backlinks[targetId] = sources;
  }

  const tagCoOccurrence: Record<string, Record<string, number>> = {};
  for (const page of c.pages) {
    if (!page.tags) continue;
    for (const tagA of page.tags) {
      if (!tagCoOccurrence[tagA]) tagCoOccurrence[tagA] = {};
      for (const tagB of page.tags) {
        if (tagA === tagB) continue;
        tagCoOccurrence[tagA][tagB] = (tagCoOccurrence[tagA][tagB] ?? 0) + 1;
      }
    }
  }

  const tags: Record<string, { count: number; related: string[] }> = {};
  for (const [tag, count] of c.tagCounts.entries()) {
    const related = Object.entries(tagCoOccurrence[tag] ?? {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([t]) => t);
    tags[tag] = { count, related };
  }

  const sortedPages = c.pages
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => ({ ...p, backlink_count: c.allLinks.get(p.id)?.size ?? 0 }));
  const scope = c.scope;

  const manifest: ManifestData = {
    $schema: 'https://cosmicmind.dev/manifest-schema.json',
    generated: new Date().toISOString(),
    site: {
      title: scope?.title ?? process.env.SITE_TITLE ?? 'CosmicMind Wiki',
      description:
        scope?.subject ??
        process.env.SITE_DESCRIPTION ??
        'A CosmicMind-powered LLM-maintained wiki',
      url: process.env.SITE_URL ?? 'https://your-wiki.example.com',
    },
    scope,
    stats: {
      total_pages: c.pages.length,
      published: c.pages.filter((p) => p.publish).length,
      drafts: c.pages.filter((p) => !p.publish).length,
      total_words: c.pages.reduce((sum, p) => sum + p.word_count, 0),
      tag_count: c.tagCounts.size,
    },
    pages: sortedPages,
    tags,
  };

  return { manifest, backlinks, toc: c.tocMap };
}

/** Write the three sidecar files into config.wikiDir. */
export async function writeSidecars(config: CosmicConfig, s: Sidecars): Promise<void> {
  await writeFile(join(config.wikiDir, '_manifest.json'), JSON.stringify(s.manifest, null, 2));
  await writeFile(join(config.wikiDir, '_backlinks.json'), JSON.stringify(s.backlinks, null, 2));
  await writeFile(join(config.wikiDir, '_toc.json'), JSON.stringify(s.toc, null, 2));
}
