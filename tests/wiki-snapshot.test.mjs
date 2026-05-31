import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { snapshot, diffSnapshots, diff, restore } from '../scripts/lib/wiki-snapshot.ts';

function makeDir() {
  const d = mkdtempSync(join(tmpdir(), 'cm-snap-'));
  mkdirSync(join(d, 'sub'));
  writeFileSync(join(d, 'a.md'), 'A');
  writeFileSync(join(d, 'sub', 'b.md'), 'B');
  return d;
}

test('snapshot captures relative path -> content', async () => {
  const d = makeDir();
  const snap = await snapshot(d);
  assert.equal(snap.get('a.md'), 'A');
  assert.equal(snap.get('sub/b.md'), 'B');
});

test('snapshot prunes ignored directories', async () => {
  const d = makeDir();
  mkdirSync(join(d, 'node_modules'));
  writeFileSync(join(d, 'node_modules', 'junk.md'), 'x');
  const snap = await snapshot(d, (rel) => rel.split('/')[0] === 'node_modules');
  assert.ok(!snap.has('node_modules/junk.md'));
  assert.ok(snap.has('a.md'));
});

test('diff reports created / modified / deleted', async () => {
  const d = makeDir();
  const before = await snapshot(d);
  writeFileSync(join(d, 'a.md'), 'A changed');
  writeFileSync(join(d, 'c.md'), 'C');
  rmSync(join(d, 'sub', 'b.md'));
  const result = await diff(before, d);
  assert.deepEqual(result, { created: ['c.md'], modified: ['a.md'], deleted: ['sub/b.md'] });
});

test('restore returns the dir byte-for-byte to the snapshot', async () => {
  const d = makeDir();
  const before = await snapshot(d);
  writeFileSync(join(d, 'a.md'), 'mutated');
  writeFileSync(join(d, 'new.md'), 'new');
  rmSync(join(d, 'sub', 'b.md'));
  await restore(before, d);
  assert.equal(readFileSync(join(d, 'a.md'), 'utf-8'), 'A');
  assert.equal(readFileSync(join(d, 'sub', 'b.md'), 'utf-8'), 'B');
  assert.ok(!existsSync(join(d, 'new.md')));
  assert.deepEqual(diffSnapshots(before, await snapshot(d)), { created: [], modified: [], deleted: [] });
});

test('restore removes directories that only held created files', async () => {
  const d = makeDir();
  const before = await snapshot(d);
  mkdirSync(join(d, 'newcat'));
  writeFileSync(join(d, 'newcat', 'x.md'), 'X');
  await restore(before, d);
  assert.ok(!existsSync(join(d, 'newcat')));
  assert.equal(readFileSync(join(d, 'a.md'), 'utf-8'), 'A'); // pre-existing intact
});
