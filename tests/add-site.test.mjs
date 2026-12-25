import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addSite } from '../scripts/lib/add-site.ts';
import { publishPages, setFrontmatterPublish } from '../scripts/lib/publish.ts';
import { parseFrontmatter } from '../scripts/lib/frontmatter.ts';
import { loadConfig } from '../scripts/lib/config.ts';

test('setFrontmatterPublish flips an existing false flag', () => {
  const input = '---\ntitle: "X"\npublish: false\nupdated: 2026-01-01\n---\n\nbody';
  const out = setFrontmatterPublish(input);
  assert.match(out, /publish: true/);
  assert.doesNotMatch(out, /publish: false/);
  assert.match(out, /updated: 2026-01-01/); // untouched
});

test('setFrontmatterPublish inserts when the flag is absent', () => {
  const input = '---\ntitle: "X"\ntags: [a]\n---\n\nbody';
  const out = setFrontmatterPublish(input);
  assert.match(out, /title: "X"\npublish: true/);
});

test('setFrontmatterPublish refuses a file without frontmatter', () => {
  const input = 'no frontmatter here';
  assert.equal(setFrontmatterPublish(input), null);
});

test('setFrontmatterPublish is idempotent when already true', () => {
  const input = '---\ntitle: "X"\npublish: true\n---\n\nbody';
  assert.equal(setFrontmatterPublish(input), input);
});

test('setFrontmatterPublish handles CRLF line endings', () => {
  const input = '---\r\ntitle: "X"\r\npublish: false\r\n---\r\n\r\nbody';
  const out = setFrontmatterPublish(input);
  assert.match(out, /publish: true/);
  assert.doesNotMatch(out, /publish: false/);
});

function makeWiki() {
  const root = mkdtempSync(join(tmpdir(), 'cm-addsite-'));
  mkdirSync(join(root, 'wiki'));
  mkdirSync(join(root, 'site'));
  writeFileSync(join(root, 'site', 'package.json'), '{}');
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
  assert.equal(result.published.length, 2);
  assert.ok(result.report.brokenLinks.some((l) => l.to === 'gone'));
  assert.deepEqual(result.depsHint, ['npm --prefix site install', 'npm --prefix site run dev']);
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
  assert.equal(result.published.length, 2);
});

test('setFrontmatterPublish never cuts into a multi-line title', () => {
  for (const fm of ['title: >\n  useful notes', 'title: useful\n  notes']) {
    const { data, error } = parseFrontmatter(setFrontmatterPublish(`---\n${fm}\ntype: note\n---\nx`));
    assert.equal(error, undefined);
    assert.equal(data.title.trim(), 'useful notes');
    assert.equal(data.publish, true);
  }
});

test('addSite holds back unreviewed captures and pages with secrets', async () => {
  const root = makeWiki();
  writeFileSync(join(root, 'wiki', 'auto.md'), '---\ntitle: "Auto"\ncaptured: auto\npublish: false\n---\nx');
  writeFileSync(join(root, 'wiki', 'leak.md'), '---\ntitle: "Leak"\npublish: false\n---\nAKIAIOSFODNN7EXAMPLE');
  const result = await addSite(loadConfig(root), { write: true });
  assert.deepEqual(result.published, ['a', 'b']);
  assert.deepEqual(result.held.map((h) => h.id), ['auto', 'leak']);
  assert.match(readFileSync(join(root, 'wiki', 'auto.md'), 'utf-8'), /publish: false/);
});

test('addSite keepDrafts switches the mode and nothing else', async () => {
  const root = makeWiki();
  const result = await addSite(loadConfig(root), { write: true, keepDrafts: true });
  assert.deepEqual(result.published, []);
  assert.equal(loadConfig(root).mode, 'site');
  assert.match(readFileSync(join(root, 'wiki', 'a.md'), 'utf-8'), /publish: false/);
});

test('addSite refuses before changing anything when there is no renderer', async () => {
  const root = makeWiki();
  rmSync(join(root, 'site'), { recursive: true });
  await assert.rejects(addSite(loadConfig(root), { write: true }), /no site\/ folder/);
  assert.equal(loadConfig(root).mode, 'headless');
  assert.match(readFileSync(join(root, 'wiki', 'a.md'), 'utf-8'), /publish: false/);
});

test('publish enforces the publishing rules page by page', async () => {
  const root = makeWiki();
  const words = Array(40).fill('word').join(' ');
  const source = 'sources:\n  - title: "S"\n    url: "https://example.com"';
  const write = (id, fm, body) => writeFileSync(join(root, 'wiki', `${id}.md`), `---\ntitle: "${id}"\npublish: false\n${fm}\n---\n\n${body}`);
  write('ok', source, words);
  write('stub', source, 'short');
  write('unsourced', 'type: note', words);
  write('broken', source, `${words} [x](gone.md)`);
  write('unread', `captured: auto\n${source}`, words);
  await assert.rejects(publishPages(loadConfig(root), ['ok'], { write: true }), /headless/);
  await addSite(loadConfig(root), { write: true, keepDrafts: true });
  const results = await publishPages(loadConfig(root), ['ok', 'stub', 'unsourced', 'broken', 'unread', 'nope'], { write: true });
  assert.deepEqual(results.map((r) => r.status), ['published', 'refused', 'refused', 'refused', 'refused', 'refused']);
  assert.ok(results.slice(1).every((r) => r.reasons.length === 1), JSON.stringify(results));
  assert.match(readFileSync(join(root, 'wiki', 'ok.md'), 'utf-8'), /publish: true/);
});

test('a flag that was already on does not make a held page public', async () => {
  const root = makeWiki();
  writeFileSync(join(root, 'wiki', 'auto.md'), '---\ntitle: "Auto"\ncaptured: auto\npublish: true\n---\nx');
  writeFileSync(join(root, 'wiki', 'leak.md'), '---\ntitle: "Leak"\npublish: true\n---\nAKIAIOSFODNN7EXAMPLE');
  writeFileSync(join(root, 'wiki', 'open.md'), '---\ntitle: "Open"\npublish: true\n---\nx');
  const result = await addSite(loadConfig(root), { write: true, keepDrafts: true });
  assert.deepEqual(result.held.map((h) => h.id).sort(), ['auto', 'leak']);
  assert.deepEqual(result.alreadyPublic, ['open']);
  const manifest = JSON.parse(readFileSync(join(root, 'wiki', '_manifest.json'), 'utf-8'));
  assert.deepEqual(manifest.pages.filter((p) => p.publish).map((p) => p.id), ['open']);
  for (const id of ['auto', 'leak']) assert.match(readFileSync(join(root, 'wiki', `${id}.md`), 'utf-8'), /publish: false/);
});

test('setFrontmatterPublish changes that one value or nothing', () => {
  const styles = [
    '"publish": false\ntitle: A',
    'publish : false\ntitle: A',
    'title: "A long\n\n  title"',
    'title: A\npublish: false # wait for legal',
  ];
  for (const fm of styles) {
    const out = setFrontmatterPublish(`---\n${fm}\n---\nbody`);
    const before = parseFrontmatter(`---\n${fm}\n---\nbody`);
    const after = parseFrontmatter(out);
    assert.equal(after.error, undefined, fm);
    assert.deepEqual(after.data, { ...before.data, publish: true }, fm);
  }
  assert.match(setFrontmatterPublish(`---\n${styles[3]}\n---\n`), /# wait for legal/);
  assert.equal(setFrontmatterPublish('---\n{title: A, publish: false}\n---\n'), null);
  assert.equal(setFrontmatterPublish('---\ntitle: A\npublish:\n  false\n---\n'), null);
});

test('a page that is not UTF-8 is never rewritten', async () => {
  const root = makeWiki();
  const latin1 = Buffer.from('---\ntitle: "M\u00fcnchen"\npublish: false\n---\nGr\u00fc\u00dfe', 'latin1');
  writeFileSync(join(root, 'wiki', 'old.md'), latin1);
  await assert.rejects(addSite(loadConfig(root), { write: true }), /old\.md is not UTF-8/);
  assert.deepEqual(readFileSync(join(root, 'wiki', 'old.md')), latin1);
  assert.match(readFileSync(join(root, 'wiki', 'a.md'), 'utf-8'), /publish: false/);
});

test('a config with a byte order mark is switched like any other', async () => {
  const root = makeWiki();
  const file = join(root, 'cosmicmind.config.json');
  writeFileSync(file, `\uFEFF${readFileSync(file, 'utf-8')}`);
  await addSite(loadConfig(root), { write: true });
  assert.equal(loadConfig(root).mode, 'site');
});
