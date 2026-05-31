import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../scripts/lib/config.ts';
import { capture } from '../scripts/lib/capture.ts';
import { SENTINEL } from '../scripts/lib/capture-guards.ts';

function makeUnit() {
  const root = mkdtempSync(join(tmpdir(), 'cm-cap-'));
  mkdirSync(join(root, 'wiki', 'concepts'), { recursive: true });
  mkdirSync(join(root, 'raw'), { recursive: true });
  writeFileSync(join(root, 'cosmicmind.config.json'),
    JSON.stringify({ mode: 'headless', paths: { wiki: 'wiki', raw: 'raw' }, site: { enabled: false } }, null, 2));
  writeFileSync(join(root, 'wiki', '_scope.md'), '---\ntitle: "Test"\n---\nscope');
  writeFileSync(join(root, 'wiki', 'concepts', 'existing.md'),
    '---\ntitle: "Existing"\ntype: concept\n---\n\nHuman prose.');
  writeFileSync(join(root, 'sess1.jsonl'),
    JSON.stringify({ message: { role: 'user', content: 'We decided X. Secret token AKIAIOSFODNN7EXAMPLE.' } }));
  return root;
}

const opts = (root, runAgent, extra = {}) => ({
  transcriptPath: join(root, 'sess1.jsonl'),
  runAgent,
  now: () => '2026-05-31T00:00:00Z',
  ...extra,
});

test('clean run: new page stamped, existing page appended, manifest + log written', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'decision-x.md'),
      '---\ntitle: "Decision X"\ntype: concept\ntags: [decision]\n---\n\nWe decided X.');
    const ex = join(wikiDir, 'concepts', 'existing.md');
    writeFileSync(ex, readFileSync(ex, 'utf-8') + `\n\n${SENTINEL}\n### Captured\n- We decided X.`);
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'captured');
  assert.deepEqual(result.created, ['concepts/decision-x.md']);
  assert.deepEqual(result.appended, ['concepts/existing.md']);
  const created = readFileSync(join(root, 'wiki', 'concepts', 'decision-x.md'), 'utf-8');
  assert.match(created, /captured: auto/);
  assert.match(created, /captured_from: sess1/);
  assert.ok(existsSync(join(root, 'wiki', '_manifest.json')));
  assert.match(readFileSync(join(root, 'wiki', 'log.md'), 'utf-8'), /capture \| session sess1/);
});

test('the transcript is redacted before the agent sees it', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  let seen = '';
  const runAgent = async ({ transcript }) => { seen = transcript; };
  await capture(cfg, opts(root, runAgent));
  assert.doesNotMatch(seen, /AKIAIOSFODNN7EXAMPLE/);
  assert.match(seen, /\[REDACTED:aws-access-key\]/);
});

test('Guard 2 (secret in output) aborts and rolls back', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'leak.md'),
      '---\ntitle: "Leak"\ntype: concept\n---\n\nkey AKIAIOSFODNN7EXAMPLE');
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'aborted');
  assert.equal(result.guard, 'secret');
  assert.ok(!existsSync(join(root, 'wiki', 'concepts', 'leak.md')));
});

test('Guard 1 (editing human prose above the sentinel) aborts and restores', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'existing.md'),
      '---\ntitle: "Existing"\ntype: concept\n---\n\nREWRITTEN prose.');
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'aborted');
  assert.equal(result.guard, 'sentinel');
  assert.equal(readFileSync(join(root, 'wiki', 'concepts', 'existing.md'), 'utf-8'),
    '---\ntitle: "Existing"\ntype: concept\n---\n\nHuman prose.');
});

test('Guard 0 (writing outside wiki/) aborts, removes stray, leaves wiki untouched', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, '..', 'raw', 'stray.md'), 'AKIAIOSFODNN7EXAMPLE');
    writeFileSync(join(wikiDir, 'concepts', 'ok.md'), '---\ntitle: "Ok"\ntype: concept\n---\nbody');
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'aborted');
  assert.equal(result.guard, 'containment');
  assert.ok(!existsSync(join(root, 'raw', 'stray.md')));
  assert.ok(!existsSync(join(root, 'wiki', 'concepts', 'ok.md')));
});

test('Guard 3 (new page missing frontmatter) aborts', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'bad.md'), 'no frontmatter here');
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'aborted');
  assert.equal(result.guard, 'provenance');
  assert.ok(!existsSync(join(root, 'wiki', 'concepts', 'bad.md')));
});

test('agent failure is non-fatal and leaves wiki untouched', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async () => { throw new Error('boom'); };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'skipped');
  assert.match(readFileSync(join(root, 'wiki', 'concepts', 'existing.md'), 'utf-8'), /Human prose\./);
});

test('agent writes nothing -> status nothing', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const result = await capture(cfg, opts(root, async () => {}));
  assert.equal(result.status, 'nothing');
});

test('dry-run does not invoke the agent and writes nothing', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  let called = false;
  const result = await capture(cfg, opts(root, async () => { called = true; }, { dryRun: true }));
  assert.equal(called, false);
  assert.equal(result.status, 'nothing');
  assert.ok(!existsSync(join(root, 'wiki', '_manifest.json')));
});

test('Guard 2 catches a secret written into wiki/assets/ and rolls back', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    mkdirSync(join(wikiDir, 'assets'), { recursive: true });
    writeFileSync(join(wikiDir, 'assets', 'leak.txt'), 'AKIAIOSFODNN7EXAMPLE');
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'aborted');
  assert.equal(result.guard, 'secret');
  assert.ok(!existsSync(join(root, 'wiki', 'assets', 'leak.txt')));
});

test('a secret-shaped transcript filename is not leaked into captured_from', async () => {
  const root = makeUnit();
  const tname = 'ghp_1234567890abcdefghijklmnopqrstuvwx.jsonl';
  writeFileSync(join(root, tname), JSON.stringify({ message: { role: 'user', content: 'We decided Y.' } }));
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'y.md'), '---\ntitle: "Y"\ntype: concept\n---\nbody');
  };
  const result = await capture(cfg, { transcriptPath: join(root, tname), runAgent, now: () => '2026-05-31T00:00:00Z' });
  assert.equal(result.status, 'captured');
  const created = readFileSync(join(root, 'wiki', 'concepts', 'y.md'), 'utf-8');
  assert.doesNotMatch(created, /ghp_1234567890abcdefghijklmnopqrstuvwx/);
  assert.match(created, /captured_from: redacted-session/);
});
