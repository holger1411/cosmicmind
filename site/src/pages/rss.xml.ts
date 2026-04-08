import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import type { APIContext } from 'astro';
import manifest from '../../../wiki/_manifest.json';

export async function GET(context: APIContext) {
  const entries = await getCollection('wiki', (e) => e.data.publish === true);

  // Wikis are not chronological — sort by updated, then created as a fallback.
  // Drop pages with no date at all rather than pinning them to the epoch.
  const dated = entries
    .map((entry) => {
      const date = entry.data.updated ?? entry.data.created;
      return date ? { entry, date } : null;
    })
    .filter((x): x is { entry: (typeof entries)[number]; date: Date } => x !== null)
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  return rss({
    title: manifest.site.title,
    description: manifest.site.description,
    site: context.site!,
    items: dated.map(({ entry, date }) => ({
      title: entry.data.title,
      pubDate: date,
      description: entry.data.summary ?? '',
      link: `/${entry.id}/`,
      categories: entry.data.tags,
    })),
    customData: '<language>en-us</language>',
  });
}
