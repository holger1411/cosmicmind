import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unified } from 'unified';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';
import { sanitizeSchema } from '../src/lib/sanitize-schema.mjs';
import { remarkDropUnreviewed } from '../src/lib/remark-drop-unreviewed.mjs';
import { remarkRewriteLinks } from '../src/lib/remark-rewrite-links.mjs';

// The checkout is itself called "my-wiki": the folder that broke every link.
const wikiDir = '/home/me/my-wiki/docs/wiki';
const published = new Set(['entities/astro', 'notes/a b', 'concepts/foo']);
const files = new Set(['concepts/draft.md', '_scope.md', '../raw/processed/s.md']);
const options = { wikiDir, isPublished: (id) => published.has(id), exists: (path) => files.has(path) };
const text = (value) => ({ type: 'text', value });

function rewrite(url) {
  const tree = { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'link', url, children: [text('label')] }] }] };
  remarkRewriteLinks(options)(tree, { path: `${wikiDir}/concepts/foo.md` });
  const [node] = tree.children[0].children;
  return node.type === 'link' ? node.url : `text:${node.value}`;
}

test('links between pages become site paths, anchors stay', () => {
  assert.equal(rewrite('../entities/astro.md#why'), '/entities/astro/#why');
  assert.equal(rewrite('./foo.md'), '/concepts/foo/');
  assert.equal(rewrite('/entities/astro.md'), '/entities/astro/');
  assert.equal(rewrite('../notes/a%20b.md'), '/notes/a%20b/');
});

test('addresses that are not wiki files are left alone', () => {
  for (const url of ['https://example.com/x.md', 'mailto:a@b.c', '//cdn.example/x', '#here', '/all/'])
    assert.equal(rewrite(url), url);
});

test('links to drafts and unserved files become plain text', () => {
  for (const url of ['draft.md', '../_scope.md', '../../raw/processed/s.md'])
    assert.equal(rewrite(url), 'text:label', url);
});

test('a link to nothing stays, so that the link check fails the build', () => {
  for (const url of ['missing.md', '../../../../../etc/x.md']) assert.equal(rewrite(url), url);
});

test('reference links follow the same rules', () => {
  const tree = {
    type: 'root',
    children: [
      { type: 'paragraph', children: [
        { type: 'linkReference', identifier: 'ok', children: [text('ok')] },
        { type: 'linkReference', identifier: 'draft', children: [text('draft')] },
      ] },
      { type: 'definition', identifier: 'ok', url: '../entities/astro.md' },
      { type: 'definition', identifier: 'draft', url: 'draft.md' },
    ],
  };
  remarkRewriteLinks(options)(tree, { path: `${wikiDir}/concepts/foo.md` });
  assert.deepEqual(tree.children[0].children.map((n) => n.type), ['linkReference', 'text']);
  assert.equal(tree.children[1].url, '/entities/astro/');
});

test('the page ends at the capture marker, whatever stands above it', () => {
  const marker = '<!-- cosmicmind:captured -->';
  const render = (md) => String(unified().use(remarkParse).use(remarkDropUnreviewed).use(remarkRehype).use(rehypeStringify).processSync(md));
  assert.doesNotMatch(render(`ok\n\n${marker}\n- secret plan`), /secret plan/);
  assert.doesNotMatch(render(`ok\n\n\`\`\`js\nnever closed\n\n${marker}\n- secret plan`), /secret plan/);
  assert.doesNotMatch(render(`ok\r\n\r\n${marker}\r\n- secret plan`), /secret plan/);
  assert.match(render(`The marker is \`${marker}\`.\n\nMore.`), /More/);
});

test('sanitizing keeps footnotes and highlighting, drops scripts and layout styles', () => {
  const render = (md) =>
    String(
      unified().use(remarkParse).use(remarkGfm).use(remarkRehype, { allowDangerousHtml: true })
        .use(rehypeRaw).use(rehypeSanitize, sanitizeSchema).use(rehypeStringify).processSync(md),
    );
  const notes = render('a[^1]\n\n[^1]: note');
  const target = notes.match(/href="#([^"]+)"/)[1];
  assert.ok(notes.includes(`id="${target}"`), notes);
  assert.match(render('<span style="color:#fff;font-style:italic">x</span>'), /style="color:#fff/);
  assert.doesNotMatch(render('<span style="position:fixed;inset:0">x</span>'), /style/);
  assert.doesNotMatch(render('<script>alert(1)</script><b onclick="x()">y</b>'), /script|onclick/);
});
