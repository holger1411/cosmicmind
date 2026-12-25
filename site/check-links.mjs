// Fails the build if any internal link, asset or #anchor in dist/ leads
// nowhere. Usage: node check-links.mjs dist
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const pages = readdirSync(dist, { recursive: true }).filter((f) => f.endsWith('.html'));
const cache = new Map();
const html = (file) => {
  if (!cache.has(file)) {
    const text = readFileSync(file, 'utf-8');
    cache.set(file, { text, ids: new Set([...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])) });
  }
  return cache.get(file);
};

const broken = [];
let checked = 0;
for (const page of pages) {
  const base = new URL(page.split(sep).join('/'), 'http://site/');
  for (const [, href] of html(join(dist, page)).text.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const url = new URL(href.replaceAll('&amp;', '&').replaceAll('&#38;', '&'), base);
    if (url.origin !== base.origin) continue;
    checked++;
    let file = join(dist, decodeURIComponent(url.pathname));
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    const anchor = decodeURIComponent(url.hash.slice(1));
    if (!existsSync(file)) broken.push(`${page}: ${href}`);
    else if (anchor && file.endsWith('.html') && !html(file).ids.has(anchor)) broken.push(`${page}: ${href} (no such anchor)`);
  }
}
console.log(`${relative('.', dist)}: ${pages.length} pages, ${checked} internal links, ${broken.length} broken.`);
for (const b of broken) console.error(`  ${b}`);
if (broken.length) process.exitCode = 1;
