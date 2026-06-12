import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CosmicConfig } from './config.ts';
import { collectPages } from './manifest.ts';
import { extractSection } from './section.ts';

export type LinkEdge = { from: string; to: string };

export type CheckReport = {
  mode: 'headless' | 'site';
  brokenLinks: LinkEdge[];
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
  warnings: string[]; // human-readable summary lines
};

export type CheckOptions = {
  /** Injectable clock for the stale check (defaults to the real now). */
  now?: Date;
};

const QUICK_REF_TYPES = new Set(['entity', 'concept', 'topic']);
const STALE_AFTER_MS = 90 * 24 * 60 * 60 * 1000;
const SUMMARY_MAX_CHARS = 200;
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
    return [...ledger.matchAll(/^\s*-\s*\*\*Status:\*\*\s*open\b/gim)].length;
  } catch {
    return 0;
  }
}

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

  const warnings: string[] = [];
  if (brokenLinks.length) warnings.push(`${brokenLinks.length} broken internal link(s).`);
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
  for (const issue of tagIssues) warnings.push(`tag-chaos: ${issue}.`);
  if (stale.length)
    warnings.push(`${stale.length} stale page(s) (updated >90 days ago, with incoming links): ${stale.join(', ')}.`);
  if (orphans.length)
    warnings.push(`${orphans.length} page(s) with no incoming links (topics exempt): ${orphans.join(', ')}.`);
  if (openContradictions)
    warnings.push(`${openContradictions} open contradiction(s) in wiki/_contradictions.md.`);
  if (config.mode === 'site') {
    if (publishedLinkingToDraft.length)
      warnings.push(`${publishedLinkingToDraft.length} published page(s) link to drafts.`);
    if (orphanPublished.length)
      warnings.push(`${orphanPublished.length} published page(s) have no backlinks.`);
    const publishedNoSources = c.pages.filter((p) => p.publish && !p.has_sources).length;
    if (publishedNoSources) warnings.push(`${publishedNoSources} published page(s) have no sources.`);
  }

  return {
    mode: config.mode,
    brokenLinks: brokenLinks.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to)),
    missingSources,
    publishedLinkingToDraft: publishedLinkingToDraft.sort(
      (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
    ),
    orphanPublished,
    missingQuickRef,
    quickRefBloat,
    summaryMissing,
    summaryOverlong,
    tagIssues,
    stale,
    orphans,
    openContradictions,
    warnings,
  };
}
