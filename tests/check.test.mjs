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

const lintHere = () => loadConfig(resolve(here, 'fixtures/lint'));
const NOW = new Date('2026-06-12T00:00:00Z');

test('lint: entity/concept/topic pages without a Quick Reference are flagged', async () => {
  const report = await check(lintHere(), { now: NOW });
  assert.deepStrictEqual(report.missingQuickRef, ['entities/no-quickref']);
});

test('lint: a Quick Reference longer than 10 lines is bloat', async () => {
  const report = await check(lintHere(), { now: NOW });
  assert.deepStrictEqual(report.quickRefBloat, [{ id: 'concepts/bloated', lines: 12 }]);
});

test('lint: summaries must exist (entity/concept/topic) and stay under 200 chars', async () => {
  const report = await check(lintHere(), { now: NOW });
  assert.deepStrictEqual(report.summaryMissing, ['entities/no-quickref']);
  assert.deepStrictEqual(report.summaryOverlong, ['concepts/bloated']);
});

test('lint: tag chaos — casing/kebab violations and singular/plural duplicates', async () => {
  const report = await check(lintHere(), { now: NOW });
  assert.ok(report.tagIssues.some((t) => t.includes('Bad_Tag')), 'Bad_Tag must be flagged');
  assert.ok(
    report.tagIssues.some((t) => t.includes("'tool'") && t.includes("'tools'")),
    'tool/tools singular-plural duplicate must be flagged',
  );
});

test('lint: stale = updated more than 90 days ago AND has incoming links', async () => {
  const report = await check(lintHere(), { now: NOW });
  // hub is just as old but has no incoming links; bloated is recent.
  assert.deepStrictEqual(report.stale, ['entities/no-quickref']);
});

test('lint: orphans are pages without incoming links, topic pages exempt', async () => {
  const report = await check(lintHere(), { now: NOW });
  assert.deepStrictEqual(report.orphans, ['concepts/bloated']);
});

test('lint: open contradictions in the ledger are counted', async () => {
  const report = await check(lintHere(), { now: NOW });
  assert.equal(report.openContradictions, 1);
});

test('lint findings surface as warnings', async () => {
  const report = await check(lintHere(), { now: NOW });
  assert.ok(report.warnings.some((w) => /quick reference/i.test(w)));
  assert.ok(report.warnings.some((w) => /stale/i.test(w)));
  assert.ok(report.warnings.some((w) => /contradiction/i.test(w)));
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
