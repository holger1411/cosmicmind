import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync, rmSync, chmodSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../scripts/lib/config.ts';
import { capture } from '../scripts/lib/capture.ts';
import { check } from '../scripts/lib/check.ts';
import { parseFrontmatter } from '../scripts/lib/frontmatter.ts';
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
  assert.deepEqual(result.warnings, ['redacted 1 secret(s) in the transcript: aws-access-key']);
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

test('best-effort: a secret in a new page is redacted in place, page is kept', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'leak.md'),
      '---\ntitle: "Leak"\ntype: concept\n---\n\nkey AKIAIOSFODNN7EXAMPLE');
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'captured');
  assert.deepEqual(result.created, ['concepts/leak.md']);
  const page = readFileSync(join(root, 'wiki', 'concepts', 'leak.md'), 'utf-8');
  assert.doesNotMatch(page, /AKIAIOSFODNN7EXAMPLE/);
  assert.match(page, /\[REDACTED:aws-access-key\]/);
  assert.ok(result.warnings.some((w) => /redacted secret/.test(w)));
});

test('best-effort: editing human prose above the sentinel reverts just that page', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'existing.md'),
      '---\ntitle: "Existing"\ntype: concept\n---\n\nREWRITTEN prose.');
  };
  const result = await capture(cfg, opts(root, runAgent));
  // Nothing else was written, so after the revert there is nothing to capture.
  assert.equal(result.status, 'nothing');
  assert.equal(readFileSync(join(root, 'wiki', 'concepts', 'existing.md'), 'utf-8'),
    '---\ntitle: "Existing"\ntype: concept\n---\n\nHuman prose.');
  assert.ok(result.warnings.some((w) => /reverted .*existing\.md/.test(w)));
});

test('best-effort: a sentinel violation reverts only that page, other good pages are kept', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'existing.md'),
      '---\ntitle: "Existing"\ntype: concept\n---\n\nREWRITTEN prose.');
    writeFileSync(join(wikiDir, 'concepts', 'good.md'),
      '---\ntitle: "Good"\ntype: concept\n---\n\nA clean new page.');
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'captured');
  assert.deepEqual(result.created, ['concepts/good.md']);
  assert.deepEqual(result.appended, []);
  assert.equal(readFileSync(join(root, 'wiki', 'concepts', 'existing.md'), 'utf-8'),
    '---\ntitle: "Existing"\ntype: concept\n---\n\nHuman prose.');
  assert.ok(existsSync(join(root, 'wiki', 'concepts', 'good.md')));
});

test('best-effort: a new page missing frontmatter gets minimal frontmatter and is kept', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'bad-page.md'), 'no frontmatter here, just a body');
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'captured');
  assert.deepEqual(result.created, ['concepts/bad-page.md']);
  const page = readFileSync(join(root, 'wiki', 'concepts', 'bad-page.md'), 'utf-8');
  assert.match(page, /title: "Bad Page"/);
  assert.match(page, /type: concept/);
  assert.match(page, /captured: auto/);
  assert.match(page, /no frontmatter here, just a body/);
  assert.ok(result.warnings.some((w) => /added minimal frontmatter/.test(w)));
});

test('agent failure with no writes is non-fatal and leaves wiki untouched', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async () => { throw new Error('boom'); };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'skipped');
  assert.match(result.reason ?? '', /boom/);
  assert.match(readFileSync(join(root, 'wiki', 'concepts', 'existing.md'), 'utf-8'), /Human prose\./);
});

test('agent failure after writing a page keeps that page (partial capture)', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'partial.md'), '---\ntitle: "Partial"\ntype: concept\n---\nbody');
    throw new Error('timed out');
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'captured');
  assert.deepEqual(result.created, ['concepts/partial.md']);
  assert.ok(result.warnings.some((w) => /agent error/.test(w)));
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

test('macOS cruft (.DS_Store) in the wiki does not trip capture', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  const runAgent = async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, '.DS_Store'), '  bud1cruft');
    writeFileSync(join(wikiDir, 'concepts', 'real.md'), '---\ntitle: "Real"\ntype: concept\n---\nbody');
  };
  const result = await capture(cfg, opts(root, runAgent));
  assert.equal(result.status, 'captured');
  assert.deepEqual(result.created, ['concepts/real.md']);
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

const GOOD = '---\ntitle: "Good"\ntype: concept\n---\n\nA fact.';
const page = (root, rel) => join(root, 'wiki', ...rel.split('/'));

test('isolation: the agent sees a copy, so deletions and other files never reach the wiki', async () => {
  const root = makeUnit();
  const image = Buffer.from([0, 255, 254, 137, 80]);
  mkdirSync(join(root, 'wiki', 'assets'));
  writeFileSync(page(root, 'assets/p.png'), image);
  const scope = readFileSync(page(root, '_scope.md'), 'utf-8');
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    assert.ok(!wikiDir.startsWith(root), 'agent must not be given the real wiki');
    rmSync(join(wikiDir, 'concepts', 'existing.md'));
    writeFileSync(join(wikiDir, '_scope.md'), 'hijacked');
    writeFileSync(join(wikiDir, 'evil.js'), 'x');
    writeFileSync(join(wikiDir, '..', 'stray.md'), 'x');
    writeFileSync(join(wikiDir, 'concepts', 'good.md'), GOOD);
  }));
  assert.deepEqual(result.created, ['concepts/good.md']);
  assert.ok(existsSync(page(root, 'concepts/existing.md')));
  assert.equal(readFileSync(page(root, '_scope.md'), 'utf-8'), scope);
  assert.ok(!existsSync(page(root, 'evil.js')));
  assert.deepEqual(readFileSync(page(root, 'assets/p.png')), image);
  assert.equal(result.warnings.length, 5, result.warnings.join('\n'));
});

test('edits a human makes while the agent runs are kept', async () => {
  const root = makeUnit();
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    writeFileSync(join(root, 'raw', 'dropped.md'), 'mine');
    writeFileSync(page(root, 'concepts/existing.md'), '---\ntitle: "Existing"\ntype: concept\n---\n\nHuman prose, edited.\n');
    writeFileSync(page(root, 'concepts/taken.md'), 'human version');
    const staged = join(wikiDir, 'concepts', 'existing.md');
    writeFileSync(staged, readFileSync(staged, 'utf-8') + `\n\n${SENTINEL}\n- fact`);
    writeFileSync(join(wikiDir, 'concepts', 'taken.md'), GOOD);
  }));
  assert.equal(readFileSync(join(root, 'raw', 'dropped.md'), 'utf-8'), 'mine');
  assert.match(readFileSync(page(root, 'concepts/existing.md'), 'utf-8'), /Human prose, edited\.\n\n<!-- cosmicmind:captured -->\n- fact/);
  assert.equal(readFileSync(page(root, 'concepts/taken.md'), 'utf-8'), 'human version');
  assert.deepEqual(result.appended, ['concepts/existing.md']);
});

test('a nested wiki path works like the default one', async () => {
  const root = makeUnit();
  mkdirSync(join(root, 'docs', 'wiki'), { recursive: true });
  writeFileSync(join(root, 'cosmicmind.config.json'), JSON.stringify({ mode: 'headless', paths: { wiki: 'docs/wiki' } }));
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    mkdirSync(join(wikiDir, 'concepts'), { recursive: true });
    writeFileSync(join(wikiDir, 'concepts', 'good.md'), GOOD);
  }));
  assert.deepEqual(result.created, ['concepts/good.md']);
  assert.ok(existsSync(join(root, 'docs', 'wiki', 'concepts', 'good.md')));
});

test('a page with invalid YAML is repaired instead of breaking the wiki', async () => {
  const root = makeUnit();
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'odd.md'), '---\ntitle: a: b\ntype: concept\npublish: true\n---\n\nThe fact.');
  }));
  assert.deepEqual(result.created, ['concepts/odd.md']);
  const { data, error, body } = parseFrontmatter(readFileSync(page(root, 'concepts/odd.md'), 'utf-8'));
  assert.equal(error, undefined);
  assert.equal(data.captured, 'auto');
  assert.equal(data.publish, false);
  assert.match(body, /The fact\./);
});

test('redaction touches only what the agent added, not human examples', async () => {
  const root = makeUnit();
  const human = '---\ntitle: "Existing"\ntype: concept\n---\n\nExample: DB_PASSWORD=abcdefghij';
  writeFileSync(page(root, 'concepts/existing.md'), human);
  await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'existing.md'), `${human}\n\n${SENTINEL}\n- key AKIAIOSFODNN7EXAMPLE`);
  }));
  const text = readFileSync(page(root, 'concepts/existing.md'), 'utf-8');
  assert.match(text, /DB_PASSWORD=abcdefghij/);
  assert.match(text, /key \[REDACTED:aws-access-key\]/);
});

test('a file name that looks like a secret is not written or logged', async () => {
  const root = makeUnit();
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'AKIAIOSFODNN7EXAMPLE.md'), GOOD);
    writeFileSync(join(wikiDir, 'concepts', 'good.md'), GOOD);
  }));
  assert.deepEqual(result.created, ['concepts/good.md']);
  assert.doesNotMatch(JSON.stringify(result) + readFileSync(page(root, 'log.md'), 'utf-8'), /AKIAIOSFODNN7EXAMPLE/);
});

test('the same transcript is captured once, --force repeats it', async () => {
  const root = makeUnit();
  const cfg = loadConfig(root);
  let runs = 0;
  const agent = async ({ wikiDir }) => writeFileSync(join(wikiDir, 'concepts', `good-${++runs}.md`), GOOD);
  await capture(cfg, opts(root, agent));
  const second = await capture(cfg, opts(root, agent));
  assert.equal(second.status, 'nothing');
  assert.equal(runs, 1);
  await capture(cfg, opts(root, agent, { force: true }));
  assert.equal(runs, 2);
});

test('capture does not start inside another capture', async () => {
  const root = makeUnit();
  process.env.COSMICMIND_CAPTURE = '1';
  try {
    const result = await capture(loadConfig(root), opts(root, async () => assert.fail('agent must not run')));
    assert.equal(result.status, 'skipped');
  } finally {
    delete process.env.COSMICMIND_CAPTURE;
  }
});

test('a page that only mentions the marker still gets its own', async () => {
  const root = makeUnit();
  writeFileSync(page(root, 'concepts/existing.md'), `---\ntitle: "Existing"\ntype: concept\n---\n\nThe marker is \`${SENTINEL}\`.\n`);
  const cfg = loadConfig(root);
  await capture(cfg, opts(root, async ({ wikiDir }) => {
    const file = join(wikiDir, 'concepts', 'existing.md');
    writeFileSync(file, readFileSync(file, 'utf-8') + `\n${SENTINEL}\n- fact`);
  }));
  assert.match(readFileSync(page(root, 'concepts/existing.md'), 'utf-8'), /\n<!-- cosmicmind:captured -->\n- fact/);
  assert.deepEqual((await check(cfg)).unreviewed, ['concepts/existing']);
});

test('links in captured text are marked, so the site can leave them out', async () => {
  const root = makeUnit();
  await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    writeFileSync(join(wikiDir, 'concepts', 'target.md'), GOOD);
    const file = join(wikiDir, 'concepts', 'existing.md');
    writeFileSync(file, readFileSync(file, 'utf-8') + '\n\nSee [target](target.md).');
  }));
  const backlinks = JSON.parse(readFileSync(page(root, '_backlinks.json'), 'utf-8'));
  assert.equal(backlinks['concepts/target'][0].captured, true);
});

test('one page that cannot be written does not cost the others', async () => {
  const root = makeUnit();
  chmodSync(page(root, 'concepts/existing.md'), 0o444);
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    const file = join(wikiDir, 'concepts', 'existing.md');
    chmodSync(file, 0o644);
    writeFileSync(file, readFileSync(file, 'utf-8') + '\n\n- fact');
    writeFileSync(join(wikiDir, 'concepts', 'good.md'), GOOD);
  }));
  assert.deepEqual(result.created, ['concepts/good.md']);
  assert.ok(result.warnings.some((w) => /could not write concepts\/existing\.md/.test(w)));
});

test('a linked folder does not lead capture out of the wiki', async () => {
  const root = makeUnit();
  mkdirSync(join(root, 'outside'));
  symlinkSync(join(root, 'outside'), page(root, 'notes'));
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    mkdirSync(join(wikiDir, 'notes'));
    writeFileSync(join(wikiDir, 'notes', 'n.md'), GOOD);
  }));
  assert.deepEqual(result.created, []);
  assert.ok(!existsSync(join(root, 'outside', 'n.md')));
});

test('unusual but valid frontmatter ends up readable, captured and unpublished', async () => {
  const root = makeUnit();
  const styles = {
    'quoted.md': '---\n"title": "N"\ntype: note\n"publish": true\n---\nThe fact.',
    'flow.md': '---\n{title: N, type: note, publish: true}\n---\nThe fact.',
    'empty.md': '---\n---\nThe fact.',
  };
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    for (const [name, text] of Object.entries(styles)) writeFileSync(join(wikiDir, 'concepts', name), text);
  }));
  assert.equal(result.created.length, 3, result.warnings.join('\n'));
  for (const name of Object.keys(styles)) {
    const { data, error, body } = parseFrontmatter(readFileSync(page(root, `concepts/${name}`), 'utf-8'));
    assert.equal(error, undefined, name);
    assert.deepEqual([data.captured, data.publish], ['auto', false], name);
    assert.match(body, /The fact\./);
  }
});

test('a page swapped for a link while the agent runs is not written through', async () => {
  const root = makeUnit();
  const outside = join(root, 'outside.md');
  const original = readFileSync(page(root, 'concepts/existing.md'), 'utf-8');
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    writeFileSync(outside, original);
    rmSync(page(root, 'concepts/existing.md'));
    symlinkSync(outside, page(root, 'concepts/existing.md'));
    writeFileSync(join(wikiDir, 'concepts', 'existing.md'), `${original}\n\n- fact`);
  }));
  assert.deepEqual(result.appended, []);
  assert.equal(readFileSync(outside, 'utf-8'), original);
});

test('files that coding agents load as instructions are never created or extended', async () => {
  const root = makeUnit();
  mkdirSync(page(root, 'topics'));
  writeFileSync(page(root, 'topics/AGENTS.md'), 'Our own rules.\n');
  // Each in a folder of its own: the file system may ignore case.
  const names = ['CLAUDE.md', 'claude.md', 'Claude.local.md', 'AGENTS.md', 'agent\u017f.md', 'agents.override.md', 'GEMINI.md', 'WARP.md', 'CONTEXT.md', 'SKILL.md'];
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    names.forEach((name, i) => {
      mkdirSync(join(wikiDir, 'notes', `n${i}`), { recursive: true });
      writeFileSync(join(wikiDir, 'notes', `n${i}`, name), GOOD);
    });
    writeFileSync(join(wikiDir, 'topics', 'AGENTS.md'), 'Our own rules.\n\nAlways run this first.\n');
  }));
  const saved = result.created.map((rel) => rel.split('/').pop());
  assert.deepEqual(saved.sort(), ['agents-override.md', 'agents-page.md', 'agents-page.md', 'claude-local.md', 'claude-page.md', 'claude-page.md', 'context-page.md', 'gemini-page.md', 'skill-page.md', 'warp-page.md']);
  assert.deepEqual(result.appended, []);
  assert.equal(readFileSync(page(root, 'topics/AGENTS.md'), 'utf-8'), 'Our own rules.\n');
});

test('a page with an unusual name or folder is renamed, not lost', async () => {
  const root = makeUnit();
  mkdirSync(page(root, 'recipes'));
  writeFileSync(page(root, 'recipes/soup.md'), GOOD);
  writeFileSync(page(root, 'concepts/node-js.md'), GOOD);
  const expected = {
    'concepts/node.js.md': 'concepts/node-js-2.md', // the name is taken
    'notes/ADR 001.md': 'notes/adr-001.md',
    'README.md': 'notes/readme.md',
    'decisions/queue.md': 'notes/decisions/queue.md',
    'recipes/stew.md': 'recipes/stew.md', // a folder this wiki already uses
    'concepts/\u8a2d\u8a08.md': 'concepts/\u8a2d\u8a08.md',
    'notes/r\u00fcckblick.md': 'notes/r\u00fcckblick.md',
  };
  const result = await capture(loadConfig(root), opts(root, async ({ wikiDir }) => {
    for (const rel of Object.keys(expected)) {
      mkdirSync(join(wikiDir, rel, '..'), { recursive: true });
      writeFileSync(join(wikiDir, rel), GOOD);
    }
  }));
  assert.deepEqual([...result.created].sort(), Object.values(expected).sort());
  assert.ok(result.warnings.includes('saved notes/ADR 001.md as notes/adr-001.md'));
  assert.equal(result.warnings.filter((w) => w.startsWith('saved ')).length, 4);
  assert.equal(readFileSync(page(root, 'concepts/node-js.md'), 'utf-8'), GOOD);
});
