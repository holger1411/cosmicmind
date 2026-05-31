import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../scripts/lib/config.ts';
import { collectPages, buildSidecars } from '../scripts/lib/manifest.ts';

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
