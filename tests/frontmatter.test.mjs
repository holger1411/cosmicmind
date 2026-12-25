import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontmatter, schemaIssues, yamlString } from '../scripts/lib/frontmatter.ts';

test('frontmatter never runs code', () => {
  globalThis.pwned = false;
  for (const lang of ['js', 'javascript', 'coffee']) {
    const result = parseFrontmatter(`---${lang}\n{ title: (globalThis.pwned = true) }\n---\nbody`);
    assert.match(result.error, /unsupported/);
  }
  assert.match(parseFrontmatter('---\nx: !!js/function "function(){ globalThis.pwned = true }"\n---\n').error, /invalid YAML/);
  assert.equal(globalThis.pwned, false);
});

test('splits data and body, also with CRLF, a BOM or an empty block', () => {
  assert.deepEqual(parseFrontmatter('---\na: 1\n---\nbody'), { data: { a: 1 }, body: 'body', present: true });
  assert.deepEqual(parseFrontmatter('\uFEFF---\r\na: 1\r\n---\r\nbody').data, { a: 1 });
  assert.deepEqual(parseFrontmatter('---\n---\nbody'), { data: {}, body: 'body', present: true });
  assert.equal(parseFrontmatter('no block').present, false);
  assert.equal(parseFrontmatter('---\n\nA rule, then text.').present, false);
});

test('unusable blocks are explained, with the line in the file', () => {
  assert.match(parseFrontmatter('---\nok: 1\ntitle: a: b\n---\n').error, /invalid YAML.*\(line 3\)/);
  assert.match(parseFrontmatter('---\ntitle: x\nbody').error, /never closed/);
  assert.match(parseFrontmatter('---\n- a\n---\n').error, /key: value/);
});

test('yamlString round-trips any title', () => {
  for (const s of ['a: b', '"q" \\ #', 'ümlaut – 日本', "it's", 'line\nbreak'])
    assert.equal(parseFrontmatter(`---\nt: ${yamlString(s)}\n---\n`).data.t, s);
});

test('schemaIssues allows only web addresses as source urls', () => {
  const issues = (url) => schemaIssues({ title: 'T', sources: [{ title: 'S', url }] }).length;
  assert.equal(issues('https://example.com/a'), 0);
  for (const url of ['./README.md', 'javascript:alert(1)', 'data:text/html,x']) assert.equal(issues(url), 1, url);
});

test('blocks that only Astro would read are an error, not an empty page', () => {
  for (const raw of ['\n---\ntitle: A\npublish: true\n---\nx', '  \n\n---\npublish: true\n---\nx', '+++\npublish = true\n+++\nx'])
    assert.match(parseFrontmatter(raw).error, /first line/, JSON.stringify(raw));
  assert.equal(parseFrontmatter('\nText.\n\n---\n\nMore: text').error, undefined);
});
