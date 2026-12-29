import { getPublishedPages } from './pages';

type Item = string | { page: string; label?: string };
export type NavLink = { id: string; href: string; label: string; title: string; summary?: string };
export type NavGroup = { title: string; links: NavLink[] };

// Set by astro.config.mjs from `site.nav` in cosmicmind.config.json.
const chapters: { title: string; pages: Item[] }[] = JSON.parse(process.env.COSMICMIND_NAV || '[]');

const BY_TYPE: [type: string, title: string][] = [
  ['topic', 'Topics'], ['concept', 'Concepts'], ['note', 'Notes'], ['entity', 'Entities'],
];

/**
 * The chapters from the config, then every published page they do not name,
 * grouped by type. So a new page is in the sidebar without anyone listing it,
 * and a draft is never there, even if the config names it.
 */
export async function getNav(): Promise<NavGroup[]> {
  const rest = new Map((await getPublishedPages()).map((e) => [e.id, e]));
  const groups: NavGroup[] = [];
  const add = (title: string, id: string, label?: string) => {
    const entry = rest.get(id);
    if (!entry) return;
    rest.delete(id);
    let group = groups.find((g) => g.title === title);
    if (!group) groups.push((group = { title, links: [] }));
    group.links.push({ id, href: `/${encodeURI(id)}/`, label: label ?? entry.data.title, title: entry.data.title, summary: entry.data.summary });
  };

  for (const { title, pages } of chapters)
    for (const item of pages) typeof item === 'string' ? add(title, item) : add(title, item.page, item.label);

  const others = [...rest.values()].sort((a, b) => a.data.title.localeCompare(b.data.title));
  for (const [type, title] of BY_TYPE) for (const e of others) if (e.data.type === type) add(title, e.id);
  for (const e of others) add('Pages', e.id);
  return groups;
}
