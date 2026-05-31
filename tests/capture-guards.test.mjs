import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SENTINEL, sessionIdFromPath, aboveSentinelUnchanged, stampProvenance } from '../scripts/lib/capture-guards.ts';

test('sessionIdFromPath strips dir and extension', () => {
  assert.equal(sessionIdFromPath('/tmp/tasks/a1b2c3.jsonl'), 'a1b2c3');
  assert.equal(sessionIdFromPath('session-99.json'), 'session-99');
});

test('aboveSentinelUnchanged: append below a new sentinel is allowed', () => {
  const before = '# Page\n\nHuman prose.';
  const after = `# Page\n\nHuman prose.\n\n${SENTINEL}\n### Captured\n- fact`;
  assert.equal(aboveSentinelUnchanged(before, after), true);
});

test('aboveSentinelUnchanged: editing prose above the sentinel is rejected', () => {
  const before = '# Page\n\nHuman prose.';
  const after = `# Page\n\nEDITED prose.\n\n${SENTINEL}\n- fact`;
  assert.equal(aboveSentinelUnchanged(before, after), false);
});

test('aboveSentinelUnchanged: a modified file with no sentinel is rejected', () => {
  assert.equal(aboveSentinelUnchanged('a', 'a changed'), false);
});

test('aboveSentinelUnchanged: appending under an existing sentinel keeps the region byte-equal', () => {
  const before = `# P\nprose\n${SENTINEL}\n- old`;
  const after = `# P\nprose\n${SENTINEL}\n- old\n- new`;
  assert.equal(aboveSentinelUnchanged(before, after), true);
});

test('aboveSentinelUnchanged: tampering above an EXISTING sentinel is rejected', () => {
  const before = `# P\nprose\n${SENTINEL}\n- old`;
  const after = `# P\nEDITED\n${SENTINEL}\n- old\n- new`;
  assert.equal(aboveSentinelUnchanged(before, after), false);
});

test('stampProvenance injects the provenance block into frontmatter', () => {
  const page = '---\ntitle: "Foo"\ntype: concept\ntags: [x]\n---\n\nbody';
  const out = stampProvenance(page, '2026-05-31T00:00:00Z', 'sess1');
  assert.match(out, /captured: auto/);
  assert.match(out, /captured_at: 2026-05-31T00:00:00Z/);
  assert.match(out, /captured_from: sess1/);
  assert.match(out, /capture_confidence: medium/);
  assert.match(out, /title: "Foo"/); // original kept
});

test('stampProvenance keeps an agent-provided confidence', () => {
  const page = '---\ntitle: "Foo"\ntype: concept\ncapture_confidence: high\n---\nbody';
  const out = stampProvenance(page, 'T', 's');
  assert.match(out, /capture_confidence: high/);
  assert.doesNotMatch(out, /capture_confidence: medium/);
});

test('stampProvenance returns null when required frontmatter is missing', () => {
  assert.equal(stampProvenance('no frontmatter', 'T', 's'), null);
  assert.equal(stampProvenance('---\ntitle: "x"\n---\nbody', 'T', 's'), null); // no type
});
