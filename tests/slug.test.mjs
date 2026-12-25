import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import GithubSlugger from 'github-slugger';
import { loadConfig } from '../scripts/lib/config.ts';
import { parseMarkdown } from '../scripts/lib/markdown.ts';
import { collectPages, buildSidecars } from '../scripts/lib/manifest.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

test('toc slugs match github-slugger (rehype-slug parity), incl. duplicates & formatting', async () => {
  const cfg = loadConfig(resolve(here, 'fixtures/slugs'));
  const { toc } = buildSidecars(await collectPages(cfg), cfg);
  const headings = toc['page'];
  assert.ok(headings, 'page should have headings');

  const oracle = new GithubSlugger();
  const expected = headings.map((h) => oracle.slug(h.text));
  const actual = headings.map((h) => h.slug);
  assert.deepStrictEqual(actual, expected);

  // Concrete expectations: duplicate handling and stripped formatting.
  assert.deepStrictEqual(actual, [
    'casting-history',
    'casting-history-1',
    'production--budget',
    'code-and-bold-and-a-link',
  ]);
});

test('underscores in code keep their place; code blocks and comments hold no headings', () => {
  const { headings } = parseMarkdown('## The `on_out_of_scope` policy\n\n~~~\n## Fake\n~~~\n\n<!--\n## Hidden\n-->\n\n## Real');
  assert.deepEqual(headings.map((h) => h.slug), ['the-on_out_of_scope-policy', 'real']);
});
