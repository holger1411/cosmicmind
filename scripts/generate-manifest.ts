#!/usr/bin/env tsx
/**
 * CosmicMind manifest generator.
 *
 * Walks wiki/**\/*.md and produces two sibling files:
 *
 *   wiki/_manifest.json   — the AI discovery index (per-page signals)
 *   wiki/_backlinks.json  — full backlink map: { targetId: [{id, title, publish}] }
 *
 * Both files are regenerated from scratch every run. The site reads
 * them via import.meta.url, so the script is the single source of truth
 * for link extraction, backlink counts, tag co-occurrence, and stats.
 *
 * Run with: npm run manifest
 */

import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import GithubSlugger from 'github-slugger';

// Resolve paths relative to the repo root (parent of scripts/).
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const WIKI_DIR = join(REPO_ROOT, 'wiki');
const MANIFEST_PATH = join(WIKI_DIR, '_manifest.json');
const BACKLINKS_PATH = join(WIKI_DIR, '_backlinks.json');
const TOC_PATH = join(WIKI_DIR, '_toc.json');
const SCOPE_PATH = join(WIKI_DIR, '_scope.md');

type Scope = {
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

async function loadScope(): Promise<Scope | null> {
  try {
    const raw = await readFile(SCOPE_PATH, 'utf-8');
    const parsed = matter(raw);
    return parsed.data as Scope;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

type PageEntry = {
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

type Heading = {
  level: number;
  slug: string;
  text: string;
};

type TocMap = Record<string, Heading[]>;

type BacklinkMap = Record<
  string,
  Array<{ id: string; title: string; publish: boolean }>
>;

async function walkMarkdownFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    // Skip hidden files, generated files, and assets.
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

/**
 * Normalise a markdown link target (e.g. "./foo.md" in concepts/bar.md)
 * to a wiki entry id ("concepts/foo"). Only handles repo-internal
 * relative links; absolute URLs should already be filtered out.
 */
function normalizeLinkPath(linkPath: string, currentId: string): string {
  // Strip anchor first
  const [pathPart] = linkPath.split('#');
  let cleaned = pathPart.replace(/\.md$/, '').replace(/^\.\//, '');

  if (!cleaned.startsWith('/')) {
    const currentDir = currentId.split('/').slice(0, -1).join('/');
    // Resolve ".." segments manually
    const segments = (currentDir ? `${currentDir}/${cleaned}` : cleaned).split('/');
    const resolved: string[] = [];
    for (const seg of segments) {
      if (seg === '..' ) resolved.pop();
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

/**
 * Extract H2-H4 headings from a markdown body. Skips fenced code blocks
 * (so a `## comment` inside a python code sample is not picked up).
 * Uses GithubSlugger so the resulting anchor IDs match what `rehype-slug`
 * produces on the rendered site, including duplicate handling.
 */
function extractHeadings(body: string): Heading[] {
  // Strip fenced code blocks: alternate segments split on ``` lines.
  // Even-indexed segments are outside code blocks, odd-indexed are inside.
  const segments = body.split(/^```[^\n]*\n/m);
  const outsideCode = segments.filter((_, i) => i % 2 === 0).join('\n');

  const headingRe = /^(#{2,4})\s+(.+?)\s*$/gm;
  const slugger = new GithubSlugger();
  const headings: Heading[] = [];
  for (const match of outsideCode.matchAll(headingRe)) {
    const level = match[1].length;
    // Strip basic markdown formatting from the heading text
    const text = match[2]
      .replace(/`([^`]+)`/g, '$1') // inline code
      .replace(/\*\*([^*]+)\*\*/g, '$1') // bold
      .replace(/\*([^*]+)\*/g, '$1') // italic
      .replace(/_([^_]+)_/g, '$1') // underscore italic
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // link text
      .trim();
    if (!text) continue;
    headings.push({ level, slug: slugger.slug(text), text });
  }
  return headings;
}

async function generateManifest() {
  const scope = await loadScope();
  const files = await walkMarkdownFiles(WIKI_DIR);
  const pages: PageEntry[] = [];
  // targetId -> Set<sourceId>
  const allLinks = new Map<string, Set<string>>();
  const tagCounts = new Map<string, number>();
  const tocMap: TocMap = {};

  // Pattern for [text](path.md) and [text](path.md#anchor)
  const linkPattern = /\[([^\]]*)\]\(([^)\s]+\.md(?:#[^)]*)?)\)/g;

  // Pass 1: read every file, collect frontmatter + links + tags + headings
  for (const file of files) {
    const raw = await readFile(file, 'utf-8');
    const parsed = matter(raw);
    const data = parsed.data as Record<string, unknown>;
    const body = parsed.content;

    // id is the path relative to wiki/ without the .md suffix
    const id = relative(WIKI_DIR, file).replace(/\\/g, '/').replace(/\.md$/, '');

    // Skip anything in top-level _manifests/ etc.
    if (id.startsWith('_')) continue;

    // Extract section structure (TOC) for this page
    const headings = extractHeadings(body);
    if (headings.length > 0) tocMap[id] = headings;

    // Extract every markdown link to a .md file and record the reverse edge
    for (const match of body.matchAll(linkPattern)) {
      const targetRaw = match[2];
      // Absolute links like http(s):// or mailto: — let the remark plugin
      // handle them. We only track internal .md cross-references.
      if (/^[a-z][a-z0-9+.-]*:/i.test(targetRaw)) continue;

      const targetId = normalizeLinkPath(targetRaw, id);
      if (!targetId) continue;
      if (!allLinks.has(targetId)) allLinks.set(targetId, new Set());
      allLinks.get(targetId)!.add(id);
    }

    const tags = Array.isArray(data.tags) ? (data.tags as string[]) : [];
    for (const tag of tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }

    pages.push({
      id,
      title: typeof data.title === 'string' ? data.title : id,
      type: typeof data.type === 'string' ? data.type : undefined,
      tags: tags.length > 0 ? tags : undefined,
      summary: typeof data.summary === 'string' ? data.summary : undefined,
      covers: Array.isArray(data.covers) ? (data.covers as string[]) : undefined,
      aliases: Array.isArray(data.aliases) ? (data.aliases as string[]) : undefined,
      created: normaliseDate(data.created),
      updated: normaliseDate(data.updated),
      word_count: body.trim().split(/\s+/).filter(Boolean).length,
      heading_count: headings.length,
      backlink_count: 0, // set in pass 2
      has_sources: Array.isArray(data.sources) && data.sources.length > 0,
      publish: data.publish === true,
    });
  }

  // Pass 2: fill backlink counts
  for (const page of pages) {
    page.backlink_count = allLinks.get(page.id)?.size ?? 0;
  }

  // Pass 3: build the full backlinks map for site/src/lib/backlinks.ts.
  // Only keep links whose target is a real page (broken links are dropped).
  const pageById = new Map(pages.map((p) => [p.id, p]));
  const backlinksMap: BacklinkMap = {};
  for (const [targetId, sourceIds] of allLinks.entries()) {
    if (!pageById.has(targetId)) continue; // drop broken links
    const sources = [...sourceIds]
      .map((sid) => {
        const src = pageById.get(sid);
        return src
          ? { id: src.id, title: src.title, publish: src.publish }
          : null;
      })
      .filter(
        (x): x is { id: string; title: string; publish: boolean } => x !== null,
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    if (sources.length > 0) backlinksMap[targetId] = sources;
  }

  // Tag co-occurrence: top 5 tags that most often share a page with a given tag
  const tagCoOccurrence: Record<string, Record<string, number>> = {};
  for (const page of pages) {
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
  for (const [tag, count] of tagCounts.entries()) {
    const related = Object.entries(tagCoOccurrence[tag] ?? {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([t]) => t);
    tags[tag] = { count, related };
  }

  const sortedPages = pages
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id));

  const manifest = {
    $schema: 'https://cosmicmind.dev/manifest-schema.json',
    generated: new Date().toISOString(),
    site: {
      // Scope file is the source of truth for title/description if present.
      // Falls back to env vars, then to bare defaults.
      title:
        scope?.title ?? process.env.SITE_TITLE ?? 'CosmicMind Wiki',
      description:
        scope?.subject ??
        process.env.SITE_DESCRIPTION ??
        'A CosmicMind-powered LLM-maintained wiki',
      url: process.env.SITE_URL ?? 'https://your-wiki.example.com',
    },
    // Full scope rules, exposed so external AI consumers can see exactly
    // what this wiki is for and how granularly it should be treated.
    // null when no _scope.md exists yet (early-stage / experimental wikis).
    scope,
    stats: {
      total_pages: pages.length,
      published: pages.filter((p) => p.publish).length,
      drafts: pages.filter((p) => !p.publish).length,
      total_words: pages.reduce((sum, p) => sum + p.word_count, 0),
      tag_count: tagCounts.size,
    },
    pages: sortedPages,
    tags,
  };

  await writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  await writeFile(BACKLINKS_PATH, JSON.stringify(backlinksMap, null, 2));
  await writeFile(TOC_PATH, JSON.stringify(tocMap, null, 2));

  const totalHeadings = Object.values(tocMap).reduce(
    (sum, hs) => sum + hs.length,
    0,
  );
  console.log(
    `Manifest generated: ${pages.length} pages ` +
      `(${manifest.stats.published} published, ${manifest.stats.drafts} drafts), ` +
      `${tagCounts.size} tags, ${Object.keys(backlinksMap).length} backlink targets, ` +
      `${totalHeadings} headings across ${Object.keys(tocMap).length} pages` +
      (scope ? `, scope: "${scope.title}"` : ', no scope set'),
  );
}

generateManifest().catch((err) => {
  console.error('Failed to generate manifest:', err);
  process.exit(1);
});
