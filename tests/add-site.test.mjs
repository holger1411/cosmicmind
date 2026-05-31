import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setFrontmatterPublishTrue, addSite } from '../scripts/lib/add-site.ts';
import { loadConfig } from '../scripts/lib/config.ts';

test('setFrontmatterPublishTrue flips an existing false flag', () => {
  const input = '---\ntitle: "X"\npublish: false\nupdated: 2026-01-01\n---\n\nbody';
  const out = setFrontmatterPublishTrue(input);
  assert.match(out, /publish: true/);
  assert.doesNotMatch(out, /publish: false/);
  assert.match(out, /updated: 2026-01-01/); // untouched
});

test('setFrontmatterPublishTrue inserts when the flag is absent', () => {
  const input = '---\ntitle: "X"\ntags: [a]\n---\n\nbody';
  const out = setFrontmatterPublishTrue(input);
  assert.match(out, /title: "X"\npublish: true/);
});

test('setFrontmatterPublishTrue is a no-op without frontmatter', () => {
  const input = 'no frontmatter here';
  assert.equal(setFrontmatterPublishTrue(input), input);
});

test('setFrontmatterPublishTrue is idempotent when already true', () => {
  const input = '---\ntitle: "X"\npublish: true\n---\n\nbody';
  assert.equal(setFrontmatterPublishTrue(input), input);
});

test('setFrontmatterPublishTrue handles CRLF line endings', () => {
  const input = '---\r\ntitle: "X"\r\npublish: false\r\n---\r\n\r\nbody';
  const out = setFrontmatterPublishTrue(input);
  assert.match(out, /publish: true/);
  assert.doesNotMatch(out, /publish: false/);
});

function makeWiki() {
  const root = mkdtempSync(join(tmpdir(), 'cm-addsite-'));
  mkdirSync(join(root, 'wiki'));
  writeFileSync(
    join(root, 'cosmicmind.config.json'),
    JSON.stringify({ mode: 'headless', paths: { wiki: 'wiki', raw: 'raw' }, site: { enabled: false } }, null, 2),
  );
  writeFileSync(join(root, 'wiki', 'a.md'), '---\ntitle: "A"\npublish: false\ntags: [x]\n---\n\n[B](./b.md) and [gone](./gone.md)');
  writeFileSync(join(root, 'wiki', 'b.md'), '---\ntitle: "B"\npublish: false\ntags: [x]\n---\n\nbody');
  return root;
}

test('addSite flips config, publishes all pages, warns without throwing', async () => {
  const root = makeWiki();
  const cfg = loadConfig(root);
  const result = await addSite(cfg, { write: true });

  const newCfg = JSON.parse(readFileSync(join(root, 'cosmicmind.config.json'), 'utf-8'));
  assert.equal(newCfg.mode, 'site');
  assert.equal(newCfg.site.enabled, true);

  assert.match(readFileSync(join(root, 'wiki', 'a.md'), 'utf-8'), /publish: true/);
  assert.match(readFileSync(join(root, 'wiki', 'b.md'), 'utf-8'), /publish: true/);

  assert.equal(result.alreadyEnabled, false);
  assert.equal(result.publishedCount, 2);
  assert.ok(result.report.brokenLinks.some((l) => l.to === 'gone'));
  assert.deepEqual(result.depsHint, ['npm --prefix site install', 'npm run dev']);
});

test('addSite is a no-op when site already enabled', async () => {
  const root = makeWiki();
  writeFileSync(
    join(root, 'cosmicmind.config.json'),
    JSON.stringify({ mode: 'site', paths: { wiki: 'wiki', raw: 'raw' }, site: { enabled: true } }, null, 2),
  );
  const cfg = loadConfig(root);
  const result = await addSite(cfg, { write: true });
  assert.equal(result.alreadyEnabled, true);
});

test('addSite dry-run (write:false) changes nothing on disk but reports the count', async () => {
  const root = makeWiki();
  const cfg = loadConfig(root);
  const beforeCfg = readFileSync(join(root, 'cosmicmind.config.json'), 'utf-8');
  const beforeA = readFileSync(join(root, 'wiki', 'a.md'), 'utf-8');
  const result = await addSite(cfg, { write: false });
  assert.equal(readFileSync(join(root, 'cosmicmind.config.json'), 'utf-8'), beforeCfg);
  assert.equal(readFileSync(join(root, 'wiki', 'a.md'), 'utf-8'), beforeA);
  assert.equal(result.publishedCount, 2);
});
