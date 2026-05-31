import type { CosmicConfig } from './config.ts';
import { collectPages } from './manifest.ts';

export type LinkEdge = { from: string; to: string };

export type CheckReport = {
  mode: 'headless' | 'site';
  brokenLinks: LinkEdge[];
  missingSources: string[]; // page ids without a sources array
  publishedLinkingToDraft: LinkEdge[]; // site mode only, else []
  orphanPublished: string[]; // site mode only, else []
  warnings: string[]; // human-readable summary lines
};

export async function check(config: CosmicConfig): Promise<CheckReport> {
  const c = await collectPages(config);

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
  const orphanPublished =
    config.mode === 'site'
      ? c.pages
          .filter((p) => p.publish && (c.allLinks.get(p.id)?.size ?? 0) === 0)
          .map((p) => p.id)
          .sort()
      : [];

  const warnings: string[] = [];
  if (brokenLinks.length) warnings.push(`${brokenLinks.length} broken internal link(s).`);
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
    warnings,
  };
}
