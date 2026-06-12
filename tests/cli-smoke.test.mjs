import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, existsSync, readFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const artifact = join(repoRoot, 'cosmicmind.mjs');

test('built cosmicmind.mjs generates sidecars in an isolated unit and ignores host siblings', { skip: existsSync(artifact) ? false : 'cosmicmind.mjs not built' }, () => {
  const host = mkdtempSync(join(tmpdir(), 'cm-host-'));
  // Host-repo noise that must be ignored:
  writeFileSync(join(host, 'package.json'), '{"name":"host"}');
  writeFileSync(join(host, 'README.md'), '# host\n[not a wiki link](./elsewhere.md)');

  const unit = join(host, 'docs-wiki');
  mkdirSync(join(unit, 'wiki'), { recursive: true });
  writeFileSync(
    join(unit, 'cosmicmind.config.json'),
    JSON.stringify({ mode: 'headless', paths: { wiki: 'wiki', raw: 'raw' }, site: { enabled: false } }, null, 2),
  );
  writeFileSync(join(unit, 'wiki', 'a.md'), '---\ntitle: "A"\ntags: [t]\n---\n\n## Heading\n\nbody');
  copyFileSync(artifact, join(unit, 'cosmicmind.mjs'));

  // Run from inside the unit; config is found by walking up from cwd.
  execFileSync('node', ['cosmicmind.mjs', 'manifest'], { cwd: unit, stdio: 'pipe' });

  assert.ok(existsSync(join(unit, 'wiki', '_manifest.json')));
  assert.ok(existsSync(join(unit, 'wiki', '_toc.json')));
  const manifest = JSON.parse(readFileSync(join(unit, 'wiki', '_manifest.json'), 'utf-8'));
  assert.equal(manifest.stats.total_pages, 1); // only the unit's page, not host README
  assert.equal(manifest.pages[0].id, 'a');
});

test('built cosmicmind.mjs answers find and section queries', { skip: existsSync(artifact) ? false : 'cosmicmind.mjs not built' }, () => {
  const unit = mkdtempSync(join(tmpdir(), 'cm-find-'));
  mkdirSync(join(unit, 'wiki', 'entities'), { recursive: true });
  writeFileSync(
    join(unit, 'cosmicmind.config.json'),
    JSON.stringify({ mode: 'headless', paths: { wiki: 'wiki', raw: 'raw' }, site: { enabled: false } }, null, 2),
  );
  writeFileSync(
    join(unit, 'wiki', 'entities', 'astro.md'),
    '---\ntitle: "Astro"\ntype: entity\ntags: [framework]\nsummary: "A framework."\n---\n\nLead.\n\n## Quick Reference\n\n- bullet\n\n## Detail\n\nDeep detail text.\n',
  );
  copyFileSync(artifact, join(unit, 'cosmicmind.mjs'));

  const found = execFileSync('node', ['cosmicmind.mjs', 'find', '--tag', 'framework'], { cwd: unit, encoding: 'utf-8' });
  assert.match(found, /entities\/astro/);
  assert.match(found, /A framework\./);

  const foundJson = execFileSync('node', ['cosmicmind.mjs', 'find', '--type', 'entity', '--json'], { cwd: unit, encoding: 'utf-8' });
  assert.equal(JSON.parse(foundJson)[0].id, 'entities/astro');

  const section = execFileSync('node', ['cosmicmind.mjs', 'section', 'entities/astro', 'detail'], { cwd: unit, encoding: 'utf-8' });
  assert.match(section, /^## Detail/);
  assert.match(section, /Deep detail text\./);
  assert.doesNotMatch(section, /Quick Reference/);

  // No slug -> list the available section slugs (mini-TOC).
  const slugs = execFileSync('node', ['cosmicmind.mjs', 'section', 'entities/astro'], { cwd: unit, encoding: 'utf-8' });
  assert.match(slugs, /quick-reference/);
  assert.match(slugs, /detail/);

  // new: scaffold a page, then refuse the near-duplicate.
  const created = execFileSync('node', ['cosmicmind.mjs', 'new', 'concept', 'islands', '--title', 'Islands'], { cwd: unit, encoding: 'utf-8' });
  assert.match(created, /concepts\/islands/);
  assert.ok(existsSync(join(unit, 'wiki', 'concepts', 'islands.md')));
  assert.throws(() =>
    execFileSync('node', ['cosmicmind.mjs', 'new', 'concept', 'astro'], { cwd: unit, stdio: 'pipe' }),
  );
});
