import type { APIRoute } from 'astro';
// Static import: Vite resolves this at build time and inlines the JSON,
// so no runtime file I/O is needed and no path-resolution traps apply.
// Note: the file must exist at build time — run `npm run manifest` first.
import fullManifest from '@wiki/_manifest.json';
import { render } from 'astro:content';
import { getBacklinksFor } from '../lib/backlinks';
import { getPublishedPages } from '../lib/pages';
import { reviewedPart } from '../lib/remark-drop-unreviewed.mjs';

// The scope fields that help an outside agent. Anything else a maintainer
// keeps in _scope.md stays private.
const PUBLIC_SCOPE = ['title', 'subject', 'granularity', 'default_types', 'spinoff_rules', 'in_scope', 'out_of_scope', 'on_out_of_scope', 'tag_namespace_hint'];

type ManifestPage = {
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

export const GET: APIRoute = async ({ site }) => {
  const pages: ManifestPage[] = fullManifest.pages as ManifestPage[];

  // Only published pages for the public version, and strip the publish
  // flag itself — it would always be true on the public side.
  // Counts cover what a visitor sees: no drafts, no unreviewed text.
  const publicEntries = new Map((await getPublishedPages()).map((e) => [e.id, e]));
  const publicPages = await Promise.all(
    pages
      .filter((p) => p.publish && publicEntries.has(p.id))
      .map(async ({ publish: _publish, ...rest }) => {
        const entry = publicEntries.get(rest.id)!;
        const { headings } = await render(entry);
        return {
          ...rest,
          word_count: reviewedPart(entry.body ?? '').split(/\s+/).filter(Boolean).length,
          heading_count: headings.filter((h) => h.depth >= 2 && h.depth <= 4).length,
          backlink_count: getBacklinksFor(rest.id).length,
        };
      }),
  );

  const scope = (fullManifest as { scope?: Record<string, unknown> | null }).scope;

  // Rebuild the tags map from published pages only. Carrying over the
  // full manifest's tags would leak the existence of draft-only tags
  // (e.g. an AI agent would see "film: 1 page" but find no such page).
  const publicTagCounts = new Map<string, number>();
  const publicTagCoOccurrence: Record<string, Record<string, number>> = {};
  for (const page of publicPages) {
    const tags = page.tags ?? [];
    for (const tagA of tags) {
      publicTagCounts.set(tagA, (publicTagCounts.get(tagA) ?? 0) + 1);
      if (!publicTagCoOccurrence[tagA]) publicTagCoOccurrence[tagA] = {};
      for (const tagB of tags) {
        if (tagA === tagB) continue;
        publicTagCoOccurrence[tagA][tagB] =
          (publicTagCoOccurrence[tagA][tagB] ?? 0) + 1;
      }
    }
  }
  const publicTags: Record<string, { count: number; related: string[] }> = {};
  for (const [tag, count] of publicTagCounts) {
    const related = Object.entries(publicTagCoOccurrence[tag] ?? {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([t]) => t);
    publicTags[tag] = { count, related };
  }

  const publicManifest = {
    $schema: fullManifest.$schema,
    generated: fullManifest.generated,
    site: { ...fullManifest.site, url: site?.origin ?? fullManifest.site.url },
    // Scope is part of the public manifest so external AI agents can see
    // what kind of wiki this is (catalog vs. focused) and apply the same
    // granularity logic when proposing additions through other channels.
    scope: scope ? Object.fromEntries(Object.entries(scope).filter(([key]) => PUBLIC_SCOPE.includes(key))) : null,
    stats: {
      total_pages: publicPages.length,
      total_words: publicPages.reduce((sum, p) => sum + p.word_count, 0),
      tag_count: publicTagCounts.size,
    },
    pages: publicPages,
    tags: publicTags,
  };

  return new Response(JSON.stringify(publicManifest, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
