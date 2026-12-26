import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import type { CosmicConfig } from './config.ts';
import { collectPages, regenerate } from './manifest.ts';
import { yamlString } from './frontmatter.ts';
import { isInstructionFile } from './page-names.ts';

export type NewPageOptions = {
  type: string;
  slug: string;
  title?: string;
  /** Override the near-duplicate guard (never overrides "file exists"). */
  force?: boolean;
  now?: () => string;
};

export type NewPageResult =
  | { status: 'created'; id: string; path: string }
  | { status: 'conflict'; reasons: string[] };

const FOLDER_BY_TYPE: Record<string, string> = {
  entity: 'entities',
  concept: 'concepts',
  topic: 'topics',
  note: 'notes',
};

/** "john-mctiernan" -> "John Mctiernan" (a starting point, not a verdict). */
function humanize(slug: string): string {
  return slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Collapse case/punctuation so "Astro Framework" ≡ "astro-framework". */
function normalize(s: string): string {
  return s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function skeleton(type: string, title: string, today: string): string {
  const fm = [
    '---',
    `title: ${yamlString(title)}`,
    'publish: false',
    `type: ${type}`,
    'tags: []',
    'summary: ""',
    'covers: []',
    'aliases: []',
    `created: ${today}`,
    `updated: ${today}`,
    'sources: []',
    '---',
  ].join('\n');
  if (type === 'note') {
    return `${fm}\n\n<!-- notes are ceremony-free: write away -->\n`;
  }
  return (
    `${fm}\n\n` +
    `<!-- Lead paragraph: self-contained scan of the page, with inline links to its primary cross-references. -->\n\n` +
    `## Quick Reference\n\n` +
    `<!-- 5–10 bullet lines that suffice for routine queries. Hard cap: 10. -->\n`
  );
}

/**
 * Scaffold a conventions-compliant page so neither agent nor human ever
 * hand-types frontmatter. Refuses on near-duplicates (existing title, alias,
 * or slug that normalizes to the same string) unless `force` is set.
 */
export async function newPage(config: CosmicConfig, opts: NewPageOptions): Promise<NewPageResult> {
  const folder = Object.hasOwn(FOLDER_BY_TYPE, opts.type) ? FOLDER_BY_TYPE[opts.type] : undefined;
  if (!folder) {
    return { status: 'conflict', reasons: [`unknown type '${opts.type}' (use entity | concept | topic | note)`] };
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(opts.slug)) {
    return { status: 'conflict', reasons: [`slug '${opts.slug}' is not kebab-case (lowercase, digits, hyphens)`] };
  }
  if (isInstructionFile(`${opts.slug}.md`)) {
    return { status: 'conflict', reasons: [`coding agents load ${opts.slug}.md as instructions; use a longer slug, e.g. '${opts.slug}-model'`] };
  }

  const id = `${folder}/${opts.slug}`;
  const path = join(config.wikiDir, `${id}.md`);
  try {
    await readFile(path);
    return { status: 'conflict', reasons: [`${id}.md already exists`] };
  } catch {
    // good: the file must not exist
  }

  const collected = await collectPages(config);
  if (!opts.force) {
    const wanted = new Set([normalize(opts.slug), normalize(opts.title ?? humanize(opts.slug))]);
    const reasons: string[] = [];
    for (const p of collected.pages) {
      const candidates = [p.title, p.id.split('/').pop() ?? '', ...(p.aliases ?? [])];
      const hit = candidates.find((c) => wanted.has(normalize(c)));
      if (hit) reasons.push(`near-duplicate of ${p.id} (matches '${hit}'); use --force to create anyway`);
    }
    if (reasons.length) return { status: 'conflict', reasons };
  }

  const today = (opts.now ?? (() => new Date().toISOString()))().slice(0, 10);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, skeleton(opts.type, opts.title ?? humanize(opts.slug), today));
  await regenerate(config);
  return { status: 'created', id, path };
}
