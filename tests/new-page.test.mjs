import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../scripts/lib/config.ts';
import { newPage } from '../scripts/lib/new-page.ts';
import { check } from '../scripts/lib/check.ts';
import { parseFrontmatter } from '../scripts/lib/frontmatter.ts';

function makeUnit() {
  const root = mkdtempSync(join(tmpdir(), 'cm-new-'));
  mkdirSync(join(root, 'wiki', 'entities'), { recursive: true });
  writeFileSync(
    join(root, 'cosmicmind.config.json'),
    JSON.stringify({ mode: 'headless', paths: { wiki: 'wiki', raw: 'raw' }, site: { enabled: false } }, null, 2),
  );
  writeFileSync(
    join(root, 'wiki', 'entities', 'astro.md'),
    '---\ntitle: "Astro"\ntype: entity\ntags: [framework]\nsummary: "A framework."\naliases: ["Astro Framework"]\n---\n\nLead.\n\n## Quick Reference\n\n- bullet\n',
  );
  return root;
}

const NOW = () => '2026-06-12T00:00:00Z';

test('new entity page: conventions-compliant skeleton in the right folder', async () => {
  const root = makeUnit();
  const result = await newPage(loadConfig(root), { type: 'entity', slug: 'john-mctiernan', now: NOW });
  assert.equal(result.status, 'created');
  assert.equal(result.id, 'entities/john-mctiernan');
  const raw = readFileSync(join(root, 'wiki', 'entities', 'john-mctiernan.md'), 'utf-8');
  const fm = parseFrontmatter(raw);
  assert.equal(fm.data.title, 'John Mctiernan'); // humanized from slug
  assert.equal(fm.data.type, 'entity');
  assert.equal(fm.data.publish, false);
  assert.match(raw, /^created: 2026-06-12$/m);
  assert.match(raw, /^updated: 2026-06-12$/m);
  assert.ok(Array.isArray(fm.data.tags));
  assert.match(raw, /^## Quick Reference$/m);
});

test('new note page: minimal frontmatter, no Quick Reference (notes are exempt)', async () => {
  const root = makeUnit();
  const result = await newPage(loadConfig(root), { type: 'note', slug: 'scratch', title: 'Scratch Pad', now: NOW });
  assert.equal(result.status, 'created');
  const raw = readFileSync(join(root, 'wiki', 'notes', 'scratch.md'), 'utf-8');
  assert.equal(parseFrontmatter(raw).data.title, 'Scratch Pad'); // explicit title wins
  assert.doesNotMatch(raw, /Quick Reference/);
});

test('refuses to overwrite an existing file, even with --force', async () => {
  const root = makeUnit();
  const result = await newPage(loadConfig(root), { type: 'entity', slug: 'astro', force: true, now: NOW });
  assert.equal(result.status, 'conflict');
  assert.ok(result.reasons.some((r) => r.includes('already exists')));
});

test('near-duplicate guard: title/alias similarity blocks, --force overrides', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  // "astro-framework" normalizes to the existing alias "Astro Framework".
  const blocked = await newPage(cfg, { type: 'concept', slug: 'astro-framework', now: NOW });
  assert.equal(blocked.status, 'conflict');
  assert.ok(blocked.reasons.some((r) => r.includes('entities/astro')));
  const forced = await newPage(cfg, { type: 'concept', slug: 'astro-framework', force: true, now: NOW });
  assert.equal(forced.status, 'created');
  assert.ok(existsSync(join(root, 'wiki', 'concepts', 'astro-framework.md')));
});

test('sidecars are regenerated so the new page is immediately discoverable', async () => {
  const root = makeUnit();
  await newPage(loadConfig(root), { type: 'topic', slug: 'ingest', now: NOW });
  const manifest = JSON.parse(readFileSync(join(root, 'wiki', '_manifest.json'), 'utf-8'));
  assert.ok(manifest.pages.some((p) => p.id === 'topics/ingest'));
});

test('rejects an unknown type and a non-kebab slug', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const badType = await newPage(cfg, { type: 'film', slug: 'ok-slug', now: NOW });
  assert.equal(badType.status, 'conflict');
  const badSlug = await newPage(cfg, { type: 'note', slug: 'Not A Slug', now: NOW });
  assert.equal(badSlug.status, 'conflict');
});

test('a title with quotes, colons and backslashes survives the round trip', async () => {
  const root = makeUnit();
  const title = 'He said "hi": C:\\temp #1';
  const result = await newPage(loadConfig(root), { type: 'note', slug: 'quoted', title, now: NOW });
  assert.equal(result.status, 'created');
  const manifest = JSON.parse(readFileSync(join(root, 'wiki', '_manifest.json'), 'utf-8'));
  assert.equal(manifest.pages.find((p) => p.id === 'notes/quoted').title, title);
});

test('a page that coding agents would load as instructions is refused, and reported if it exists', async () => {
  const root = makeUnit();
  const refused = await newPage(loadConfig(root), { type: 'entity', slug: 'claude' });
  assert.equal(refused.status, 'conflict');
  assert.match(refused.reasons[0], /claude-model/);
  mkdirSync(join(root, 'wiki', 'entities'), { recursive: true });
  writeFileSync(join(root, 'wiki', 'entities', 'agents.md'), '---\ntitle: "Agents"\n---\nx');
  assert.ok((await check(loadConfig(root))).warnings.some((w) => /instructions.*entities\/agents/.test(w)));
});
