import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../scripts/lib/config.ts';
import { findPages } from '../scripts/lib/find.ts';

const fixture = resolve(fileURLToPath(new URL('.', import.meta.url)), 'fixtures/finder');
const cfg = loadConfig(fixture);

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
