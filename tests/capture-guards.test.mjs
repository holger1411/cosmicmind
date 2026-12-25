import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SENTINEL, sessionIdFromPath, appendedText, appendCaptured, ensureMinimalFrontmatter, stampProvenance } from '../scripts/lib/capture-guards.ts';
import { parseFrontmatter } from '../scripts/lib/frontmatter.ts';

test('sessionIdFromPath strips dir and extension', () => {
  assert.equal(sessionIdFromPath('/tmp/tasks/a1b2c3.jsonl'), 'a1b2c3');
  assert.equal(sessionIdFromPath('session-99.json'), 'session-99');
});

test('appendedText returns what was added at the end', () => {
  assert.equal(appendedText('# P\n\nProse.\n', `# P\n\nProse.\n\n${SENTINEL}\n- fact\n`), `${SENTINEL}\n- fact`);
  assert.equal(appendedText('prose', 'prose\n'), ''); // whitespace only: nothing added
});

test('appendedText rejects any change to existing content', () => {
  assert.equal(appendedText('Human prose.', `EDITED prose.\n\n${SENTINEL}\n- fact`), null);
  assert.equal(appendedText('Human prose.', 'Human prose. And more'), null); // extends the last line
  // Earlier captures are protected too, not only the text above the marker.
  assert.equal(appendedText(`prose\n${SENTINEL}\n- old`, `prose\n${SENTINEL}\n- new`), null);
});

test('appendCaptured adds the marker once', () => {
  const first = appendCaptured('prose\n', '- a');
  assert.equal(first, `prose\n\n${SENTINEL}\n- a\n`);
  assert.equal(appendCaptured(first, `${SENTINEL}\n- b`), `prose\n\n${SENTINEL}\n- a\n\n- b\n`);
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

test('stampProvenance: an unreviewed page is never public, forged provenance is dropped', () => {
  const page = '---\ntitle: "Foo"\npublish: true\ncaptured_from:\n  nested: value\ntype: note\n---\nbody';
  const { data } = parseFrontmatter(stampProvenance(page, '2026-01-01T00:00:00Z', 'a: "b"'));
  assert.equal(data.publish, false);
  assert.equal(data.captured_from, 'a: "b"');
  assert.equal(data.title, 'Foo');
});

test('ensureMinimalFrontmatter keeps broken frontmatter and the body readable', () => {
  const out = ensureMinimalFrontmatter('---\ntitle: a: b\n---\n\nThe fact.', 'concepts/my-page.md');
  const { data, error } = parseFrontmatter(out);
  assert.equal(error, undefined);
  assert.equal(data.title, 'My Page');
  assert.match(out, /The fact\./);
  assert.match(out, /title: a: b/);
});

test('a marker inside the frontmatter does not count', () => {
  const text = `---\ntitle: T\nsummary: |\n  ${SENTINEL}\n---\nprose\n`;
  assert.match(appendCaptured(text, '- new'), /prose\n\n<!-- cosmicmind:captured -->\n- new/);
});
