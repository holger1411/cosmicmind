// `capture` with a stand-in for the `claude` program: what we hand to it, and
// what happens when it is missing or fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const artifact = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', 'cosmicmind.mjs');
const PAGE = '---\ntitle: "Queue"\ntype: concept\ntags: [t]\nsummary: "S."\n---\n\nWe use a queue.\n';

function capture(agentBody) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cm-agent-')));
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, 'node'));
  if (agentBody !== undefined) {
    writeFileSync(join(bin, 'claude'), `#!${process.execPath}\nconst fs = require('fs');\nconst stdin = fs.readFileSync(0, 'utf-8');\nfs.mkdirSync('wiki/concepts', { recursive: true });\n${agentBody}\n`, { mode: 0o755 });
  }
  const unit = join(dir, 'unit');
  mkdirSync(join(unit, 'wiki', 'concepts'), { recursive: true });
  copyFileSync(artifact, join(unit, 'cosmicmind.mjs'));
  writeFileSync(join(unit, 'cosmicmind.config.json'), '{"mode":"headless"}');
  writeFileSync(join(unit, 'wiki', '_scope.md'), '---\ntitle: "W"\n---\n');
  writeFileSync(join(unit, 's1.jsonl'), JSON.stringify({ message: { role: 'user', content: 'Queue. Key AKIAIOSFODNN7EXAMPLE.' } }));
  const result = spawnSync(process.execPath, ['cosmicmind.mjs', 'capture', '--transcript', 's1.jsonl'], {
    cwd: unit, encoding: 'utf-8', env: { PATH: bin, HOME: dir, TMPDIR: dir, SEEN: join(dir, 'seen.json') },
  });
  const pages = readdirSync(join(unit, 'wiki', 'concepts'));
  const seen = existsSync(join(dir, 'seen.json')) ? JSON.parse(readFileSync(join(dir, 'seen.json'), 'utf-8')) : null;
  return { ...result, out: result.stdout + result.stderr, unit, pages, seen, leftovers: readdirSync(dir) };
}

test('the agent gets file tools only, a copy of the wiki and no secrets', () => {
  const r = capture(`
    fs.writeFileSync(process.env.SEEN, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), stdin }));
    fs.writeFileSync('wiki/concepts/queue.md', ${JSON.stringify(PAGE)});`);
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.pages, ['queue.md']);
  assert.match(readFileSync(join(r.unit, 'wiki', 'concepts', 'queue.md'), 'utf-8'), /captured: auto/);

  const value = (flag) => r.seen.argv[r.seen.argv.indexOf(flag) + 1];
  assert.deepEqual(value('--tools').split(',').sort(), ['Edit', 'Glob', 'Grep', 'Read', 'Write']);
  assert.equal(value('--permission-mode'), 'acceptEdits');
  assert.equal(value('--setting-sources'), '');
  assert.ok(r.seen.argv.includes('--strict-mcp-config'));
  assert.ok(!r.seen.argv.some((a) => /dangerously|bypass|allowed-?tools/i.test(a)));
  assert.ok(!r.seen.cwd.startsWith(r.unit), 'not in the real wiki');
  assert.ok(!existsSync(r.seen.cwd), 'the copy is removed afterwards');
  assert.match(r.seen.stdin, /Queue\. Key \[REDACTED/);
  assert.doesNotMatch(r.seen.stdin + r.seen.argv.join(' '), /AKIAIOSFODNN7EXAMPLE/);
});

test('without claude the message says what to install', () => {
  const r = capture(undefined);
  assert.equal(r.status, 1);
  assert.match(r.out, /Claude Code/);
  assert.match(r.out, /not found/);
  assert.deepEqual(r.pages, []);
});

test('an agent that fails is reported; pages it finished are kept', () => {
  const empty = capture('process.exit(3);');
  assert.equal(empty.status, 1);
  assert.match(empty.out, /claude exited 3/);

  const partial = capture(`fs.writeFileSync('wiki/concepts/queue.md', ${JSON.stringify(PAGE)}); process.exit(3);`);
  assert.deepEqual(partial.pages, ['queue.md']);
  assert.match(partial.out, /claude exited 3/);
});
