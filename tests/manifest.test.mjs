import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, utimesSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../scripts/lib/config.ts';
import { collectPages, buildSidecars, loadIndex, regenerate } from '../scripts/lib/manifest.ts';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

function normalize(manifest) {
  // The `generated` timestamp is non-deterministic; drop it before comparing.
  const { generated: _generated, ...rest } = manifest;
  return rest;
}

test('buildSidecars reproduces the committed _manifest.json (modulo timestamp)', async () => {
  const cfg = loadConfig(repoRoot);
  const collected = await collectPages(cfg);
  const { manifest } = buildSidecars(collected, cfg);
  const committed = JSON.parse(readFileSync(resolve(repoRoot, 'wiki/_manifest.json'), 'utf-8'));
  assert.deepStrictEqual(normalize(manifest), normalize(committed));
});

test('buildSidecars reproduces the committed _backlinks.json', async () => {
  const cfg = loadConfig(repoRoot);
  const { backlinks } = buildSidecars(await collectPages(cfg), cfg);
  const committed = JSON.parse(readFileSync(resolve(repoRoot, 'wiki/_backlinks.json'), 'utf-8'));
  assert.deepStrictEqual(backlinks, committed);
});

test('buildSidecars reproduces the committed _toc.json', async () => {
  const cfg = loadConfig(repoRoot);
  const { toc } = buildSidecars(await collectPages(cfg), cfg);
  const committed = JSON.parse(readFileSync(resolve(repoRoot, 'wiki/_toc.json'), 'utf-8'));
  assert.deepStrictEqual(toc, committed);
});

function unit(files) {
  const root = mkdtempSync(join(tmpdir(), 'cm-man-'));
  mkdirSync(join(root, 'wiki', 'notes'), { recursive: true });
  writeFileSync(join(root, 'cosmicmind.config.json'), '{"mode":"headless"}');
  for (const [rel, text] of Object.entries(files)) writeFileSync(join(root, 'wiki', rel), text);
  return loadConfig(root);
}

test('regenerating without changes leaves the files untouched', async () => {
  const cfg = unit({ 'notes/a.md': '---\ntitle: "A"\n---\n' });
  await regenerate(cfg);
  const file = join(cfg.wikiDir, '_manifest.json');
  utimesSync(file, 1000, 1000);
  await regenerate(cfg);
  assert.equal(statSync(file).mtimeMs, 1_000_000);
  writeFileSync(join(cfg.wikiDir, 'notes', 'a.md'), '---\ntitle: "B"\n---\n');
  await regenerate(cfg);
  assert.equal(JSON.parse(readFileSync(file, 'utf-8')).pages[0].title, 'B');
});

test('only the root log.md is special', async () => {
  const cfg = unit({ 'log.md': '# log', 'notes/log.md': '---\ntitle: "Captain"\n---\n' });
  assert.deepEqual((await collectPages(cfg)).pages.map((p) => p.id), ['notes/log']);
});

test('a page is not its own backlink', async () => {
  const cfg = unit({ 'notes/a.md': '---\ntitle: "A"\n---\n[me](a.md)' });
  assert.deepEqual(buildSidecars(await collectPages(cfg), cfg).backlinks, {});
});

test('tags and types named like object members are ordinary words', async () => {
  const cfg = unit({ 'notes/a.md': '---\ntitle: "A"\ntags: [constructor, prototype]\n---\n' });
  const { manifest } = buildSidecars(await collectPages(cfg), cfg);
  assert.deepEqual(manifest.tags.constructor, { count: 1, related: ['prototype'] });
});

test('backlink counts in the query index follow edited pages', async () => {
  const cfg = unit({ 'notes/a.md': '---\ntitle: "A"\n---\n[b](b.md)', 'notes/b.md': '---\ntitle: "B"\n---\n', 'notes/c.md': '---\ntitle: "C"\n---\n[b](b.md)' });
  await regenerate(cfg);
  writeFileSync(join(cfg.wikiDir, 'notes', 'a.md'), '---\ntitle: "A"\n---\nno link here any more, see [c](c.md)');
  const counts = Object.fromEntries((await loadIndex(cfg)).pages.map((p) => [p.id, p.backlink_count]));
  assert.deepEqual(counts, { 'notes/a': 0, 'notes/b': 1, 'notes/c': 1 });
});

test('a page that is not UTF-8 is named', async () => {
  const cfg = unit({ 'notes/a.md': Buffer.from('---\ntitle: "M\u00fcnchen"\n---\n', 'latin1') });
  assert.match((await collectPages(cfg)).problems[0].message, /not UTF-8/);
});

test('a new page brings the links that were waiting for it', async () => {
  const cfg = unit({ 'notes/a.md': '---\ntitle: "A"\n---\n[b](b.md)' });
  await regenerate(cfg);
  writeFileSync(join(cfg.wikiDir, 'notes', 'b.md'), '---\ntitle: "B"\n---\n');
  assert.equal((await loadIndex(cfg)).pages.find((p) => p.id === 'notes/b').backlink_count, 1);
});
