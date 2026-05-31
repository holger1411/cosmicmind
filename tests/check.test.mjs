import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../scripts/lib/config.ts';
import { check } from '../scripts/lib/check.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

test('check finds the broken link from a.md to nope.md', async () => {
  const cfg = loadConfig(resolve(here, 'fixtures/broken'));
  const report = await check(cfg);
  // normalizeLinkPath('./nope.md', 'a') resolves to the id 'nope'.
  assert.deepStrictEqual(
    report.brokenLinks.find((l) => l.to === 'nope'),
    { from: 'a', to: 'nope' },
  );
});

test('site mode: a.md (published) linking to b.md (draft) is flagged', async () => {
  const cfg = loadConfig(resolve(here, 'fixtures/broken'));
  const report = await check(cfg);
  assert.ok(report.publishedLinkingToDraft.some((l) => l.from === 'a' && l.to === 'b'));
});

test('check returns a well-formed report (never throws)', async () => {
  const cfg = loadConfig(resolve(here, 'fixtures/broken'));
  const report = await check(cfg);
  assert.ok(Array.isArray(report.brokenLinks));
  assert.ok(Array.isArray(report.missingSources));
  assert.ok(Array.isArray(report.publishedLinkingToDraft));
  assert.ok(Array.isArray(report.orphanPublished));
  assert.ok(Array.isArray(report.warnings));
});

test('headless mode: site-only checks are empty, broken links still found', async () => {
  const cfg = loadConfig(resolve(here, 'fixtures/broken'));
  const headless = { ...cfg, mode: 'headless' };
  const report = await check(headless);
  assert.equal(report.mode, 'headless');
  assert.deepStrictEqual(report.publishedLinkingToDraft, []);
  assert.deepStrictEqual(report.orphanPublished, []);
  assert.ok(report.brokenLinks.some((l) => l.to === 'nope'));
  // site-only warnings must not appear in headless
  assert.ok(!report.warnings.some((w) => /draft|backlink|sources/.test(w)));
});
