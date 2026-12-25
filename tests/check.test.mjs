import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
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

function wikiWith(files, config = { mode: 'headless' }) {
  const root = mkdtempSync(join(tmpdir(), 'cm-check-'));
  writeFileSync(join(root, 'cosmicmind.config.json'), JSON.stringify(config));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return loadConfig(root);
}
const note = (body) => `---\ntitle: "N"\ntype: note\n---\n\n${body}`;

test('examples in code are not links, and real links are not missed', async () => {
  const report = await check(wikiWith({
    'wiki/notes/a.md': note('`[x](inline.md)`\n\n```\n[x](fenced.md)\n```\n\n~~~\n[x](tilde.md)\n~~~\n\n[x](titled.md "T") [y][ref]\n\n[ref]: reference.md'),
  }));
  assert.deepEqual(report.brokenLinks.map((l) => l.to), ['notes/reference', 'notes/titled']);
});

test('links to files outside the wiki pages count as broken only if the file is missing', async () => {
  const files = {
    'raw/processed/s.md': 'source',
    'wiki/assets/i.png': 'x',
    'wiki/notes/a.md': note('[s](../../raw/processed/s.md) ![i](../assets/i.png) [m](../../raw/missing.md)'),
  };
  assert.deepEqual((await check(wikiWith(files))).brokenLinks, [{ from: 'notes/a', to: '../raw/missing.md' }]);
});

test('too many ../ is a broken link, not one to the wiki root', async () => {
  const report = await check(wikiWith({ 'wiki/notes/a.md': note('[b](../../notes/b.md)'), 'wiki/notes/b.md': note('x') }));
  assert.deepEqual(report.brokenLinks, [{ from: 'notes/a', to: '../notes/b.md' }]);
});

test('a link to a missing heading is reported', async () => {
  const report = await check(wikiWith({ 'wiki/notes/a.md': note('[b](b.md#there) [b](b.md#gone)'), 'wiki/notes/b.md': note('## There') }));
  assert.deepEqual(report.brokenAnchors, [{ from: 'notes/a', to: 'notes/b', anchor: 'gone' }]);
});

test('one unreadable page is named and does not stop the others', async () => {
  const report = await check(wikiWith({ 'wiki/notes/bad.md': '---\ntitle: a: b\n---\n', 'wiki/notes/ok.md': note('[x](gone.md)') }));
  assert.equal(report.problems[0].id, 'notes/bad');
  assert.ok(report.errors.some((e) => e.startsWith('notes/bad: invalid YAML')));
  assert.equal(report.brokenLinks.length, 1);
});

test('numbers as tags do not crash check', async () => {
  const report = await check(wikiWith({ 'wiki/notes/a.md': '---\ntitle: "A"\ntags: [2026, event]\n---\n' }));
  assert.ok(report.schemaIssues.some((s) => /tags must be a list of text/.test(s.message)));
});

test('what the site build would reject is an error in site mode only', async () => {
  const files = { 'wiki/notes/a.md': '---\ntitle: "A"\nsources:\n  - title: "S"\n    url: "./README.md"\n---\n' };
  assert.deepEqual((await check(wikiWith(files))).errors, []);
  assert.ok((await check(wikiWith(files, { mode: 'site' }))).errors.some((e) => /sources\[0\]\.url/.test(e)));
});

test('the format example in the ledger is not an open contradiction', async () => {
  const ledger = '```\n- **Status:** open | resolved\n```\n\n### Real\n- **Status:** open\n';
  assert.equal((await check(wikiWith({ 'wiki/_contradictions.md': ledger }))).openContradictions, 1);
});

test('captured text is listed until a human approves it', async () => {
  const report = await check(wikiWith({
    'wiki/notes/auto.md': '---\ntitle: "A"\ncaptured: auto\n---\n',
    'wiki/notes/added.md': note('prose\n\n<!-- cosmicmind:captured -->\n- fact'),
    'wiki/notes/docs.md': note('The marker is `<!-- cosmicmind:captured -->`.'),
  }));
  assert.deepEqual(report.unreviewed, ['notes/added', 'notes/auto']);
});

test('advisory findings are warnings, defects are errors', async () => {
  const report = await check(lintHere(), { now: NOW });
  assert.deepEqual(report.errors, []);
  assert.ok(report.warnings.length > 0);
});

test('check names a page that is not UTF-8 instead of failing', async () => {
  const cfg = wikiWith({ 'wiki/notes/ok.md': note('x') });
  writeFileSync(join(cfg.wikiDir, 'notes', 'old.md'), Buffer.from('M\u00fcnchen', 'latin1'));
  assert.ok((await check(cfg)).errors.some((e) => /notes\/old: is not UTF-8/.test(e)));
});
