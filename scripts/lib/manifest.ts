import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, posix, relative } from 'node:path';
import { splitCaptured } from './capture-guards.ts';
import { SITE_URL_PLACEHOLDER, type CosmicConfig } from './config.ts';
import { parseFrontmatter, schemaIssues } from './frontmatter.ts';
import { parseMarkdown } from './markdown.ts';
import { isSectionLevel } from './section.ts';
import { messageOf, readText } from './text.ts';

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
  /** Written by `capture` and not yet reviewed by a human. */
  captured?: true;
};

/** A page whose frontmatter could not be read. It is still indexed, by id. */
export type PageProblem = { id: string; message: string };
/** A link with an #anchor to a wiki page. */
export type AnchorLink = { from: string; to: string; anchor: string };
/** A link to a file that is not a wiki page; `path` is relative to the wiki. */
export type FileLink = { from: string; path: string };

export type Heading = { level: number; slug: string; text: string };
export type TocMap = Record<string, Heading[]>;
/** `captured`: the link stands only in text that awaits review. */
export type Backlink = { id: string; title: string; publish: boolean; captured?: true };
export type BacklinkMap = Record<string, Backlink[]>;

export type Collected = {
  scope: Scope | null;
  pages: PageEntry[];
  pageById: Map<string, PageEntry>;
  allLinks: Map<string, Set<string>>; // targetId -> set of sourceIds
  reviewedLinks: Map<string, Set<string>>; // the same, without captured text
  tagCounts: Map<string, number>;
  tocMap: TocMap;
  capturedAdditions: Set<string>; // pages with text below the capture marker
  problems: PageProblem[];
  schemaIssues: PageProblem[];
  anchorLinks: AnchorLink[];
  fileLinks: FileLink[];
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
    const { data, error } = parseFrontmatter(raw);
    if (error) throw new Error(`${join(wikiDir, '_scope.md')}: ${error}`);
    return data as Scope;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

/** `<wiki>/concepts/foo.md` -> `concepts/foo` */
export const pageId = (config: CosmicConfig, file: string) =>
  relative(config.wikiDir, file).replace(/\\/g, '/').replace(/\.md$/, '');

/** Every wiki page file: no dotfiles, `_` files, assets, or the root log.md. */
export async function walkMarkdownFiles(dir: string, root = dir): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    if (entry.name === 'assets') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkMarkdownFiles(full, root)));
    } else if (entry.name.endsWith('.md') && !(entry.name === 'log.md' && dir === root)) {
      files.push(full);
    }
  }
  return files;
}

/**
 * Resolve a link target against the page it is on, to a path relative to the
 * wiki root. A leading `/` means the wiki root. A result that starts with
 * `../` points outside the wiki.
 */
export function resolveLink(pathPart: string, fromId: string): string {
  let decoded = pathPart;
  try {
    decoded = decodeURIComponent(pathPart);
  } catch {
    // a stray % is a literal character
  }
  return decoded.startsWith('/')
    ? posix.normalize(decoded).slice(1)
    : posix.normalize(posix.join(posix.dirname(fromId), decoded));
}

function normaliseDate(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string') return value;
  return String(value);
}

/** YAML turns `[2026, yes]` into numbers and booleans; the index holds text. */
function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v) => v !== null && typeof v !== 'object').map(String))];
}

/** A record that is safe to index with any page id or tag, `constructor` included. */
const byId = <T>(entries: Record<string, T> = {}): Record<string, T> => Object.assign(Object.create(null), entries);

const countWords = (body: string) => body.trim().split(/\s+/).filter(Boolean).length;

/**
 * The page index for queries, without parsing every body. Frontmatter is
 * always read fresh, so titles, tags and summaries are never out of date.
 * Headings and backlink counts come from the sidecars for pages whose word
 * count still matches; other pages are parsed. Without sidecars, or when
 * pages were added or removed since, this is a full collect: a new page may
 * be the target of links that were broken until now.
 */
export async function loadIndex(config: CosmicConfig): Promise<{ pages: PageEntry[]; toc: TocMap }> {
  let known: Map<string, PageEntry>;
  let toc: TocMap;
  let backlinks: BacklinkMap;
  try {
    const manifest = JSON.parse(await readFile(join(config.wikiDir, '_manifest.json'), 'utf-8')) as ManifestData;
    known = new Map(manifest.pages.map((p) => [p.id, p]));
    toc = byId(JSON.parse(await readFile(join(config.wikiDir, '_toc.json'), 'utf-8')) as TocMap);
    backlinks = byId(JSON.parse(await readFile(join(config.wikiDir, '_backlinks.json'), 'utf-8')) as BacklinkMap);
    const ids = (await walkMarkdownFiles(config.wikiDir)).map((f) => pageId(config, f));
    if (ids.length !== known.size || !ids.every((id) => known.has(id))) throw new Error('pages were added or removed');
  } catch {
    const sidecars = buildSidecars(await collectPages(config), config);
    return { pages: sidecars.manifest.pages, toc: sidecars.toc };
  }
  const unchanged = new Set<string>();
  const collected = await collectPages(config, (id, body) => {
    if (known.get(id)?.word_count !== countWords(body)) return null;
    unchanged.add(id);
    return toc[id] ?? [];
  });
  // Links of unchanged pages from the sidecar, of the others as just parsed.
  const incoming = (id: string) =>
    (backlinks[id] ?? []).filter((b) => unchanged.has(b.id)).length + (collected.allLinks.get(id)?.size ?? 0);
  const pages = collected.pages
    .map((p) => ({ ...p, backlink_count: incoming(p.id) }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return { pages, toc: collected.tocMap };
}

/**
 * Pass 1: read every file, collect frontmatter, links, tags, headings.
 * `knownHeadings` may supply a page's headings to skip parsing its body, in
 * which case its links are not collected either.
 */
export async function collectPages(
  config: CosmicConfig,
  knownHeadings: (id: string, body: string) => Heading[] | null = () => null,
): Promise<Collected> {
  const scope = await loadScope(config.wikiDir);
  const files = await walkMarkdownFiles(config.wikiDir);
  const pages: PageEntry[] = [];
  const allLinks = new Map<string, Set<string>>();
  const reviewedLinks = new Map<string, Set<string>>();
  const tagCounts = new Map<string, number>();
  const tocMap: TocMap = byId();
  const capturedAdditions = new Set<string>();
  const problems: PageProblem[] = [];
  const pageSchemaIssues: PageProblem[] = [];
  const anchorLinks: AnchorLink[] = [];
  const fileLinks: FileLink[] = [];

  for (const file of files) {
    const id = pageId(config, file);
    let raw = '';
    let unreadable: string | undefined;
    try {
      raw = await readText(file);
    } catch (err) {
      unreadable = messageOf(err);
    }
    const { data, body, error = unreadable, present } = parseFrontmatter(raw);
    if (error) problems.push({ id, message: error });
    else if (!present) pageSchemaIssues.push({ id, message: 'has no frontmatter' });
    else for (const message of schemaIssues(data)) pageSchemaIssues.push({ id, message });

    const known = knownHeadings(id, body);
    const markdown = known ? { headings: [], links: [] } : parseMarkdown(body);
    const headings =
      known ??
      markdown.headings
        .filter((h) => isSectionLevel(h.level))
        .map(({ level, slug, text }) => ({ level, slug, text }));
    if (headings.length > 0) tocMap[id] = headings;

    const { reviewed, captured } = splitCaptured(body);
    if (captured !== null) capturedAdditions.add(id);
    const links: Array<{ url: string; isCaptured: boolean }> = known
      ? []
      : captured === null
        ? markdown.links.map((url) => ({ url, isCaptured: false }))
        : [
            ...parseMarkdown(reviewed).links.map((url) => ({ url, isCaptured: false })),
            ...parseMarkdown(captured).links.map((url) => ({ url, isCaptured: true })),
          ];
    for (const { url, isCaptured } of links) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')) continue;
      const [, pathPart, anchor] = url.match(/^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/) ?? [];
      if (!pathPart) {
        if (anchor) anchorLinks.push({ from: id, to: id, anchor });
        continue;
      }
      // `/all/` and the like address the site, not a file in the wiki.
      if (pathPart.startsWith('/') && !pathPart.endsWith('.md')) continue;
      const target = resolveLink(pathPart, id);
      const isPage =
        target.endsWith('.md') && target !== 'log.md' && !target.split('/').some((seg) => seg === '..' || /^[_.]/.test(seg));
      if (!isPage) {
        fileLinks.push({ from: id, path: target });
        continue;
      }
      const targetId = target.replace(/\.md$/, '');
      if (anchor) anchorLinks.push({ from: id, to: targetId, anchor });
      if (targetId === id) continue; // a page is not its own backlink
      for (const map of isCaptured ? [allLinks] : [allLinks, reviewedLinks]) {
        if (!map.has(targetId)) map.set(targetId, new Set());
        map.get(targetId)!.add(id);
      }
    }

    const tags = textList(data.tags);
    const covers = textList(data.covers);
    const aliases = textList(data.aliases);
    for (const tag of tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);

    // Omit absent optional fields entirely (no `key: undefined`) so the
    // in-memory entry is deep-equal to its JSON.stringify/parse round-trip.
    const created = normaliseDate(data.created);
    const updated = normaliseDate(data.updated);
    pages.push({
      id,
      title: ['string', 'number'].includes(typeof data.title) ? String(data.title) : id,
      ...(typeof data.type === 'string' ? { type: data.type } : {}),
      ...(tags.length > 0 ? { tags } : {}),
      ...(typeof data.summary === 'string' ? { summary: data.summary } : {}),
      ...(covers.length > 0 ? { covers } : {}),
      ...(aliases.length > 0 ? { aliases } : {}),
      ...(created ? { created } : {}),
      ...(updated ? { updated } : {}),
      word_count: countWords(body),
      heading_count: headings.length,
      backlink_count: 0,
      has_sources: Array.isArray(data.sources) && data.sources.length > 0,
      // Unreviewed pages are never public, whatever their flag says.
      publish: data.publish === true && data.captured !== 'auto',
      ...(data.captured === 'auto' ? { captured: true as const } : {}),
    });
  }

  const pageById = new Map(pages.map((p) => [p.id, p]));
  return {
    scope,
    pages,
    pageById,
    allLinks,
    reviewedLinks,
    tagCounts,
    tocMap,
    capturedAdditions,
    problems,
    schemaIssues: pageSchemaIssues,
    anchorLinks,
    fileLinks,
  };
}

/** Pass 2+3: build the three sidecar objects from a Collected result. */
export function buildSidecars(c: Collected, config: CosmicConfig): Sidecars {
  const backlinks: BacklinkMap = {};
  for (const [targetId, sourceIds] of c.allLinks.entries()) {
    if (!c.pageById.has(targetId)) continue; // drop broken links
    const sources = [...sourceIds]
      .map((sid) => {
        const src = c.pageById.get(sid);
        if (!src) return null;
        const captured = !c.reviewedLinks.get(targetId)?.has(sid);
        return { id: src.id, title: src.title, publish: src.publish, ...(captured ? { captured: true as const } : {}) };
      })
      .filter((x): x is Backlink => x !== null)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (sources.length > 0) backlinks[targetId] = sources;
  }

  const tagCoOccurrence: Record<string, Record<string, number>> = byId();
  for (const page of c.pages) {
    if (!page.tags) continue;
    for (const tagA of page.tags) {
      if (!tagCoOccurrence[tagA]) tagCoOccurrence[tagA] = byId();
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
    $schema: 'https://cosmicmind-wiki.vercel.app/manifest.schema.json',
    generated: new Date().toISOString(),
    site: {
      title: scope?.title ?? process.env.SITE_TITLE ?? 'CosmicMind Wiki',
      description:
        scope?.subject ??
        process.env.SITE_DESCRIPTION ??
        'A CosmicMind-powered LLM-maintained wiki',
      url: process.env.SITE_URL ?? config.site.url ?? SITE_URL_PLACEHOLDER,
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

  return { manifest, backlinks, toc: { ...c.tocMap } };
}

/**
 * Write the three sidecar files into config.wikiDir. Files whose content is
 * unchanged are left alone (`generated` does not count as a change), so a
 * regeneration that found nothing new leaves a clean git tree.
 */
export async function writeSidecars(config: CosmicConfig, s: Sidecars): Promise<void> {
  const read = async (name: string) => {
    try {
      return await readFile(join(config.wikiDir, name), 'utf-8');
    } catch {
      return null;
    }
  };
  const write = async (name: string, next: string, same: (old: string) => boolean) => {
    const old = await read(name);
    if (old === null || !same(old)) await writeFile(join(config.wikiDir, name), next);
  };
  const withoutTimestamp = (json: string) => json.replace(/^  "generated": "[^"]*",?$/m, '');
  const manifest = JSON.stringify(s.manifest, null, 2);
  const backlinks = JSON.stringify(s.backlinks, null, 2);
  const toc = JSON.stringify(s.toc, null, 2);
  await write('_manifest.json', manifest, (old) => withoutTimestamp(old) === withoutTimestamp(manifest));
  await write('_backlinks.json', backlinks, (old) => old === backlinks);
  await write('_toc.json', toc, (old) => old === toc);
}

/** Read the wiki and bring its sidecars up to date. */
export async function regenerate(config: CosmicConfig): Promise<{ collected: Collected; sidecars: Sidecars }> {
  const collected = await collectPages(config);
  const sidecars = buildSidecars(collected, config);
  await writeSidecars(config, sidecars);
  return { collected, sidecars };
}
