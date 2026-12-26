import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { CosmicConfig } from './config.ts';
import { SUMMARY_MAX_CHARS, parseFrontmatter } from './frontmatter.ts';
import { collectPages, type AnchorLink, type PageProblem } from './manifest.ts';
import { isInstructionFile } from './page-names.ts';
import { parseMarkdown } from './markdown.ts';
import { extractSection } from './section.ts';

export type LinkEdge = { from: string; to: string };

export type CheckReport = {
  mode: 'headless' | 'site';
  /** Defects: the wiki is wrong or the site will not build. */
  errors: string[];
  /** Advisory findings a maintainer should look at. */
  warnings: string[];
  problems: PageProblem[]; // unreadable frontmatter
  schemaIssues: PageProblem[]; // frontmatter the site build rejects
  brokenLinks: LinkEdge[]; // to pages or files that do not exist
  brokenAnchors: AnchorLink[]; // page exists, heading does not
  linksOffSite: LinkEdge[]; // site mode only: files the site does not publish
  unreviewed: string[]; // pages holding captured text nobody has approved
  missingSources: string[]; // page ids without a sources array
  publishedLinkingToDraft: LinkEdge[]; // site mode only, else []
  orphanPublished: string[]; // site mode only, else []
  // Deterministic lint checks (mode-independent; named after CLAUDE.md's
  // lint operation so the agent can map findings 1:1):
  missingQuickRef: string[]; // entity/concept/topic pages without ## Quick Reference
  quickRefBloat: Array<{ id: string; lines: number }>; // Quick Reference > 10 lines
  summaryMissing: string[]; // entity/concept/topic pages without a summary
  summaryOverlong: string[]; // any page whose summary exceeds 200 chars
  tagIssues: string[]; // human-readable tag-chaos findings
  stale: string[]; // updated > 90 days ago AND has incoming links
  orphans: string[]; // no incoming links, topic pages exempt
  openContradictions: number; // ledger entries with Status: open
};

export type CheckOptions = {
  /** Injectable clock for the stale check (defaults to the real now). */
  now?: Date;
};

const QUICK_REF_TYPES = new Set(['entity', 'concept', 'topic']);
const STALE_AFTER_MS = 90 * 24 * 60 * 60 * 1000;
const QUICK_REF_MAX_LINES = 10;

function tagChaos(tags: string[]): string[] {
  const issues: string[] = [];
  for (const tag of tags) {
    if (tag !== tag.toLowerCase()) issues.push(`tag '${tag}' is not lowercase`);
    if (/[ _]/.test(tag)) issues.push(`tag '${tag}' is not kebab-case`);
  }
  const set = new Set(tags);
  for (const tag of tags) {
    if (set.has(`${tag}s`)) issues.push(`tags '${tag}' and '${tag}s' look like singular/plural duplicates`);
  }
  const byLower = new Map<string, string[]>();
  for (const tag of tags) {
    const k = tag.toLowerCase();
    byLower.set(k, [...(byLower.get(k) ?? []), tag]);
  }
  for (const variants of byLower.values()) {
    if (variants.length > 1) issues.push(`tags ${variants.map((v) => `'${v}'`).join(' and ')} differ only in casing`);
  }
  return issues;
}

async function countOpenContradictions(wikiDir: string): Promise<number> {
  try {
    const ledger = await readFile(join(wikiDir, '_contradictions.md'), 'utf-8');
    // Code blocks are blanked: the ledger documents its own entry format.
    return [...parseMarkdown(parseFrontmatter(ledger).body).prose.matchAll(/^\s*-\s*\*\*Status:\*\*\s*open\b/gim)].length;
  } catch {
    return 0;
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

const byEdge = (a: LinkEdge, b: LinkEdge) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to);

export async function check(config: CosmicConfig, opts: CheckOptions = {}): Promise<CheckReport> {
  const c = await collectPages(config);
  const now = opts.now ?? new Date();

  const brokenLinks: LinkEdge[] = [];
  const publishedLinkingToDraft: LinkEdge[] = [];
  for (const [targetId, sourceIds] of c.allLinks.entries()) {
    const target = c.pageById.get(targetId);
    for (const from of sourceIds) {
      if (!target) {
        brokenLinks.push({ from, to: targetId });
        continue;
      }
      if (config.mode === 'site') {
        const src = c.pageById.get(from);
        if (src?.publish && !target.publish) {
          publishedLinkingToDraft.push({ from, to: targetId });
        }
      }
    }
  }

  // Links to files that are not pages (raw sources, images, _scope.md): fine
  // as long as the file is there. The site publishes none of them.
  const linksOffSite: LinkEdge[] = [];
  for (const { from, path } of c.fileLinks) {
    if (!(await exists(join(config.wikiDir, path)))) brokenLinks.push({ from, to: path });
    else if (config.mode === 'site' && c.pageById.get(from)?.publish && !/\.(?:png|jpe?g|gif|svg|webp|avif)$/i.test(path))
      linksOffSite.push({ from, to: path });
  }

  const brokenAnchors = c.anchorLinks.filter(
    ({ to, anchor }) => c.pageById.has(to) && !(c.tocMap[to] ?? []).some((h) => h.slug === anchor),
  );

  const missingSources = c.pages
    .filter((p) => !p.has_sources)
    .map((p) => p.id)
    .sort();

  // allLinks maps target->sources, so .get(p.id).size = number of pages linking TO p (its backlink count).
  const incoming = (id: string) => c.allLinks.get(id)?.size ?? 0;

  const orphanPublished =
    config.mode === 'site'
      ? c.pages
          .filter((p) => p.publish && incoming(p.id) === 0)
          .map((p) => p.id)
          .sort()
      : [];

  const quickRefPages = c.pages.filter((p) => p.type && QUICK_REF_TYPES.has(p.type));

  const missingQuickRef = quickRefPages
    .filter((p) => !(c.tocMap[p.id] ?? []).some((h) => h.slug === 'quick-reference'))
    .map((p) => p.id)
    .sort();

  const quickRefBloat: Array<{ id: string; lines: number }> = [];
  for (const p of quickRefPages) {
    if (missingQuickRef.includes(p.id)) continue;
    const raw = await readFile(join(config.wikiDir, `${p.id}.md`), 'utf-8');
    const section = extractSection(raw, 'quick-reference');
    if (!section) continue;
    const lines = section.split('\n').slice(1).filter((l) => l.trim() !== '').length;
    if (lines > QUICK_REF_MAX_LINES) quickRefBloat.push({ id: p.id, lines });
  }
  quickRefBloat.sort((a, b) => a.id.localeCompare(b.id));

  const summaryMissing = quickRefPages
    .filter((p) => !p.summary)
    .map((p) => p.id)
    .sort();
  const summaryOverlong = c.pages
    .filter((p) => p.summary && p.summary.length > SUMMARY_MAX_CHARS)
    .map((p) => p.id)
    .sort();

  const tagIssues = tagChaos([...c.tagCounts.keys()]);

  const stale = c.pages
    .filter((p) => {
      if (!p.updated || incoming(p.id) === 0) return false;
      const updated = Date.parse(p.updated);
      return Number.isFinite(updated) && now.getTime() - updated > STALE_AFTER_MS;
    })
    .map((p) => p.id)
    .sort();

  const orphans = c.pages
    .filter((p) => p.type !== 'topic' && incoming(p.id) === 0)
    .map((p) => p.id)
    .sort();

  const openContradictions = await countOpenContradictions(config.wikiDir);

  const unreviewed = c.pages
    .filter((p) => p.captured || c.capturedAdditions.has(p.id))
    .map((p) => p.id)
    .sort();

  const errors: string[] = [];
  const warnings: string[] = [];
  for (const p of c.problems) errors.push(`${p.id}: ${p.message}.`);
  if (brokenLinks.length) errors.push(`${brokenLinks.length} broken internal link(s).`);
  // Astro validates every page, drafts included, and stops at the first bad one.
  if (config.mode === 'site') for (const p of c.schemaIssues) errors.push(`${p.id}: ${p.message} (the site will not build).`);
  else for (const p of c.schemaIssues) if (!/^summary is over/.test(p.message)) warnings.push(`${p.id}: ${p.message}.`);
  if (brokenAnchors.length)
    warnings.push(
      `${brokenAnchors.length} link(s) to a heading that does not exist: ${brokenAnchors.map((a) => `${a.from} -> ${a.to}#${a.anchor}`).join(', ')}.`,
    );
  if (unreviewed.length)
    warnings.push(`${unreviewed.length} page(s) with captured text to review: ${unreviewed.join(', ')}.`);
  if (missingQuickRef.length)
    warnings.push(`${missingQuickRef.length} page(s) missing a Quick Reference section: ${missingQuickRef.join(', ')}.`);
  if (quickRefBloat.length)
    warnings.push(
      `${quickRefBloat.length} Quick Reference(s) over ${QUICK_REF_MAX_LINES} lines: ${quickRefBloat.map((q) => `${q.id} (${q.lines})`).join(', ')}.`,
    );
  if (summaryMissing.length)
    warnings.push(`${summaryMissing.length} page(s) without a summary: ${summaryMissing.join(', ')}.`);
  if (summaryOverlong.length)
    warnings.push(`${summaryOverlong.length} summary(ies) over ${SUMMARY_MAX_CHARS} chars: ${summaryOverlong.join(', ')}.`);
  const loaded = c.pages.filter((p) => isInstructionFile(`${p.id}.md`)).map((p) => p.id);
  if (loaded.length) warnings.push(`${loaded.length} page(s) that coding agents load as instructions because of the file name; rename them: ${loaded.join(', ')}.`);
  for (const issue of tagIssues) warnings.push(`tag-chaos: ${issue}.`);
  if (stale.length)
    warnings.push(`${stale.length} stale page(s) (updated >90 days ago, with incoming links): ${stale.join(', ')}.`);
  if (orphans.length)
    warnings.push(`${orphans.length} page(s) with no incoming links (topics exempt): ${orphans.join(', ')}.`);
  if (openContradictions)
    warnings.push(`${openContradictions} open contradiction(s) in wiki/_contradictions.md.`);
  if (config.mode === 'site') {
    if (publishedLinkingToDraft.length)
      warnings.push(
        `${publishedLinkingToDraft.length} link(s) from published pages to drafts (shown as plain text): ${publishedLinkingToDraft.map((l) => `${l.from} -> ${l.to}`).join(', ')}.`,
      );
    if (linksOffSite.length)
      warnings.push(
        `${linksOffSite.length} link(s) to files the site does not publish (shown as plain text): ${linksOffSite.map((l) => `${l.from} -> ${l.to}`).join(', ')}.`,
      );
    if (orphanPublished.length)
      warnings.push(`${orphanPublished.length} published page(s) have no backlinks: ${orphanPublished.join(', ')}.`);
    const publishedNoSources = c.pages.filter((p) => p.publish && !p.has_sources).map((p) => p.id).sort();
    if (publishedNoSources.length)
      warnings.push(`${publishedNoSources.length} published page(s) have no sources: ${publishedNoSources.join(', ')}.`);
  }

  return {
    mode: config.mode,
    errors,
    warnings,
    problems: c.problems,
    schemaIssues: c.schemaIssues,
    brokenLinks: brokenLinks.sort(byEdge),
    brokenAnchors,
    linksOffSite: linksOffSite.sort(byEdge),
    unreviewed,
    missingSources,
    publishedLinkingToDraft: publishedLinkingToDraft.sort(byEdge),
    orphanPublished,
    missingQuickRef,
    quickRefBloat,
    summaryMissing,
    summaryOverlong,
    tagIssues,
    stale,
    orphans,
    openContradictions,
  };
}
