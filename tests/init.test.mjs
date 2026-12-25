import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const artifact = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', 'cosmicmind.mjs');

/** A host project that has downloaded nothing but the single CLI file. */
function host() {
  const dir = mkdtempSync(join(tmpdir(), 'cm-init-'));
  copyFileSync(artifact, join(dir, 'cosmicmind.mjs'));
  return dir;
}
const cli = (cwd, ...args) => spawnSync('node', ['cosmicmind.mjs', ...args], { cwd, encoding: 'utf-8' });

test('init: one file becomes a working wiki that passes its own check', () => {
  const dir = host();
  execFileSync('node', ['cosmicmind.mjs', 'init', 'docs-wiki', '--title', 'My "Docs"'], { cwd: dir });
  const unit = join(dir, 'docs-wiki');
  assert.ok(existsSync(join(unit, 'CLAUDE.md')));
  const check = cli(unit, 'check', '--strict');
  assert.equal(check.status, 0, check.stdout);
  assert.equal(cli(unit, 'new', 'concept', 'first-idea').status, 0);
  assert.match(cli(unit, 'find', 'first', 'idea').stdout, /concepts\/first-idea/);
  assert.equal(JSON.parse(readFileSync(join(unit, 'wiki', '_manifest.json'), 'utf-8')).site.title, 'My "Docs"');
});

test('init never overwrites: it refuses and writes nothing', () => {
  const dir = host();
  writeFileSync(join(dir, 'CLAUDE.md'), 'mine');
  const result = cli(dir, 'init', '.');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /CLAUDE\.md/);
  assert.equal(readFileSync(join(dir, 'CLAUDE.md'), 'utf-8'), 'mine');
  assert.deepEqual(readdirSync(dir).sort(), ['CLAUDE.md', 'cosmicmind.mjs']);

  mkdirSync(join(dir, 'other', 'wiki'), { recursive: true });
  writeFileSync(join(dir, 'other', 'wiki', 'page.md'), 'x');
  assert.equal(cli(dir, 'init', 'other').status, 1);
});

test('command line: help, typos and missing values are explained', () => {
  const dir = host();
  assert.equal(cli(dir, '--help').status, 0);
  cli(dir, 'init', 'w');
  const unit = join(dir, 'w');
  for (const args of [['fnid'], ['find', '--tga', 'x'], ['find', '--tag'], ['section', '../../secret']])
    assert.equal(cli(unit, ...args).status, 2, args.join(' '));
  assert.equal(cli(unit, 'find', '--type=note').status, 0);
  assert.match(cli(dir, 'check').stderr, /init docs-wiki/);
});

test('init keeps a cosmicmind.mjs that is already there, and explains a blocked folder', () => {
  const dir = host();
  mkdirSync(join(dir, 'own'));
  writeFileSync(join(dir, 'own', 'cosmicmind.mjs'), 'MINE');
  assert.equal(cli(dir, 'init', 'own').status, 1);
  assert.equal(readFileSync(join(dir, 'own', 'cosmicmind.mjs'), 'utf-8'), 'MINE');

  mkdirSync(join(dir, 'blocked'));
  writeFileSync(join(dir, 'blocked', 'wiki'), 'a file');
  assert.match(cli(dir, 'init', 'blocked').stderr, /wiki \(not a folder\)/);
  assert.deepEqual(readdirSync(join(dir, 'blocked')), ['wiki']);
  assert.equal(cli(dir, 'init', '.').status, 0); // runs from inside the new unit
});
