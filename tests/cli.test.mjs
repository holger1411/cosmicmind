// The CLI as a user meets it: the built file, run as a process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const page = (title, extra = '', body = 'Text.\n\n## Quick Reference\n\n- fact') =>
  `---\ntitle: "${title}"\ntype: concept\ntags: [t]\nsummary: "About ${title}."\nupdated: 2026-01-01\n${extra}---\n\n${body}\n`;

function unit(mode = 'site') {
  const dir = mkdtempSync(join(tmpdir(), 'cm-cli-'));
  copyFileSync(join(repoRoot, 'cosmicmind.mjs'), join(dir, 'cosmicmind.mjs'));
  mkdirSync(join(dir, 'wiki', 'concepts'), { recursive: true });
  writeFileSync(join(dir, 'cosmicmind.config.json'), JSON.stringify({ mode }));
  writeFileSync(join(dir, 'wiki', '_scope.md'), '---\ntitle: "W"\nsubject: "S"\n---\n');
  writeFileSync(join(dir, 'wiki', 'concepts', 'good.md'), page('Good'));
  const run = (...args) => {
    const r = spawnSync(process.execPath, ['cosmicmind.mjs', ...args], { cwd: dir, encoding: 'utf-8' });
    assert.doesNotMatch(r.stderr, /\n\s+at /, 'no stack traces');
    return r;
  };
  return { dir, run, file: (rel) => join(dir, 'wiki', rel) };
}

test('check: the exit code tells CI what the text tells a reader', () => {
  const { run, file } = unit();
  assert.equal(run('check').status, 0);
  assert.equal(run('check', '--strict').status, 1); // stale, no links: warnings only
  appendFileSync(file('concepts/good.md'), '\n[gone](missing.md)\n');
  const broken = run('check');
  assert.equal(broken.status, 1);
  assert.match(broken.stdout, /concepts\/good -> .*missing/);
  const json = run('check', '--json');
  assert.equal(json.status, 1);
  assert.equal(JSON.parse(json.stdout).brokenLinks.length, 1);
});

test('publish: one refused page fails the command, the good one still goes out', () => {
  const { run, file } = unit();
  writeFileSync(file('concepts/raw.md'), page('Raw', 'captured: auto\n'));
  writeFileSync(file('concepts/good.md'), page('Good', 'sources: [{title: T}]\n', 'word '.repeat(80)));
  const before = readFileSync(file('concepts/raw.md'), 'utf-8');
  const dry = run('publish', '--dry-run', 'concepts/good');
  assert.equal(dry.status, 0, dry.stdout);
  assert.doesNotMatch(readFileSync(file('concepts/good.md'), 'utf-8'), /publish: true/);

  const result = run('publish', 'wiki/concepts/good.md', 'concepts/raw');
  assert.equal(result.status, 1);
  assert.match(result.stdout, /published +concepts\/good/);
  assert.match(result.stdout, /refused +concepts\/raw/);
  assert.match(readFileSync(file('concepts/good.md'), 'utf-8'), /publish: true/);
  assert.equal(readFileSync(file('concepts/raw.md'), 'utf-8'), before);
});

test('no command reads or changes a file outside the wiki', () => {
  const { dir, run } = unit();
  const secret = page('Outside', '', 'OUTSIDETEXT');
  writeFileSync(join(dir, 'outside.md'), secret);
  for (const id of ['../outside', '../outside.md', 'concepts/../../outside', join(dir, 'outside')])
    for (const command of ['section', 'publish', 'backlinks']) {
      const r = run(command, id);
      assert.equal(r.status, 2, `${command} ${id}`);
      assert.doesNotMatch(r.stdout + r.stderr, /OUTSIDETEXT/);
    }
  assert.equal(run('new', 'concept', '../../evil').status, 1);
  assert.equal(readFileSync(join(dir, 'outside.md'), 'utf-8'), secret);
});

test('broken input is named, and does not take the rest of the wiki down', () => {
  const { dir, run, file } = unit();
  writeFileSync(file('concepts/bad.md'), '---\ntitle: "a" b\n---\nx');
  const manifest = run('manifest');
  assert.equal(manifest.status, 1);
  assert.match(manifest.stderr, /concepts\/bad/);
  const pages = JSON.parse(run('find', '--json').stdout).map((p) => p.id);
  assert.deepEqual(pages.sort(), ['concepts/bad', 'concepts/good']);

  const none = run('find', 'zzz', '--json');
  assert.equal(none.status, 0);
  assert.deepEqual(JSON.parse(none.stdout), []);

  writeFileSync(join(dir, 'cosmicmind.config.json'), '{ "mode": ');
  const config = run('check');
  assert.equal(config.status, 1);
  assert.match(config.stderr, /cosmicmind\.config\.json/);
});

test('the manifest has exactly the fields that its published schema describes', () => {
  const { run, file } = unit();
  writeFileSync(file('concepts/full.md'), page('Full', 'covers: [a]\naliases: [b]\ncreated: 2026-01-01\ncaptured: auto\nsources: [{title: T}]\n'));
  run('manifest');
  const manifest = JSON.parse(readFileSync(file('_manifest.json'), 'utf-8'));
  const schema = JSON.parse(readFileSync(join(repoRoot, 'site/public/manifest.schema.json'), 'utf-8'));
  assert.equal(manifest.$schema, schema.$id);
  const known = (value, { properties, required }) => {
    assert.deepEqual(Object.keys(value).filter((k) => !(k in properties)), []);
    assert.deepEqual(required.filter((k) => !(k in value)), []);
  };
  known(manifest, schema);
  known(manifest.stats, schema.properties.stats);
  const full = manifest.pages.find((p) => p.id === 'concepts/full');
  known(full, schema.$defs.page);
  assert.deepEqual(Object.keys(schema.$defs.page.properties).filter((k) => !(k in full)), []);
});
