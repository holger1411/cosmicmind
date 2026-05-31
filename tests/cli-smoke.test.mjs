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
