import { getCollection } from 'astro:content';
import manifest from '@wiki/_manifest.json';

// The CLI's verdict, refreshed before every build. Astro reads frontmatter with
// a parser of its own, so a page is public only if both agree that it is.
const published = new Set(manifest.pages.filter((p) => p.publish === true).map((p) => p.id));

/**
 * The pages visitors may see. Every route takes them from here. A captured
 * page that nobody has reviewed stays out even if its flag says otherwise.
 */
export const getPublishedPages = () =>
  getCollection('wiki', ({ id, data }) => published.has(id) && data.publish === true && data.captured !== 'auto');
