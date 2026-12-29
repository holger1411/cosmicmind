// The website as a visitor gets it: a wiki full of traps, built with the same
// command a deploy uses. Nothing unpublished may show up in any served file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const fm = (fields, body) => `---\n${fields}\n---\n\n${body}\n`;

const svg = (text) => `<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><title>${text}</title></svg>`;
const PAGES = {
  '_scope.md': fm('title: "Trap wiki"\nsubject: "S"\ninternal_note: LEAK-scope', 'LEAK-scope-body'),
  'log.md': '# Log\n\nLEAK-log',
  'concepts/home.md': fm('title: "Home <b>x</b>"\npublish: true\nsummary: "'+'word '.repeat(38)+'"\ntags: ["c++ / odd"]\nupdated: 2026-01-01\nsources: [{title: S, url: "https://example.com"}]',
    `PUBLIC-home <script>alert("LEAK-script")</script><b onclick="LEAK-handler()">bold</b> [bad](javascript:LEAK-js)
<span style="position:fixed;inset:0">x</span> <iframe src="https://LEAK-frame.example"></iframe>

[a draft](draft.md) [captured](captured.md) [scope](../_scope.md) [other](other.md#part)

<!-- cosmicmind:captured -->
### LEAK-heading
- LEAK-below-marker [x](other.md) ![c](../assets/captured.svg)`),
  'concepts/other.md': fm('title: "Other"\npublish: true\nsummary: "PUBLIC-summary"', 'PUBLIC-other ![A picture](../assets/public.svg)\n\n## Part\n\n```js\nnever closed\n\n<!-- cosmicmind:captured -->\nLEAK-in-fence'),
  'concepts/draft.md': fm('title: "LEAK-draft-title"\npublish: false\ntags: [LEAK-tag]\nupdated: 2026-01-01', 'LEAK-draft [x](other.md) ![d](../assets/draft.svg)'),
  'concepts/captured.md': fm('title: "LEAK-captured-title"\npublish: true\ncaptured: auto\nupdated: 2026-01-01', 'LEAK-captured ![c](../assets/captured-page.svg)'),
  'concepts/\u00fcbersicht.md': fm('title: "Uebersicht"\npublish: true', '<span class="top">fake header</span>\n\n## Content\n\n## Main\n\n```js\nlet a; // note\n```'),
  'concepts/slug.md': fm('title: "Slug"\nslug: concepts/draft\npublish: true', 'PUBLIC-slug'),
  '_private/p.md': fm('title: "P"\npublish: true', 'LEAK-private'),
  'assets/draft.svg': svg('LEAK-image-of-a-draft'),
  'assets/captured-page.svg': svg('LEAK-image-of-a-captured-page'),
  'assets/captured.svg': svg('LEAK-image-below-the-marker'),
  'assets/public.svg': svg('PUBLIC-image'),
  'assets/a.md': fm('title: "A"\npublish: true', 'LEAK-asset'),
};

// Names a page, a page that is gone, and pages nobody may see.
const NAV = [
  { title: 'Start', pages: [{ page: 'concepts/other', label: 'Read me first' }, 'concepts/gone'] },
  { title: 'LEAK-chapter', pages: [{ page: 'concepts/draft', label: 'LEAK-label' }, 'concepts/captured'] },
];

/** Build a copy of this repository around the given wiki. */
async function build(pages) {
  const unit = realpathSync(mkdtempSync(join(tmpdir(), 'cm-site-')));
  const skip = new Set(['node_modules', 'dist', '.astro', 'tests']);
  cpSync(join(repoRoot, 'site'), join(unit, 'site'), { recursive: true, filter: (f) => !skip.has(basename(f)) });
  cpSync(join(repoRoot, 'cosmicmind.mjs'), join(unit, 'cosmicmind.mjs'));
  // Link the packages, not the folder: Astro keeps its content cache in there.
  mkdirSync(join(unit, 'site/node_modules'));
  for (const name of readdirSync(join(repoRoot, 'site/node_modules')))
    if (!['.astro', '.vite'].includes(name)) symlinkSync(join(repoRoot, 'site/node_modules', name), join(unit, 'site/node_modules', name));
  writeFileSync(join(unit, 'cosmicmind.config.json'), JSON.stringify({ mode: 'site', paths: { wiki: 'docs/wiki' }, site: { url: 'https://wiki.example.org', nav: NAV } }));
  for (const [rel, text] of Object.entries(pages)) {
    const file = join(unit, 'docs/wiki', rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return run(unit);
}

async function run(unit) {
  const result = await promisify(execFile)('npm', ['--prefix', 'site', 'run', 'build'], { cwd: unit, encoding: 'utf-8' })
    .then((r) => ({ code: 0, out: r.stdout + r.stderr }), (e) => ({ code: e.code, out: e.stdout + e.stderr }));
  return { ...result, unit, dist: join(unit, 'site/dist') };
}

/** Every served file as text; the search index is compressed. */
function served(dist) {
  return readdirSync(dist, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => {
    const file = join(e.parentPath, e.name);
    const bytes = readFileSync(file);
    return { file: file.slice(dist.length), text: (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString('utf-8') };
  });
}

const DEFECTS = {
  'a link to a page that does not exist': [fm('title: "A"\npublish: true', '[gone](missing.md)'), /concepts\/a\/index\.html: .*missing/],
  'a flag that is text, not true or false': [fm('title: "A"\npublish: "false"', 'x'), /publish/],
  'frontmatter that only Astro would read': ['+++\ntitle = "A"\npublish = true\n+++\n\nx', /unreadable: concepts\/a/],
};

// All builds side by side.
const [trap, ...defects] = await Promise.all([PAGES, ...Object.values(DEFECTS).map(([text]) => ({ 'concepts/a.md': text }))].map(build));

test('nothing unpublished, unreviewed or private is in any served file', () => {
  assert.equal(trap.code, 0, trap.out.slice(-2000));
  const files = served(trap.dist);
  const leaks = files.flatMap(({ file, text }) => [...new Set(text.match(/LEAK-[\w-]+/g))].map((l) => `${file}: ${l}`));
  assert.deepEqual(leaks, []);
  assert.deepEqual(files.filter((f) => /\/concepts\/(draft|captured)\b/.test(f.file)), []);
});

test('a page that is withdrawn is gone after the next build, links to it included', async () => {
  const page = (publish, body) => fm(`title: "T"\npublish: ${publish}`, body);
  const first = await build({ 'concepts/a.md': page(true, 'PUBLIC-a [the other](b.md)'), 'concepts/b.md': page(true, 'WITHDRAWN') });
  assert.equal(first.code, 0, first.out.slice(-2000));
  writeFileSync(join(first.unit, 'docs/wiki/concepts/b.md'), page(false, 'WITHDRAWN'));
  const second = await run(first.unit);
  assert.equal(second.code, 0, second.out.slice(-2000));
  assert.deepEqual(served(second.dist).filter((f) => /WITHDRAWN|concepts\/b\b/.test(f.text)).map((f) => f.file), []);
});

test('published pages are in the HTML, the feed, the manifest and the search index', () => {
  const files = served(trap.dist);
  const text = (name) => files.find((f) => f.file === name)?.text ?? '';
  assert.match(text('/concepts/home/index.html'), /PUBLIC-home/);
  const picture = text('/concepts/other/index.html').match(/<img alt="A picture"[^>]*src="([^"]+)"/)?.[1];
  assert.match(text(picture), /PUBLIC-image/);
  assert.match(text('/galaxy.svg'), /PUBLIC-summary/);
  assert.match(text('/rss.xml'), /https:\/\/wiki\.example\.org\/concepts\/home\//);
  const manifest = JSON.parse(text('/manifest.json'));
  assert.deepEqual(manifest.pages.map((p) => p.id), ['concepts/home', 'concepts/other', 'concepts/slug', 'concepts/\u00fcbersicht']);
  assert.ok(files.some((f) => f.file.startsWith('/pagefind/fragment/') && f.text.includes('PUBLIC-other') && f.text.includes('PUBLIC-summary')));
});

test('search engines and link previews get one address and a short description per page', () => {
  const files = served(trap.dist);
  const text = (name) => files.find((f) => f.file === name)?.text ?? '';
  const home = text('/concepts/home/index.html');
  assert.match(home, /<link rel="canonical" href="https:\/\/wiki\.example\.org\/concepts\/home\/">/);
  assert.ok(home.match(/<meta name="description" content="([^"]*)"/)[1].length <= 160);
  assert.match(text('/404.html'), /content="noindex"/);
  assert.match(text('/robots.txt'), /Sitemap: https:\/\/wiki\.example\.org\/sitemap\.xml/);
  assert.deepEqual([...text('/sitemap.xml').matchAll(/<loc>[^<]*\/concepts\/([^<]*)\/</g)].map((m) => m[1]).sort(), ['%C3%BCbersicht', 'home', 'other', 'slug']);
});

test('the sidebar has the chapters from the config, then the pages they leave out', () => {
  const page = served(trap.dist).find((f) => f.file === '/concepts/other/index.html')?.text ?? '';
  const side = page.match(/<aside class="side">[\s\S]*?<\/aside>/)?.[0] ?? '';
  const items = [...side.matchAll(/<h2>([^<]*)|<a href="([^"]*)"( aria-current="page")?/g)].map((m) => m[1] ?? m[2] + (m[3] ? ' (here)' : ''));
  assert.deepEqual(items, ['Start', '/concepts/other/ (here)', 'Pages', '/concepts/home/', '/concepts/slug/', '/concepts/%C3%BCbersicht/']);
  assert.match(side, /Read me first/);
});

test('page content cannot run scripts or cover the site', () => {
  const article = served(trap.dist).find((f) => f.file === '/concepts/home/index.html').text.match(/<article[\s\S]*<\/article>/)[0];
  assert.doesNotMatch(article, /<script|<iframe|\son\w+=|javascript:|position:\s*fixed/i);
  assert.match(article, /<b>bold<\/b>/);
});

test('a page can neither take ids nor classes that the site uses itself', () => {
  const page = served(trap.dist).find((f) => f.file.normalize('NFC') === '/concepts/\u00fcbersicht/index.html')?.text ?? '';
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.includes('content'));
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
  assert.match(page, /<span(?: class(?:="")?)?>fake header<\/span>/);
  assert.match(page, /<pre class="astro-code mono"[^>]*>.*<span class="line">/);
  assert.match(page, /<a href="\/concepts\/%C3%BCbersicht\/" aria-current="page">/);
});

Object.entries(DEFECTS).forEach(([name, [, message]], i) => {
  test(`the build fails on ${name}`, () => {
    assert.notEqual(defects[i].code, 0);
    assert.match(defects[i].out, message);
  });
});
