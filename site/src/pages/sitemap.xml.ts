import type { APIRoute } from 'astro';
import { getPublishedPages } from '../lib/pages';
import { getTags, tagPath } from '../lib/tags';

export const GET: APIRoute = async ({ site }) => {
  const url = (path: string, date?: Date) =>
    `<url><loc>${new URL(path, site).href.replace(/&/g, '&amp;')}</loc>${date ? `<lastmod>${date.toISOString().slice(0, 10)}</lastmod>` : ''}</url>`;
  const pages = (await getPublishedPages()).map((e) => url(`/${e.id}/`, e.data.updated ?? e.data.created));
  const tags = (await getTags()).map(({ tag }) => url(tagPath(tag)));
  const body = ['/', '/all/', '/tags/'].map((path) => url(path)).concat(pages, tags).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml' },
  });
};
