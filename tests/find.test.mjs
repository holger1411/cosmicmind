import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { regenerate } from '../scripts/lib/manifest.ts';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../scripts/lib/config.ts';
import { findPages as find } from '../scripts/lib/find.ts';

const fixture = resolve(fileURLToPath(new URL('.', import.meta.url)), 'fixtures/finder');
const cfg = loadConfig(fixture);
const findPages = async (config, opts) => (await find(config, opts)).pages;

test('find by type returns only pages of that type', async () => {
  const hits = await findPages(cfg, { type: 'entity' });
  assert.deepEqual(hits.map((p) => p.id), ['entities/astro']);
});

test('find by tag matches pages carrying the tag', async () => {
  const hits = await findPages(cfg, { tags: ['llm-agent'] });
  assert.deepEqual(hits.map((p) => p.id), ['concepts/progressive-disclosure']);
});

test('multiple tags are ANDed', async () => {
  const both = await findPages(cfg, { tags: ['pattern', 'llm-agent'] });
  assert.deepEqual(both.map((p) => p.id), ['concepts/progressive-disclosure']);
  const none = await findPages(cfg, { tags: ['pattern', 'framework'] });
  assert.deepEqual(none, []);
});

test('query matches case-insensitively across title, summary, covers, aliases, id', async () => {
  assert.deepEqual((await findPages(cfg, { query: 'ISLANDS' })).map((p) => p.id), ['entities/astro']); // covers
  assert.deepEqual((await findPages(cfg, { query: 'astro framework' })).map((p) => p.id), ['entities/astro']); // alias
  assert.deepEqual((await findPages(cfg, { query: 'toc, body' })).map((p) => p.id), ['concepts/progressive-disclosure']); // summary
  assert.deepEqual((await findPages(cfg, { query: 'scratch' })).map((p) => p.id), ['notes/scratch']); // id + title
});

test('filters compose; no filters returns every page sorted by id', async () => {
  const all = await findPages(cfg, {});
  assert.deepEqual(all.map((p) => p.id), [
    'concepts/progressive-disclosure',
    'entities/astro',
    'notes/scratch',
  ]);
  const miss = await findPages(cfg, { type: 'note', tags: ['framework'] });
  assert.deepEqual(miss, []);
});

test('results carry the manifest discovery signals (backlink_count included)', async () => {
  const [astro] = await findPages(cfg, { type: 'entity' });
  assert.equal(astro.backlink_count, 1); // linked from progressive-disclosure
  assert.equal(astro.has_sources, false);
  assert.equal(typeof astro.word_count, 'number');
});

test('words of a query may match in different fields', async () => {
  // "astro" is the title, "islands" only occurs in covers.
  const result = await find(cfg, { query: 'islands astro' });
  assert.deepEqual(result.pages.map((p) => p.id), ['entities/astro']);
  assert.equal(result.partial, false);
});

test('a question that no page matches in full returns marked partial matches', async () => {
  const result = await find(cfg, { query: 'where is the astro thing explained' });
  assert.equal(result.partial, true);
  assert.equal(result.pages[0].id, 'entities/astro');
  assert.deepEqual(await find(cfg, { query: 'zzzz qqqq' }), { pages: [], partial: false });
});

test('sidecars speed find up but never hide an edit to a page', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cm-index-'));
  cpSync(fixture, root, { recursive: true });
  const config = loadConfig(root);
  await regenerate(config);
  const page = join(root, 'wiki', 'entities', 'astro.md');
  writeFileSync(page, readFileSync(page, 'utf-8').replace(/^title:.*$/m, 'title: "Renamed"') + '\n## Hydration strategy\n');
  assert.deepEqual((await findPages(config, { query: 'renamed' })).map((p) => p.id), ['entities/astro']);
  assert.deepEqual((await findPages(config, { query: 'hydration' })).map((p) => p.id), ['entities/astro']);
});
