import type { CollectionEntry } from 'astro:content';
import { getPublishedPages } from './pages';

/** `C++ / odd` -> `c-odd`: one URL segment, whatever the tag contains. */
const tagSlug = (tag: string) =>
  tag.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'other';

export const tagPath = (tag: string) => `/tags/${encodeURIComponent(tagSlug(tag))}/`;

export type TagGroup = { slug: string; tag: string; entries: CollectionEntry<'wiki'>[] };

/** Tags of published pages with their pages, both in alphabetical order. */
export async function getTags(): Promise<TagGroup[]> {
  const groups = new Map<string, TagGroup>();
  for (const entry of await getPublishedPages()) {
    for (const tag of entry.data.tags ?? []) {
      const slug = tagSlug(tag);
      const group = groups.get(slug) ?? { slug, tag, entries: [] };
      if (!group.entries.includes(entry)) group.entries.push(entry);
      groups.set(slug, group);
    }
  }
  for (const g of groups.values()) g.entries.sort((a, b) => a.data.title.localeCompare(b.data.title));
  return [...groups.values()].sort((a, b) => a.tag.localeCompare(b.tag));
}
