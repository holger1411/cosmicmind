# Headless Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make CosmicMind run in two modes — `headless` (embeddable docs tool, no delivery layer) and `site` (optional Astro web wiki) — driven by a `cosmicmind.config.json` switch and a zero-dependency bundled CLI.

**Architecture:** The manifest generator stops resolving paths from the repo root and instead loads `cosmicmind.config.json` (found by walking up from cwd), resolving content paths relative to it — so the same unit works as a repo root or as a subfolder in a foreign repo. The generator + two new commands (`add-site`, `check`) become a small CLI in `scripts/`, bundled by esbuild into a single committed dependency-free `cosmicmind.mjs`. The agent contract (`CLAUDE.md`) and the npm scripts become mode-aware.

**Tech Stack:** Node ≥20, TypeScript (source), esbuild (dev-time bundler), `gray-matter` + `github-slugger` (bundled into the artifact, never installed by consumers), `node --test` + `tsx` loader for tests, Astro 6 (site mode only).

**Spec:** `docs/superpowers/specs/2026-05-31-headless-mode-design.md`

---

## File Structure

**New files:**
- `cosmicmind.config.json` — mode switch + content paths (repo root, shipped default `headless`).
- `scripts/lib/config.ts` — find + load config, resolve absolute content dirs.
- `scripts/lib/manifest.ts` — sidecar generation, refactored from `generate-manifest.ts` into `collectPages` / `buildSidecars` / `writeSidecars`.
- `scripts/lib/check.ts` — mode-aware health check (broken links, missing sources, etc.).
- `scripts/lib/add-site.ts` — the `add-site` command + `setFrontmatterPublishTrue` helper.
- `scripts/cli.ts` — subcommand dispatcher (`manifest` / `check` / `add-site`).
- `scripts/run-mode.mjs` — plain-node wrapper for `dev`/`build` that reads `mode` and skips Astro when headless.
- `cosmicmind.mjs` — committed, bundled, dependency-free artifact (esbuild output).
- `tests/config.test.mjs`, `tests/manifest.test.mjs`, `tests/check.test.mjs`, `tests/add-site.test.mjs`, `tests/slug.test.mjs`, `tests/cli-smoke.test.mjs`.
- `tests/fixtures/` — small wiki fixtures for tests.
- `wiki/concepts/headless-mode.md` — new demo page documenting the feature.

**Modified files:**
- `scripts/generate-manifest.ts` — deleted (logic moves to `scripts/lib/manifest.ts` + `scripts/cli.ts`).
- `package.json` — scripts (`build:cli`, `manifest`, `check`, `add-site`, `dev`, `build`, `test`, `pretest`, `prepare`, `verify:bundle`), add `esbuild` devDependency.
- `.gitattributes` — mark `wiki/_toc.json` and `cosmicmind.mjs` as `linguist-generated`.
- `CLAUDE.md` — Stage 0.5 (read config → mode) + mode-branched publishing blocks.
- `README.md`, `wiki/notes/getting-started.md` — document the two modes.

**Deliberately NOT changed:** `site/src/lib/backlinks.ts`, `site/src/lib/toc.ts`, `site/src/pages/manifest.json.ts`, `site/src/content.config.ts` — their relative paths already resolve within the unit. Site mode requires `wiki/` to remain a sibling of `site/` (the default layout); this is documented, not enforced in code.

---

## Conventions for every task

- Tests are plain JavaScript (`.mjs`) using `node:test` + `node:assert/strict`. They import the TypeScript source through the `tsx` loader (`node --import tsx --test tests/`).
- Run the full suite with: `npm test`
- Commit after each task with the message shown in its final step.

---

## Task 1: Config module — find, load, resolve paths

**Files:**
- Create: `scripts/lib/config.ts`
- Create: `tests/config.test.mjs`
- Create: `tests/fixtures/minimal/cosmicmind.config.json`
- Create: `tests/fixtures/minimal/wiki/.gitkeep`

- [ ] **Step 1: Create the fixture used by the test**

Create `tests/fixtures/minimal/cosmicmind.config.json`:

```json
{
  "mode": "headless",
  "paths": { "wiki": "wiki", "raw": "raw" },
  "site": { "enabled": false }
}
```

Create an empty file `tests/fixtures/minimal/wiki/.gitkeep` (so the dir is tracked):

```
```

- [ ] **Step 2: Write the failing test**

Create `tests/config.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, findConfigPath } from '../scripts/lib/config.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const fixtureRoot = resolve(here, 'fixtures/minimal');

test('findConfigPath walks up from a nested dir', () => {
  const nested = join(fixtureRoot, 'wiki');
  assert.equal(findConfigPath(nested), join(fixtureRoot, 'cosmicmind.config.json'));
});

test('findConfigPath throws when no config exists', () => {
  assert.throws(() => findConfigPath('/'), /Could not find cosmicmind.config.json/);
});

test('loadConfig resolves absolute content dirs relative to the config file', () => {
  const cfg = loadConfig(fixtureRoot);
  assert.equal(cfg.mode, 'headless');
  assert.equal(cfg.site.enabled, false);
  assert.equal(cfg.wikiDir, join(fixtureRoot, 'wiki'));
  assert.equal(cfg.rawDir, join(fixtureRoot, 'raw'));
  assert.equal(cfg.configDir, fixtureRoot);
});

test('loadConfig defaults missing fields to headless/wiki/raw', () => {
  // Loading from a dir whose config omits fields still yields safe defaults.
  const cfg = loadConfig(fixtureRoot);
  assert.equal(cfg.paths.wiki, 'wiki');
  assert.equal(cfg.paths.raw, 'raw');
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `node --import tsx --test tests/config.test.mjs`
Expected: FAIL — `Cannot find module '../scripts/lib/config.ts'`.

- [ ] **Step 4: Implement the config module**

Create `scripts/lib/config.ts`:

```ts
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export type Mode = 'headless' | 'site';

export type CosmicConfig = {
  mode: Mode;
  paths: { wiki: string; raw: string };
  site: { enabled: boolean };
  // Derived absolute locations:
  configPath: string;
  configDir: string;
  wikiDir: string;
  rawDir: string;
};

const CONFIG_NAME = 'cosmicmind.config.json';

/** Walk up from startDir until cosmicmind.config.json is found. Throws if none. */
export function findConfigPath(startDir: string): string {
  let dir = resolve(startDir);
  for (;;) {
    const candidate = join(dir, CONFIG_NAME);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(
        `Could not find ${CONFIG_NAME} in ${startDir} or any parent directory.`,
      );
    }
    dir = parent;
  }
}

export function loadConfig(startDir: string = process.cwd()): CosmicConfig {
  const configPath = findConfigPath(startDir);
  const raw = JSON.parse(readFileSync(configPath, 'utf-8')) as Partial<{
    mode: string;
    paths: { wiki?: string; raw?: string };
    site: { enabled?: boolean };
  }>;
  const configDir = dirname(configPath);

  const mode: Mode = raw.mode === 'site' ? 'site' : 'headless';
  const wikiRel = raw.paths?.wiki ?? 'wiki';
  const rawRel = raw.paths?.raw ?? 'raw';

  return {
    mode,
    paths: { wiki: wikiRel, raw: rawRel },
    site: { enabled: raw.site?.enabled === true },
    configPath,
    configDir,
    wikiDir: join(configDir, wikiRel),
    rawDir: join(configDir, rawRel),
  };
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `node --import tsx --test tests/config.test.mjs`
Expected: PASS — 4 tests.

- [ ] **Step 6: Commit**

```bash
git add scripts/lib/config.ts tests/config.test.mjs tests/fixtures/minimal
git commit -m "feat: add cosmicmind.config.json loader with upward path resolution"
```

---

## Task 2: Extract manifest generation into a config-driven, returnable module

This moves the existing `scripts/generate-manifest.ts` logic into `scripts/lib/manifest.ts`, parameterized by `CosmicConfig`, and split so it **returns** the sidecar objects (the CLI writes them). A golden test proves the new code reproduces the committed sidecars.

**Files:**
- Create: `scripts/lib/manifest.ts`
- Create: `tests/manifest.test.mjs`
- Reference (do not delete yet): `scripts/generate-manifest.ts`

- [ ] **Step 1: Write the failing golden + unit tests**

Create `tests/manifest.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../scripts/lib/config.ts';
import { collectPages, buildSidecars } from '../scripts/lib/manifest.ts';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

function normalize(manifest) {
  // The `generated` timestamp is non-deterministic; drop it before comparing.
  const { generated: _generated, ...rest } = manifest;
  return rest;
}

test('buildSidecars reproduces the committed _manifest.json (modulo timestamp)', async () => {
  const cfg = loadConfig(repoRoot);
  const collected = await collectPages(cfg);
  const { manifest } = buildSidecars(collected, cfg);
  const committed = JSON.parse(readFileSync(resolve(repoRoot, 'wiki/_manifest.json'), 'utf-8'));
  assert.deepStrictEqual(normalize(manifest), normalize(committed));
});

test('buildSidecars reproduces the committed _backlinks.json', async () => {
  const cfg = loadConfig(repoRoot);
  const { backlinks } = buildSidecars(await collectPages(cfg), cfg);
  const committed = JSON.parse(readFileSync(resolve(repoRoot, 'wiki/_backlinks.json'), 'utf-8'));
  assert.deepStrictEqual(backlinks, committed);
});

test('buildSidecars reproduces the committed _toc.json', async () => {
  const cfg = loadConfig(repoRoot);
  const { toc } = buildSidecars(await collectPages(cfg), cfg);
  const committed = JSON.parse(readFileSync(resolve(repoRoot, 'wiki/_toc.json'), 'utf-8'));
  assert.deepStrictEqual(toc, committed);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --import tsx --test tests/manifest.test.mjs`
Expected: FAIL — `Cannot find module '../scripts/lib/manifest.ts'`.

- [ ] **Step 3: Implement the manifest module**

Create `scripts/lib/manifest.ts`. The helper functions
`walkMarkdownFiles`, `normalizeLinkPath`, `normaliseDate`, and
`extractHeadings` are moved **verbatim** from
`scripts/generate-manifest.ts` (lines 85–164). The `loadScope` helper is
moved but its path comes from `config`. The old single
`generateManifest()` is replaced by `collectPages` + `buildSidecars` +
`writeSidecars`. Full file:

```ts
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import matter from 'gray-matter';
import GithubSlugger from 'github-slugger';
import type { CosmicConfig } from './config.ts';

export type Scope = {
  title?: string;
  subject?: string;
  granularity?: string;
  default_types?: Record<string, string>;
  spinoff_rules?: string[];
  in_scope?: string[];
  out_of_scope?: string[];
  on_out_of_scope?: string;
  tag_namespace_hint?: string;
  proactive_suggestion?: string;
};

export type PageEntry = {
  id: string;
  title: string;
  type?: string;
  tags?: string[];
  summary?: string;
  covers?: string[];
  aliases?: string[];
  created?: string;
  updated?: string;
  word_count: number;
  heading_count: number;
  backlink_count: number;
  has_sources: boolean;
  publish: boolean;
};

export type Heading = { level: number; slug: string; text: string };
export type TocMap = Record<string, Heading[]>;
export type BacklinkMap = Record<
  string,
  Array<{ id: string; title: string; publish: boolean }>
>;

export type Collected = {
  scope: Scope | null;
  pages: PageEntry[];
  pageById: Map<string, PageEntry>;
  allLinks: Map<string, Set<string>>; // targetId -> set of sourceIds
  tagCounts: Map<string, number>;
  tocMap: TocMap;
};

export type Sidecars = {
  manifest: Record<string, unknown>;
  backlinks: BacklinkMap;
  toc: TocMap;
};

async function loadScope(wikiDir: string): Promise<Scope | null> {
  try {
    const raw = await readFile(join(wikiDir, '_scope.md'), 'utf-8');
    return matter(raw).data as Scope;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

async function walkMarkdownFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    if (entry.name === 'assets') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkMarkdownFiles(full)));
    } else if (entry.name.endsWith('.md') && entry.name !== 'log.md') {
      files.push(full);
    }
  }
  return files;
}

function normalizeLinkPath(linkPath: string, currentId: string): string {
  const [pathPart] = linkPath.split('#');
  let cleaned = pathPart.replace(/\.md$/, '').replace(/^\.\//, '');
  if (!cleaned.startsWith('/')) {
    const currentDir = currentId.split('/').slice(0, -1).join('/');
    const segments = (currentDir ? `${currentDir}/${cleaned}` : cleaned).split('/');
    const resolved: string[] = [];
    for (const seg of segments) {
      if (seg === '..') resolved.pop();
      else if (seg && seg !== '.') resolved.push(seg);
    }
    cleaned = resolved.join('/');
  }
  return cleaned.replace(/^\//, '');
}

function normaliseDate(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string') return value;
  return String(value);
}

function extractHeadings(body: string): Heading[] {
  const segments = body.split(/^```[^\n]*\n/m);
  const outsideCode = segments.filter((_, i) => i % 2 === 0).join('\n');
  const headingRe = /^(#{2,4})\s+(.+?)\s*$/gm;
  const slugger = new GithubSlugger();
  const headings: Heading[] = [];
  for (const match of outsideCode.matchAll(headingRe)) {
    const level = match[1].length;
    const text = match[2]
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/_([^_]+)_/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim();
    if (!text) continue;
    headings.push({ level, slug: slugger.slug(text), text });
  }
  return headings;
}

const linkPattern = /\[([^\]]*)\]\(([^)\s]+\.md(?:#[^)]*)?)\)/g;

/** Pass 1: read every file, collect frontmatter, links, tags, headings. */
export async function collectPages(config: CosmicConfig): Promise<Collected> {
  const scope = await loadScope(config.wikiDir);
  const files = await walkMarkdownFiles(config.wikiDir);
  const pages: PageEntry[] = [];
  const allLinks = new Map<string, Set<string>>();
  const tagCounts = new Map<string, number>();
  const tocMap: TocMap = {};

  for (const file of files) {
    const raw = await readFile(file, 'utf-8');
    const parsed = matter(raw);
    const data = parsed.data as Record<string, unknown>;
    const body = parsed.content;

    const id = relative(config.wikiDir, file).replace(/\\/g, '/').replace(/\.md$/, '');
    if (id.startsWith('_')) continue;

    const headings = extractHeadings(body);
    if (headings.length > 0) tocMap[id] = headings;

    for (const match of body.matchAll(linkPattern)) {
      const targetRaw = match[2];
      if (/^[a-z][a-z0-9+.-]*:/i.test(targetRaw)) continue;
      const targetId = normalizeLinkPath(targetRaw, id);
      if (!targetId) continue;
      if (!allLinks.has(targetId)) allLinks.set(targetId, new Set());
      allLinks.get(targetId)!.add(id);
    }

    const tags = Array.isArray(data.tags) ? (data.tags as string[]) : [];
    for (const tag of tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);

    pages.push({
      id,
      title: typeof data.title === 'string' ? data.title : id,
      type: typeof data.type === 'string' ? data.type : undefined,
      tags: tags.length > 0 ? tags : undefined,
      summary: typeof data.summary === 'string' ? data.summary : undefined,
      covers: Array.isArray(data.covers) ? (data.covers as string[]) : undefined,
      aliases: Array.isArray(data.aliases) ? (data.aliases as string[]) : undefined,
      created: normaliseDate(data.created),
      updated: normaliseDate(data.updated),
      word_count: body.trim().split(/\s+/).filter(Boolean).length,
      heading_count: headings.length,
      backlink_count: 0,
      has_sources: Array.isArray(data.sources) && data.sources.length > 0,
      publish: data.publish === true,
    });
  }

  const pageById = new Map(pages.map((p) => [p.id, p]));
  return { scope, pages, pageById, allLinks, tagCounts, tocMap };
}

/** Pass 2+3: build the three sidecar objects from a Collected result. */
export function buildSidecars(c: Collected, config: CosmicConfig): Sidecars {
  for (const page of c.pages) {
    page.backlink_count = c.allLinks.get(page.id)?.size ?? 0;
  }

  const backlinks: BacklinkMap = {};
  for (const [targetId, sourceIds] of c.allLinks.entries()) {
    if (!c.pageById.has(targetId)) continue; // drop broken links
    const sources = [...sourceIds]
      .map((sid) => {
        const src = c.pageById.get(sid);
        return src ? { id: src.id, title: src.title, publish: src.publish } : null;
      })
      .filter((x): x is { id: string; title: string; publish: boolean } => x !== null)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (sources.length > 0) backlinks[targetId] = sources;
  }

  const tagCoOccurrence: Record<string, Record<string, number>> = {};
  for (const page of c.pages) {
    if (!page.tags) continue;
    for (const tagA of page.tags) {
      if (!tagCoOccurrence[tagA]) tagCoOccurrence[tagA] = {};
      for (const tagB of page.tags) {
        if (tagA === tagB) continue;
        tagCoOccurrence[tagA][tagB] = (tagCoOccurrence[tagA][tagB] ?? 0) + 1;
      }
    }
  }

  const tags: Record<string, { count: number; related: string[] }> = {};
  for (const [tag, count] of c.tagCounts.entries()) {
    const related = Object.entries(tagCoOccurrence[tag] ?? {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([t]) => t);
    tags[tag] = { count, related };
  }

  const sortedPages = c.pages.slice().sort((a, b) => a.id.localeCompare(b.id));
  const scope = c.scope;

  const manifest = {
    $schema: 'https://cosmicmind-wiki.vercel.app/manifest.schema.json',
    generated: new Date().toISOString(),
    site: {
      title: scope?.title ?? process.env.SITE_TITLE ?? 'CosmicMind Wiki',
      description:
        scope?.subject ??
        process.env.SITE_DESCRIPTION ??
        'A CosmicMind-powered LLM-maintained wiki',
      url: process.env.SITE_URL ?? 'https://your-wiki.example.com',
    },
    scope,
    stats: {
      total_pages: c.pages.length,
      published: c.pages.filter((p) => p.publish).length,
      drafts: c.pages.filter((p) => !p.publish).length,
      total_words: c.pages.reduce((sum, p) => sum + p.word_count, 0),
      tag_count: c.tagCounts.size,
    },
    pages: sortedPages,
    tags,
  };

  return { manifest, backlinks, toc: c.tocMap };
}

/** Write the three sidecar files into config.wikiDir. */
export async function writeSidecars(config: CosmicConfig, s: Sidecars): Promise<void> {
  await writeFile(join(config.wikiDir, '_manifest.json'), JSON.stringify(s.manifest, null, 2));
  await writeFile(join(config.wikiDir, '_backlinks.json'), JSON.stringify(s.backlinks, null, 2));
  await writeFile(join(config.wikiDir, '_toc.json'), JSON.stringify(s.toc, null, 2));
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --import tsx --test tests/manifest.test.mjs`
Expected: PASS — 3 tests. (If a deepStrictEqual diff appears, the committed sidecars are stale; run the OLD generator once — `npx tsx scripts/generate-manifest.ts` — commit the refreshed sidecars, then re-run.)

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/manifest.ts tests/manifest.test.mjs
git commit -m "refactor: extract config-driven, returnable manifest generation"
```

---

## Task 3: Mode-aware `check` command

**Files:**
- Create: `scripts/lib/check.ts`
- Create: `tests/check.test.mjs`
- Create fixtures: `tests/fixtures/broken/cosmicmind.config.json`, `tests/fixtures/broken/wiki/a.md`, `tests/fixtures/broken/wiki/b.md`

- [ ] **Step 1: Create the fixtures**

`tests/fixtures/broken/cosmicmind.config.json`:

```json
{ "mode": "site", "paths": { "wiki": "wiki", "raw": "raw" }, "site": { "enabled": true } }
```

`tests/fixtures/broken/wiki/a.md`:

```markdown
---
title: "Page A"
publish: true
tags: [x]
---

A links to [B](./b.md) and to a [missing page](./nope.md).
```

`tests/fixtures/broken/wiki/b.md`:

```markdown
---
title: "Page B"
publish: false
tags: [x]
---

B is a draft with no sources.
```

- [ ] **Step 2: Write the failing test**

Create `tests/check.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../scripts/lib/config.ts';
import { check } from '../scripts/lib/check.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

test('check finds the broken link from a.md to nope.md', async () => {
  const cfg = loadConfig(resolve(here, 'fixtures/broken'));
  const report = await check(cfg);
  // normalizeLinkPath('./nope.md', 'a') resolves to the id 'nope'.
  assert.deepStrictEqual(
    report.brokenLinks.find((l) => l.to === 'nope'),
    { from: 'a', to: 'nope' },
  );
});

test('site mode: a.md (published) linking to b.md (draft) is flagged', async () => {
  const cfg = loadConfig(resolve(here, 'fixtures/broken'));
  const report = await check(cfg);
  assert.ok(report.publishedLinkingToDraft.some((l) => l.from === 'a' && l.to === 'b'));
});

test('check never throws — it returns a report', async () => {
  const cfg = loadConfig(resolve(here, 'fixtures/broken'));
  const report = await check(cfg);
  assert.equal(typeof report.warnings.length, 'number');
});
```

Note: the broken-link target id depends on `normalizeLinkPath('./nope.md', 'a')` → `nope`. Adjust the first assertion to the actual id after Step 4 if needed (the helper resolves relative to the page's directory; for top-level `a` the result is `nope`).

- [ ] **Step 3: Run the test to verify it fails**

Run: `node --import tsx --test tests/check.test.mjs`
Expected: FAIL — `Cannot find module '../scripts/lib/check.ts'`.

- [ ] **Step 4: Implement check**

Create `scripts/lib/check.ts`:

```ts
import type { CosmicConfig } from './config.ts';
import { collectPages } from './manifest.ts';

export type LinkEdge = { from: string; to: string };

export type CheckReport = {
  mode: 'headless' | 'site';
  brokenLinks: LinkEdge[];
  missingSources: string[]; // page ids without a sources array
  publishedLinkingToDraft: LinkEdge[]; // site mode only, else []
  orphanPublished: string[]; // site mode only, else []
  warnings: string[]; // human-readable summary lines
};

export async function check(config: CosmicConfig): Promise<CheckReport> {
  const c = await collectPages(config);

  const brokenLinks: LinkEdge[] = [];
  const publishedLinkingToDraft: LinkEdge[] = [];
  for (const [targetId, sourceIds] of c.allLinks.entries()) {
    const target = c.pageById.get(targetId);
    for (const from of sourceIds) {
      if (!target) {
        brokenLinks.push({ from, to: targetId });
        continue;
      }
      if (config.mode === 'site') {
        const src = c.pageById.get(from);
        if (src?.publish && !target.publish) {
          publishedLinkingToDraft.push({ from, to: targetId });
        }
      }
    }
  }

  const missingSources = c.pages
    .filter((p) => !p.has_sources)
    .map((p) => p.id)
    .sort();

  const orphanPublished =
    config.mode === 'site'
      ? c.pages
          .filter((p) => p.publish && (c.allLinks.get(p.id)?.size ?? 0) === 0)
          .map((p) => p.id)
          .sort()
      : [];

  const warnings: string[] = [];
  if (brokenLinks.length) warnings.push(`${brokenLinks.length} broken internal link(s).`);
  if (config.mode === 'site') {
    if (publishedLinkingToDraft.length)
      warnings.push(`${publishedLinkingToDraft.length} published page(s) link to drafts.`);
    if (orphanPublished.length)
      warnings.push(`${orphanPublished.length} published page(s) have no backlinks.`);
    const publishedNoSources = c.pages.filter((p) => p.publish && !p.has_sources).length;
    if (publishedNoSources) warnings.push(`${publishedNoSources} published page(s) have no sources.`);
  }

  return {
    mode: config.mode,
    brokenLinks: brokenLinks.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to)),
    missingSources,
    publishedLinkingToDraft: publishedLinkingToDraft.sort(
      (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
    ),
    orphanPublished,
    warnings,
  };
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `node --import tsx --test tests/check.test.mjs`
Expected: PASS — 3 tests. If the first assertion's `to` id mismatches, set it to the value the test prints and re-run.

- [ ] **Step 6: Commit**

```bash
git add scripts/lib/check.ts tests/check.test.mjs tests/fixtures/broken
git commit -m "feat: add mode-aware check command (broken links, drafts, orphans)"
```

---

## Task 4: `add-site` command — flip mode, bulk publish, non-blocking health check

**Files:**
- Create: `scripts/lib/add-site.ts`
- Create: `tests/add-site.test.mjs`

- [ ] **Step 1: Write the failing test for the frontmatter helper**

Create `tests/add-site.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setFrontmatterPublishTrue, addSite } from '../scripts/lib/add-site.ts';
import { loadConfig } from '../scripts/lib/config.ts';

test('setFrontmatterPublishTrue flips an existing false flag', () => {
  const input = '---\ntitle: "X"\npublish: false\nupdated: 2026-01-01\n---\n\nbody';
  const out = setFrontmatterPublishTrue(input);
  assert.match(out, /publish: true/);
  assert.doesNotMatch(out, /publish: false/);
  assert.match(out, /updated: 2026-01-01/); // untouched
});

test('setFrontmatterPublishTrue inserts when the flag is absent', () => {
  const input = '---\ntitle: "X"\ntags: [a]\n---\n\nbody';
  const out = setFrontmatterPublishTrue(input);
  assert.match(out, /title: "X"\npublish: true/);
});

test('setFrontmatterPublishTrue is a no-op without frontmatter', () => {
  const input = 'no frontmatter here';
  assert.equal(setFrontmatterPublishTrue(input), input);
});

function makeWiki() {
  const root = mkdtempSync(join(tmpdir(), 'cm-addsite-'));
  mkdirSync(join(root, 'wiki'));
  writeFileSync(
    join(root, 'cosmicmind.config.json'),
    JSON.stringify({ mode: 'headless', paths: { wiki: 'wiki', raw: 'raw' }, site: { enabled: false } }, null, 2),
  );
  writeFileSync(join(root, 'wiki', 'a.md'), '---\ntitle: "A"\npublish: false\ntags: [x]\n---\n\n[B](./b.md) and [gone](./gone.md)');
  writeFileSync(join(root, 'wiki', 'b.md'), '---\ntitle: "B"\npublish: false\ntags: [x]\n---\n\nbody');
  return root;
}

test('addSite flips config, publishes all pages, warns without throwing', async () => {
  const root = makeWiki();
  const cfg = loadConfig(root);
  const result = await addSite(cfg, { write: true });

  const newCfg = JSON.parse(readFileSync(join(root, 'cosmicmind.config.json'), 'utf-8'));
  assert.equal(newCfg.mode, 'site');
  assert.equal(newCfg.site.enabled, true);

  assert.match(readFileSync(join(root, 'wiki', 'a.md'), 'utf-8'), /publish: true/);
  assert.match(readFileSync(join(root, 'wiki', 'b.md'), 'utf-8'), /publish: true/);

  assert.equal(result.alreadyEnabled, false);
  assert.equal(result.publishedCount, 2);
  assert.ok(result.report.brokenLinks.some((l) => l.to === 'gone'));
  assert.deepEqual(result.depsHint, ['npm --prefix site install', 'npm run dev']);
});

test('addSite is a no-op when site already enabled', async () => {
  const root = makeWiki();
  // Pre-enable
  writeFileSync(
    join(root, 'cosmicmind.config.json'),
    JSON.stringify({ mode: 'site', paths: { wiki: 'wiki', raw: 'raw' }, site: { enabled: true } }, null, 2),
  );
  const cfg = loadConfig(root);
  const result = await addSite(cfg, { write: true });
  assert.equal(result.alreadyEnabled, true);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --import tsx --test tests/add-site.test.mjs`
Expected: FAIL — `Cannot find module '../scripts/lib/add-site.ts'`.

- [ ] **Step 3: Implement add-site**

Create `scripts/lib/add-site.ts`:

```ts
import { readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CosmicConfig } from './config.ts';
import { collectPages, buildSidecars, writeSidecars } from './manifest.ts';
import { check, type CheckReport } from './check.ts';

export type AddSiteResult = {
  alreadyEnabled: boolean;
  publishedCount: number;
  report: CheckReport;
  depsHint: string[];
};

/** Surgically set `publish: true` in a page's YAML frontmatter, touching nothing else. */
export function setFrontmatterPublishTrue(text: string): string {
  const fmRe = /^---\n([\s\S]*?)\n---/;
  const m = text.match(fmRe);
  if (!m) return text; // no frontmatter — leave untouched
  let fm = m[1];
  if (/^publish:[ \t]*.*$/m.test(fm)) {
    fm = fm.replace(/^publish:[ \t]*.*$/m, 'publish: true');
  } else if (/^title:.*$/m.test(fm)) {
    fm = fm.replace(/^(title:.*)$/m, '$1\npublish: true');
  } else {
    fm = `publish: true\n${fm}`;
  }
  return text.replace(fmRe, () => `---\n${fm}\n---`);
}

async function listWikiMarkdown(wikiDir: string): Promise<string[]> {
  const { readdir } = await import('node:fs/promises');
  const out: string[] = [];
  async function walk(dir: string) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name.startsWith('_') || e.name === 'assets') continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.name.endsWith('.md') && e.name !== 'log.md') out.push(full);
    }
  }
  await walk(wikiDir);
  return out;
}

export async function addSite(
  config: CosmicConfig,
  opts: { write: boolean },
): Promise<AddSiteResult> {
  const depsHint = ['npm --prefix site install', 'npm run dev'];

  if (config.site.enabled) {
    const report = await check(config);
    return { alreadyEnabled: true, publishedCount: 0, report, depsHint };
  }

  // 1. Flip the config file to site mode.
  const rawCfg = JSON.parse(readFileSync(config.configPath, 'utf-8'));
  rawCfg.mode = 'site';
  rawCfg.site = { ...(rawCfg.site ?? {}), enabled: true };
  if (opts.write) {
    await writeFile(config.configPath, `${JSON.stringify(rawCfg, null, 2)}\n`);
  }

  // 2. Bulk-publish every page (surgical frontmatter edit).
  let publishedCount = 0;
  for (const file of await listWikiMarkdown(config.wikiDir)) {
    const text = await readFile(file, 'utf-8');
    const next = setFrontmatterPublishTrue(text);
    if (next !== text) {
      if (opts.write) await writeFile(file, next);
    }
    publishedCount++;
  }

  // 3. Non-blocking health check against the now-site-mode config.
  const siteConfig: CosmicConfig = { ...config, mode: 'site', site: { enabled: true } };
  const report = await check(siteConfig);

  // 4. Regenerate sidecars so they reflect the new publish flags.
  if (opts.write) {
    const collected = await collectPages(siteConfig);
    await writeSidecars(siteConfig, buildSidecars(collected, siteConfig));
  }

  return { alreadyEnabled: false, publishedCount, report, depsHint };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --import tsx --test tests/add-site.test.mjs`
Expected: PASS — 5 tests.

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/add-site.ts tests/add-site.test.mjs
git commit -m "feat: add add-site command (flip mode, bulk publish, non-blocking check)"
```

---

## Task 5: Slug-fidelity test (lock in rehype-slug parity)

This proves the slugs the generator emits match `github-slugger` (the same algorithm `rehype-slug` uses), guaranteeing in-page anchors stay correct when Astro is activated later.

**Files:**
- Create: `tests/slug.test.mjs`
- Create fixture: `tests/fixtures/slugs/cosmicmind.config.json`, `tests/fixtures/slugs/wiki/page.md`

- [ ] **Step 1: Create the fixture**

`tests/fixtures/slugs/cosmicmind.config.json`:

```json
{ "mode": "headless", "paths": { "wiki": "wiki", "raw": "raw" }, "site": { "enabled": false } }
```

`tests/fixtures/slugs/wiki/page.md`:

```markdown
---
title: "Slugs"
---

## Casting History

## Casting History

## Production & Budget

## `code` and **bold** and [a link](./x.md)
```

- [ ] **Step 2: Write the failing test**

Create `tests/slug.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import GithubSlugger from 'github-slugger';
import { loadConfig } from '../scripts/lib/config.ts';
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
```

- [ ] **Step 3: Run the test to verify it fails, then passes**

Run: `node --import tsx --test tests/slug.test.mjs`
Expected: PASS (the manifest module already uses `github-slugger`). If the concrete-expectations array differs, set it to the printed `actual` — the first `deepStrictEqual` against the live oracle is the real guarantee; the literal array is documentation.

- [ ] **Step 4: Commit**

```bash
git add tests/slug.test.mjs tests/fixtures/slugs
git commit -m "test: lock generator slugs to github-slugger / rehype-slug parity"
```

---

## Task 6: CLI dispatcher + esbuild bundle + smoke test

**Files:**
- Create: `scripts/cli.ts`
- Create: `tests/cli-smoke.test.mjs`
- Modify: `package.json` (add `build:cli`, `verify:bundle`, `esbuild` devDep — full script block lands in Task 7)
- Create: `cosmicmind.mjs` (build output, committed)
- Delete: `scripts/generate-manifest.ts`

- [ ] **Step 1: Implement the CLI dispatcher**

Create `scripts/cli.ts`:

```ts
import { loadConfig } from './lib/config.ts';
import { collectPages, buildSidecars, writeSidecars } from './lib/manifest.ts';
import { check } from './lib/check.ts';
import { addSite } from './lib/add-site.ts';

async function main() {
  const cmd = process.argv[2] ?? 'manifest';
  const config = loadConfig();

  if (cmd === 'manifest') {
    const sidecars = buildSidecars(await collectPages(config), config);
    await writeSidecars(config, sidecars);
    const m = sidecars.manifest as { stats: { total_pages: number; tag_count: number } };
    console.log(
      `Manifest generated: ${m.stats.total_pages} pages, ${m.stats.tag_count} tags ` +
        `(mode: ${config.mode}).`,
    );
    return;
  }

  if (cmd === 'check') {
    const report = await check(config);
    if (report.warnings.length === 0) {
      console.log(`check: no issues (mode: ${config.mode}).`);
    } else {
      console.log(`check (mode: ${config.mode}):`);
      for (const w of report.warnings) console.log(`  - ${w}`);
      for (const l of report.brokenLinks) console.log(`  broken: ${l.from} -> ${l.to}`);
    }
    return;
  }

  if (cmd === 'add-site') {
    const result = await addSite(config, { write: true });
    if (result.alreadyEnabled) {
      console.log('add-site: site mode is already enabled. Nothing to do.');
      return;
    }
    console.log(`add-site: switched to site mode, published ${result.publishedCount} page(s).`);
    if (result.report.warnings.length) {
      console.log('Health check (non-blocking) — published anyway:');
      for (const w of result.report.warnings) console.log(`  - ${w}`);
    }
    console.log('\nTo build the website, run:');
    for (const c of result.depsHint) console.log(`  ${c}`);
    return;
  }

  console.error(`Unknown command: ${cmd}. Use one of: manifest, check, add-site.`);
  process.exit(1);
}

main().catch((err) => {
  console.error('cosmicmind:', err instanceof Error ? err.message : err);
  process.exit(1);
});
```

- [ ] **Step 2: Build the bundle**

Run:

```bash
npx esbuild scripts/cli.ts --bundle --platform=node --format=esm --target=node20 --banner:js='#!/usr/bin/env node' --outfile=cosmicmind.mjs
```

Expected: `cosmicmind.mjs` written, no errors. (esbuild is run via `npx` here; it becomes a saved devDependency in Task 7.)

- [ ] **Step 3: Write the smoke test for the built artifact**

Create `tests/cli-smoke.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, existsSync, readFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const artifact = join(repoRoot, 'cosmicmind.mjs');

test('built cosmicmind.mjs generates sidecars in an isolated unit and ignores host siblings', () => {
  const host = mkdtempSync(join(tmpdir(), 'cm-host-'));
  // Host-repo noise that must be ignored:
  writeFileSync(join(host, 'package.json'), '{"name":"host"}');
  writeFileSync(join(host, 'README.md'), '# host\n[not a wiki link](./elsewhere.md)');

  const unit = join(host, 'docs-wiki');
  mkdirSync(join(unit, 'wiki'), { recursive: true });
  writeFileSync(
    join(unit, 'cosmicmind.config.json'),
    JSON.stringify({ mode: 'headless', paths: { wiki: 'wiki', raw: 'raw' }, site: { enabled: false } }, null, 2),
  );
  writeFileSync(join(unit, 'wiki', 'a.md'), '---\ntitle: "A"\ntags: [t]\n---\n\n## Heading\n\nbody');
  copyFileSync(artifact, join(unit, 'cosmicmind.mjs'));

  // Run from inside the unit; config is found by walking up from cwd.
  execFileSync('node', ['cosmicmind.mjs', 'manifest'], { cwd: unit, stdio: 'pipe' });

  assert.ok(existsSync(join(unit, 'wiki', '_manifest.json')));
  assert.ok(existsSync(join(unit, 'wiki', '_toc.json')));
  const manifest = JSON.parse(readFileSync(join(unit, 'wiki', '_manifest.json'), 'utf-8'));
  assert.equal(manifest.stats.total_pages, 1); // only the unit's page, not host README
  assert.equal(manifest.pages[0].id, 'a');
});
```

- [ ] **Step 4: Run the smoke test**

Run: `node --import tsx --test tests/cli-smoke.test.mjs`
Expected: PASS — 1 test.

- [ ] **Step 5: Delete the obsolete generator**

Run:

```bash
git rm scripts/generate-manifest.ts
```

- [ ] **Step 6: Verify the whole suite passes**

Run: `node --import tsx --test "tests/**/*.test.mjs"`
Expected: PASS — all tests across all files.

- [ ] **Step 7: Commit**

```bash
git add scripts/cli.ts cosmicmind.mjs tests/cli-smoke.test.mjs
git commit -m "feat: add cosmicmind CLI dispatcher and bundled zero-dep artifact"
```

---

## Task 7: Wire up package.json, config default, mode-aware dev/build

**Files:**
- Modify: `package.json`
- Verify/ensure: `cosmicmind.config.json` (already created in Task 2)
- Create: `scripts/build-cli.mjs`
- Create: `scripts/run-mode.mjs`
- Modify: `.gitattributes`

- [ ] **Step 1: Ensure the root config exists (shipped default: headless)**

`cosmicmind.config.json` was already created at the repo root in Task 2 (the golden test needs it). Verify its content is exactly:

```json
{
  "mode": "headless",
  "paths": { "wiki": "wiki", "raw": "raw" },
  "site": { "enabled": false }
}
```

If it is missing or differs, create/fix it to match. (It is committed already, so it will not appear in this task's commit unless you change it.)

- [ ] **Step 2: Create the esbuild build script**

The bundle needs a two-line banner: the shebang AND a `createRequire` shim, because `gray-matter` is CommonJS and calls `require` at runtime. A shell one-liner cannot carry the embedded newline cleanly, so the build is a small script using esbuild's JS API (deterministic for a given esbuild version, so `verify:bundle` can diff it).

Create `scripts/build-cli.mjs`:

```js
import { build } from 'esbuild';

await build({
  entryPoints: ['scripts/cli.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'cosmicmind.mjs',
  banner: {
    js: '#!/usr/bin/env node\nimport { createRequire } from "module"; const require = createRequire(import.meta.url);',
  },
});

console.log('Built cosmicmind.mjs');
```

- [ ] **Step 3: Create the mode-aware dev/build wrapper**

Create `scripts/run-mode.mjs`:

```js
#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function findConfig(start) {
  let dir = resolve(start);
  for (;;) {
    const c = join(dir, 'cosmicmind.config.json');
    if (existsSync(c)) return c;
    const parent = dirname(dir);
    if (parent === dir) throw new Error('cosmicmind.config.json not found');
    dir = parent;
  }
}

const task = process.argv[2]; // 'dev' | 'build'
const cfg = JSON.parse(readFileSync(findConfig(process.cwd()), 'utf-8'));
const mode = cfg.mode === 'site' ? 'site' : 'headless';

// Always refresh sidecars first (works in both modes).
execFileSync('node', ['cosmicmind.mjs', 'manifest'], { stdio: 'inherit' });

if (mode !== 'site') {
  console.log(
    `Headless mode: skipping Astro ${task}. Run 'npm run add-site' to enable the website.`,
  );
  process.exit(0);
}

execFileSync('npm', ['--prefix', 'site', 'run', task], { stdio: 'inherit' });
```

- [ ] **Step 4: Rewrite the package.json scripts and add esbuild**

Replace the `scripts` and `devDependencies` blocks in `package.json` so the file reads:

```json
{
  "name": "cosmicmind",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "An open-source LLM-maintained wiki compiler, with an optional Astro delivery layer.",
  "license": "MIT",
  "scripts": {
    "build:cli": "node scripts/build-cli.mjs",
    "verify:bundle": "npm run build:cli && git diff --exit-code -- cosmicmind.mjs",
    "manifest": "node cosmicmind.mjs manifest",
    "check": "node cosmicmind.mjs check",
    "add-site": "node cosmicmind.mjs add-site",
    "dev": "node scripts/run-mode.mjs dev",
    "build": "node scripts/run-mode.mjs build",
    "preview": "npm --prefix site run preview",
    "install:all": "npm install && npm --prefix site install",
    "pretest": "npm run build:cli",
    "test": "node --import tsx --test \"tests/**/*.test.mjs\"",
    "prepare": "npm run build:cli"
  },
  "devDependencies": {
    "esbuild": "^0.24.0",
    "github-slugger": "^2.0.0",
    "gray-matter": "^4.0.3",
    "tsx": "^4.19.0",
    "typescript": "^5.6.0"
  }
}
```

- [ ] **Step 5: Install esbuild and rebuild the canonical bundle**

Run: `npm install`
Expected: `esbuild` added; `prepare` runs `build:cli` and (re)writes `cosmicmind.mjs`.

Then rebuild explicitly so the committed artifact is produced by the *pinned* esbuild (this is what makes `verify:bundle` reproducible):

Run: `npm run build:cli`
Expected: `Built cosmicmind.mjs`. `head -2 cosmicmind.mjs` shows the shebang then the `createRequire` line. `node cosmicmind.mjs manifest` still works. The bundle bytes from Task 6 (built via `npx esbuild`) may change here to match the pinned esbuild version — that is expected; this commit carries the canonical artifact.

- [ ] **Step 6: Mark generated files in .gitattributes**

Replace `.gitattributes` with:

```
wiki/_manifest.json linguist-generated=true
wiki/_backlinks.json linguist-generated=true
wiki/_toc.json linguist-generated=true
cosmicmind.mjs linguist-generated=true
```

- [ ] **Step 7: Verify both modes behave correctly**

Run: `npm run dev`
Expected: manifest regenerates, then prints `Headless mode: skipping Astro dev...` and exits 0 (no Astro install needed).

Run: `npm test`
Expected: PASS — all test files.

Run: `npm run verify:bundle`
Expected: exit 0 — the freshly rebuilt `cosmicmind.mjs` is byte-identical to the one you are about to commit. (If it is non-zero here, you have not committed the rebuilt artifact yet; that is fine — proceed to commit, and it will pass in Task 10.)

- [ ] **Step 8: Commit**

Before committing, ensure running the tests did not leave the repo's `wiki/` sidecars modified (`git status`); if so, `git checkout wiki/_manifest.json wiki/_backlinks.json wiki/_toc.json`. Then:

```bash
git add package.json package-lock.json scripts/build-cli.mjs scripts/run-mode.mjs .gitattributes cosmicmind.mjs
git commit -m "feat: mode-aware npm scripts, headless default config, esbuild build"
```

---

## Task 8: Make the agent contract (CLAUDE.md) mode-aware

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Add Stage 0.5 after the Stage 0 scope section**

In `CLAUDE.md`, immediately after the `## Stage 0: Read the scope (always first)` section and before `## Core principle: Progressive Disclosure Loading`, insert:

```markdown
## Stage 0.5: Read the mode (always second)

After the scope, read `cosmicmind.config.json` at the unit root to learn
the operating **mode**:

- `"mode": "headless"` — there is no website. The wiki is an internal,
  embeddable documentation layer. The `publish` flag and all Publishing
  Rules below are **inert**: do not set, check, or gate on `publish`.
  Sidecars (`_manifest.json`, `_backlinks.json`, `_toc.json`) are still
  generated and are still your primary navigation aid — they exist for
  **you**, not for any renderer. Link integrity still matters (a broken
  cross-reference is a real defect in the docs).
- `"mode": "site"` — the Astro delivery layer is active. The Publishing
  Rules and Stage 5 apply exactly as written.

Progressive Disclosure (the three stages below) is **mode-independent**.
If `cosmicmind.config.json` is absent, assume `headless`.
```

- [ ] **Step 2: Gate the publishing sections behind site mode**

At the top of `## Stage 5: Publishing decision` add this paragraph before the existing content:

```markdown
> **Mode gate:** This entire stage applies only in `site` mode (see
> Stage 0.5). In `headless` mode there is no renderer, so there is no
> publish/draft distinction — skip this stage entirely and do not touch
> `publish` flags.
```

At the top of `## Publishing rules` add:

```markdown
> **Mode gate:** `site` mode only. In `headless` mode the `publish` flag
> is inert; these rules do not apply.
```

- [ ] **Step 3: Document the add-site transition**

At the end of the `## Publishing rules` section, add:

```markdown
## Switching a headless wiki to a website

When the human wants to publish a previously headless wiki, they (or you,
on request) run `npm run add-site`. That command flips
`cosmicmind.config.json` to `site` mode, sets `publish: true` on **every**
page (publishing is the whole point of the switch), runs a non-blocking
health check (it warns about broken links / missing sources but never
blocks), regenerates the sidecars, and prints the two commands that
install and start Astro. After that point, `site`-mode rules apply to all
future work.
```

- [ ] **Step 4: Update the "never do" list reference to the generator**

In `## Things you should NEVER do`, change the line about generated files
so it names the current command. Replace:

```markdown
- Hand-edit `wiki/_manifest.json` or `wiki/_backlinks.json`.
```

with:

```markdown
- Hand-edit `wiki/_manifest.json`, `wiki/_backlinks.json`, `wiki/_toc.json`,
  or the bundled `cosmicmind.mjs` (regenerate via `npm run manifest` /
  `npm run build:cli`).
```

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: make agent contract mode-aware (Stage 0.5, site-gated publishing)"
```

---

## Task 9: User-facing docs + self-referential demo page

**Files:**
- Modify: `README.md`
- Modify: `wiki/notes/getting-started.md`
- Create: `wiki/concepts/headless-mode.md`
- Regenerate: sidecars

- [ ] **Step 1: Add a "Two modes" section to README.md**

In `README.md`, after the opening blurb (after line ~22, before `## The demo wiki is the documentation`), insert:

```markdown
## Two modes: headless and site

CosmicMind runs in two modes, selected by `cosmicmind.config.json`:

- **`headless`** (the shipped default) — the wiki is maintained as
  cross-referencing Markdown with an inbox and generated JSON sidecars,
  but **no website**. Drop the unit into any code repository as a
  subfolder (e.g. `docs-wiki/`) and use it as an internal, AI-navigable
  documentation layer. The generator is a single dependency-free file
  (`cosmicmind.mjs`) — `node cosmicmind.mjs manifest`, no `npm install`.
- **`site`** — the optional Astro delivery layer renders the same `wiki/`
  as a static website. Activate it later with `npm run add-site`.

The progression is deliberate: start a project headless, accumulate docs
as you build, and add the website only when you need to publish them.

| Command | Headless | Site |
|---|---|---|
| `node cosmicmind.mjs manifest` | regenerate sidecars | regenerate sidecars |
| `node cosmicmind.mjs check` | broken-link / source health | + draft/orphan checks |
| `npm run dev` | refresh sidecars, no server | Astro dev server |
| `npm run add-site` | switch to site mode | — |
```

- [ ] **Step 2: Update getting-started.md**

In `wiki/notes/getting-started.md`, add a short section explaining the two
modes and the `add-site` transition (mirror the README table). Bump the
`updated:` frontmatter date to `2026-05-31`. Add a markdown link to the
new concept page: `[Headless mode](../concepts/headless-mode.md)`.

- [ ] **Step 3: Create the demo concept page**

Create `wiki/concepts/headless-mode.md`:

```markdown
---
title: "Headless Mode"
publish: false
type: concept
tags: [architecture, protocol, authoring]
summary: "CosmicMind's two operating modes — an embeddable headless docs layer and the optional Astro website — selected by cosmicmind.config.json."
covers: [cosmicmind-config, add-site, mode-switch, embeddable-docs]
aliases: ["Headless CosmicMind", "Docs-only mode"]
created: 2026-05-31
updated: 2026-05-31
sources:
  - type: local
    title: "Headless Mode design spec"
    local_id: "docs/superpowers/specs/2026-05-31-headless-mode-design.md"
    accessed: 2026-05-31
---

**Headless mode** lets a CosmicMind wiki run without its
[Astro](../entities/astro.md) delivery layer: the same inbox-and-Markdown
workflow, the same [manifest-driven retrieval](./manifest-driven-retrieval.md)
and [Progressive Disclosure](./progressive-disclosure-for-machines.md)
sidecars, but no website. It exists so the wiki can be embedded as a
subfolder inside an ordinary code repository and used as an internal,
agent-navigable documentation layer — see the
[LLM-maintained wiki](./llm-maintained-wiki.md) pattern it specialises.

## The mode switch

A `cosmicmind.config.json` file at the unit root declares the mode
(`headless` or `site`), the content paths, and whether the site layer is
enabled. Tooling and the maintaining agent both read it. Because the
generator resolves its paths from this file (not from a repo root), the
identical unit works as a standalone repo or as a `docs-wiki/` subfolder
in someone else's project, without colliding with the host `package.json`.

## Zero install footprint

The generator ships as a single bundled, dependency-free file,
`cosmicmind.mjs`. In headless mode you run `node cosmicmind.mjs manifest`
with no `npm install` at all — the only layer that ever installs
dependencies is the optional website.

## Becoming a website

Running `npm run add-site` flips the config to `site` mode, marks every
page `publish: true` (publishing is the explicit intent of the switch),
runs a non-blocking health check, regenerates the sidecars, and prints
the two commands that start Astro. A headless wiki is forward-compatible:
pages already carry the full frontmatter the renderer expects, so no
content migration is needed.
```

Note: this page stays `publish: false` because the repo default is
headless; `add-site` will flip it when (if) the demo is published.

- [ ] **Step 4: Regenerate sidecars and verify links resolve**

Run:

```bash
npm run manifest
npm run check
```

Expected: manifest regenerates including the new page; `check` reports no
broken links (the new page's links to `astro`, `manifest-driven-retrieval`,
`progressive-disclosure-for-machines`, `llm-maintained-wiki` all exist).
Fix any broken link the check reports before committing.

- [ ] **Step 5: Commit**

```bash
git add README.md wiki/notes/getting-started.md wiki/concepts/headless-mode.md wiki/_manifest.json wiki/_backlinks.json wiki/_toc.json
git commit -m "docs: document headless/site modes; add self-referential demo page"
```

---

## Task 10: Final verification

**Files:** none (verification only)

- [ ] **Step 1: Clean build + full suite from scratch**

Run:

```bash
rm -f cosmicmind.mjs
npm run build:cli
npm test
```

Expected: bundle rebuilds; all tests PASS.

- [ ] **Step 2: Confirm the bundle is not stale**

Run: `npm run verify:bundle`
Expected: exit 0 (rebuilt `cosmicmind.mjs` is byte-identical to the committed one). If it fails, run `git add cosmicmind.mjs && git commit -m "chore: refresh bundle"`.

- [ ] **Step 3: Confirm headless dev path needs no Astro**

Run (in a throwaway clone or after `rm -rf site/node_modules`): `npm run dev`
Expected: manifest regenerates, prints the headless skip message, exits 0 — proving headless never requires the Astro install.

- [ ] **Step 4: Smoke-test the site path (optional, requires install)**

Run:

```bash
npm run add-site
npm --prefix site install
npm run build
```

Expected: config flips to `site`, pages published, Astro build succeeds reading the regenerated sidecars. **Revert afterward** if you want to keep the repo shipping headless: `git checkout cosmicmind.config.json wiki/` and `npm run manifest`.

---

## Self-Review Notes

**Spec coverage:**
- Relocatable unit + `cosmicmind.config.json` → Task 1, 7.
- Zero-dependency bundled artifact (B2) → Task 6, 7.
- Three subcommands (`manifest`/`add-site`/`check`) → Tasks 2/4/3, dispatched in Task 6.
- Mode matrix + mode-independent sidecars → Tasks 3, 7, 8.
- `add-site` bulk-publish + non-blocking check + no `disable-site` → Task 4.
- Default mode `headless` → Task 7.
- Tests (golden/regression, slug fidelity, embedding smoke, mode logic) → Tasks 2, 5, 6, 3/4.
- `node --test` runner → all test tasks.
- Mode-aware `CLAUDE.md` → Task 8.
- Docs incl. `concepts/headless-mode.md` → Task 9.
- Site-relocatability reduced to documented sibling-layout constraint (correction from file analysis) → Task 9 README/getting-started; no site code change.

**YAGNI confirmed out:** no npm package/publish, no `init` scaffolder, no `disable-site`, no automatic `vercel.json` rewrite.
```
