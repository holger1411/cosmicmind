import type { CosmicConfig } from './config.ts';
import { collectPages, buildSidecars, type PageEntry } from './manifest.ts';

export type FindOptions = {
  type?: string;
  /** All given tags must be present (AND). */
  tags?: string[];
  /** Case-insensitive substring over id, title, summary, covers, aliases. */
  query?: string;
};

/**
 * Stage 1 of Progressive Disclosure as a tool call: return only the manifest
 * entries matching the filters, so an agent never has to load the full
 * manifest to find its 3–10 candidate pages.
 */
export async function findPages(config: CosmicConfig, opts: FindOptions): Promise<PageEntry[]> {
  const { manifest } = buildSidecars(await collectPages(config), config);
  const q = opts.query?.toLowerCase();
  return manifest.pages.filter((p) => {
    if (opts.type && p.type !== opts.type) return false;
    if (opts.tags?.length && !opts.tags.every((t) => p.tags?.includes(t))) return false;
    if (q) {
      const hay = [p.id, p.title, p.summary ?? '', ...(p.covers ?? []), ...(p.aliases ?? [])]
        .join('\n')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
