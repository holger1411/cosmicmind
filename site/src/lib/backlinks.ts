// Static import: Vite resolves this at build time and inlines the JSON.
// The file must exist at build time — run `npm run manifest` first.
// An empty-object fallback would be nice, but Vite-resolved imports
// can't be optional, so we rely on the build script running first.
import backlinksData from '@wiki/_backlinks.json';

type BacklinkEntry = {
  id: string;
  title: string;
  publish: boolean;
  /** The link stands only in captured text that nobody has reviewed. */
  captured?: true;
};

export type Backlink = {
  id: string;
  title: string;
};

const backlinks = backlinksData as Record<string, BacklinkEntry[]>;

/**
 * Returns the list of published pages that link TO the given entry id.
 * Draft pages as sources are filtered out — we never show a backlink
 * card for a page that isn't reachable on the site.
 */
export function getBacklinksFor(entryId: string): Backlink[] {
  const entries = backlinks[entryId] || [];
  return entries
    .filter((e) => e.publish && !e.captured)
    .map(({ id, title }) => ({ id, title }));
}
