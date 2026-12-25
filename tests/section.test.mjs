import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractSection, listSectionSlugs } from '../scripts/lib/section.ts';

const fixturePage = resolve(
  fileURLToPath(new URL('.', import.meta.url)),
  'fixtures/finder/wiki/concepts/progressive-disclosure.md',
);
const raw = readFileSync(fixturePage, 'utf-8');

test('extracts a section from its heading to the next same-level heading', () => {
  const section = extractSection(raw, 'stages');
  assert.ok(section.startsWith('## Stages'));
  assert.match(section, /Stage overview text\./);
  assert.match(section, /### Stage Detail/); // subsection belongs to the section
  assert.match(section, /Still part of Stages\./);
  assert.doesNotMatch(section, /Why three stages/); // next sibling heading ends it
});

test('headings inside code fences neither match nor terminate a section', () => {
  const section = extractSection(raw, 'stages');
  assert.match(section, /## Not A Heading/); // fence content is included verbatim
  assert.equal(extractSection(raw, 'not-a-heading'), null); // but is not addressable
});

test('duplicate heading texts get deduplicated slugs, matching the TOC sidecar', () => {
  const second = extractSection(raw, 'stages-1');
  assert.ok(second.startsWith('## Stages'));
  assert.match(second, /reuses the same heading text/);
  assert.doesNotMatch(second, /Stage overview text/);
});

test('a section at the end of the file extends to EOF', () => {
  const last = extractSection(raw, 'stages-1');
  assert.ok(last.trimEnd().endsWith('reuses the same heading text.'));
});

test('unknown slug returns null; listSectionSlugs names what exists', () => {
  assert.equal(extractSection(raw, 'nope'), null);
  assert.deepEqual(listSectionSlugs(raw), [
    'quick-reference',
    'stages',
    'stage-detail',
    'why-three-stages',
    'stages-1',
  ]);
});

test('frontmatter is skipped (a heading-like line in frontmatter is ignored)', () => {
  const doc = `---\ntitle: "X"\nsummary: "## fake"\n---\n\n## Real\n\nbody\n`;
  assert.ok(extractSection(doc, 'real').startsWith('## Real'));
  assert.deepEqual(listSectionSlugs(doc), ['real']);
});

test('a section ends at a top-level heading and is not cut by nested fences', () => {
  const doc = '## A\n\n````md\n```\n## Inner\n```\n````\n\nend of A\n\n# Part 2\n\nother';
  assert.equal(extractSection(doc, 'a'), '## A\n\n````md\n```\n## Inner\n```\n````\n\nend of A\n');
});
