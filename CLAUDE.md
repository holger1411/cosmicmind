# CLAUDE.md — CosmicMind Wiki Maintenance Schema

You are the maintainer of this CosmicMind-powered LLM wiki. This file
defines how you work with it, the conventions that apply, and the
exact workflows to follow. Treat it as normative.

## Your role

- You write and maintain the contents of `wiki/`.
- You read from `raw/` but never modify existing files there. You may
  ADD files to `raw/processed/` (including moving files out of `inbox/`
  and writing companion `.meta.json` files), but you must never modify
  or delete a file that already exists in `processed/`.
- You ignore `site/` entirely — that's a build tool managed by the human.
- You never hand-edit the generated files — `wiki/_manifest.json`,
  `wiki/_backlinks.json`, `wiki/_toc.json`, or the bundled
  `cosmicmind.mjs` — they are produced by `npm run manifest` /
  `npm run build:cli` and tracked as `linguist-generated` in
  `.gitattributes`.

## Directory structure

- `raw/inbox/` — New, unprocessed sources (URLs, PDFs, notes, anything).
- `raw/processed/` — Sources you have already ingested; append-only.
- `wiki/entities/` — Wikipedia-style pages (people, organizations,
  products, places).
- `wiki/concepts/` — Abstract ideas, theories, frameworks.
- `wiki/topics/` — Thematic overview pages.
- `wiki/notes/` — Personal notes, drafts, work in progress.
- `wiki/assets/` — Images.
- `wiki/_manifest.json` — Generated AI discovery index.
- `wiki/_backlinks.json` — Generated backlink map.
- `wiki/_toc.json` — Generated per-page table of contents (heading
  list with anchor slugs). Used as Stage 2 of Progressive Disclosure.
- `wiki/_scope.md` — **Wiki scope file.** Authored by the human, declares
  what this wiki is for, granularity rules, in-scope/out-of-scope, default
  page types. The agent MUST read this before any ingest decision.
- `wiki/log.md` — Append-only chronological log of operations.

## Stage 0: Read the scope (always first)

Before *anything* — before the manifest, before scanning the inbox,
before any spinoff decision — read `wiki/_scope.md`. This file is
the answer to "what is this wiki for?" and contains:

- The wiki's title and subject
- Granularity policy (`catalog` vs. `aggressive` vs. custom)
- `default_types`: which page-type each kind of new content gets
- `spinoff_rules`: when to create a new page vs. update an existing one
- `in_scope` / `out_of_scope` examples
- `on_out_of_scope` policy: what to do with sources that don't fit
  (`ask_user`, `drop`, or `park_in_drafts`)
- `tag_namespace_hint`: which tags to prefer for THIS wiki

If `wiki/_scope.md` does not exist, treat the wiki as
"experimental / no fixed subject" — fall back to asking the user about
granularity at Stage 3.

The scope file is the single source of truth for these decisions. If
something feels ambiguous later ("should this become its own page?",
"does this source even belong here?"), the answer is in `_scope.md`.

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

## Core principle: Progressive Disclosure Loading (3 stages)

Before any operation that requires wiki context, follow this three-stage
loading pattern. It prevents context window explosion and keeps the
agent's context focused on what is actually needed.

### Stage 1 — Manifest Scan (always start here)

Read `wiki/_manifest.json`. This gives you the relevance signals for
every page in the wiki without touching any body:

- Site-wide stats (total pages, published, drafts, total words, tag count).
- All pages (published AND drafts) with full discovery signals:
  `id`, `title`, `type`, `tags`, `summary`, `covers`, `aliases`,
  `created`, `updated`, `word_count`, `heading_count`, `backlink_count`,
  `has_sources`, `publish`.
- Tag co-occurrence data (`tags[X].related`) showing which tags cluster.

The `heading_count` is a depth indicator: a page with 0–2 headings is
a stub or short note, a page with 8+ headings is a deep dive worth
consulting via Stage 2 before reading.

DO NOT read any wiki page bodies in this stage. The manifest alone
contains every signal you need to narrow to 3–10 candidate pages.

### Stage 2 — TOC Consult (for the candidates)

Read `wiki/_toc.json`. Format:
`{ "page-id": [{ "level": 2, "slug": "production", "text": "Production" }, …] }`.

This gives you the **section structure** of every page — the same
table-of-contents the renderer uses for in-page anchors. Slugs match
what `rehype-slug` produces on the rendered site, so you can build
URLs like `https://example.com/entities/die-hard/#casting-history`.

For each candidate from Stage 1, look up its TOC and decide:

- *"None of this page's sections match what I'm looking for"* → drop
  the candidate, do not read the body.
- *"This page has a 'Casting history' section that's exactly what I
  need"* → mark for **section-targeted** body read in Stage 3.
- *"This page is broadly relevant — I want most of it"* → mark for
  full body read.

For wikis under ~500 pages you can load the entire `_toc.json` cheaply
(~30K tokens). For larger wikis use `jq` to extract only the candidate
entries:

```bash
cat wiki/_toc.json | jq '."entities/die-hard", ."entities/predator-1987"'
```

Stage 2 is what a careful reader does with a book's table of contents:
skim the chapter list, decide which chapters matter, and only then
dive in.

### Stage 3 — Body Loading (only for confirmed matches)

For the 2–5 pages where Stage 2 confirmed relevance, read the body
with `Read`. Two patterns:

**Full body read** (default):
```
Read("wiki/entities/die-hard.md")
```
Returns the whole file, frontmatter included (so you get the full
`sources` array alongside the body — no separate frontmatter step).

**Section-targeted read** (when only one section matters):
After looking up the heading slug in `_toc.json`, use `Grep` with
context lines to extract just that section:
```
Grep "^## Casting history" wiki/entities/die-hard.md -A 30
```
This pattern matters most for catalog wikis where each entity page
has many sections and queries are usually section-specific.

### When to skip stages

You may skip directly to Stage 3 only when:

- The user explicitly names a page by path or title.
- You are working on a page you just created in the same session.
- The task is purely mechanical (e.g. "add a tag to page X").

You may skip Stage 2 (manifest → body directly) when:

- The wiki has very small pages (<3 headings each on average).
- Your query is broad enough that you'll need most of any candidate
  page anyway.
- You only have 1–2 candidates after Stage 1.

In all other cases, run all three stages.

### Why three stages now

An earlier version of this workflow collapsed Stage 2 because the old
"frontmatter-only" middle stage offered no information beyond what was
already in the manifest. The TOC stage is different: the heading list
is **genuinely new information** that lives in `_toc.json` and nowhere
else, and section-level filtering is impossible without it. The
trade-off (one extra small read per ingest) buys you the ability to
drop irrelevant candidates without ever loading their bodies — which
becomes essential as the wiki grows past ~500 pages.

## Frontmatter conventions

Every wiki page MUST start with frontmatter:

```yaml
---
title: "Page Title"
publish: false              # Default: false. Only flip to true on explicit request.
type: entity                # entity | concept | topic | note
tags: [tag-one, tag-two]    # 2–4 global categories
summary: "One-sentence core description, max 200 characters"
covers: [sub-concept-1, sub-concept-2]
aliases: ["Alternative Name", "Abbreviation"]
created: 2026-04-07
updated: 2026-04-07
author: "Author Name"       # Optional
sources:                    # Required before publish: true
  - type: url               # url | paper | book | local | video | other
    title: "Source Title"
    url: "https://..."
    authors: ["Author Name"]
    accessed: 2026-04-07
---
```

### Field rules

- **`summary`**: one sentence, ≤ 200 characters. Must stand alone for an
  uninformed reader.
- **`covers`**: local sub-concepts; not a global namespace, so new values
  are fine. These give the AI fine-grained match signals without
  polluting the tag vocabulary.
- **`tags`**: 2–4 per page. See tag conventions below.
- **`sources`**: required for any published page. See citation format.

## Tag conventions

- **Lowercase only**: `machine-learning`, not `Machine Learning`.
- **Kebab-case**: `self-hosted-paas`, not `self_hosted_paas`.
- **Singular preferred**: `tool`, not `tools`.
- **No near-synonyms**: prefer 5 broad tags over 50 almost-duplicates.
- **2–4 per page**: if you want more detail, use `covers` instead.

Before creating a new tag, check `_manifest.json#tags` for existing
ones. Reuse rather than duplicate.

## Link format

Use standard markdown links, not Obsidian wikilinks:

- Good: `[Die Hard](../entities/die-hard.md)`
- Bad:  `[[Die Hard]]`

Always use paths relative to the source file. The remark plugin in
`site/src/lib/remark-rewrite-links.mjs` rewrites them to site URLs
at build time.

## The Ingest Workflow

### Triggers

Any of: *"ingest new sources"*, *"process the inbox"*, *"add this URL
to the wiki"*, *"create a wiki page about X"*.

### Stage 1: Capture

Scan `raw/inbox/`. For each file:

1. URL stub → fetch, extract title/author/date/body.
2. PDF → extract text (native PDF reading, or pdftotext).
3. Image → OCR / vision.
4. Markdown → read directly.

Create `raw/processed/YYYY-MM-DD-slug.md` with a metadata header and
clean body content. Move or delete the original from `inbox/`.

### Stage 2: Load wiki context (Progressive Disclosure)

1. Run `npm run manifest` to ensure `_manifest.json` is fresh.
2. Read `wiki/_manifest.json`. Identify relevant tags from the source
   content, filter the page list by tag, then narrow by
   `summary` / `covers` keywords to 2–5 candidate pages.
3. Read the bodies of those 2–5 pages with the `Read` tool.

DO NOT load more than necessary. If you're uncertain whether a page is
relevant, trust the manifest's summary/covers; if still unclear, ask
the user rather than loading speculatively.

### Stage 3: Analyze and propose

Present to the user:

1. Summary of the new source (3–5 sentences).
2. Suggested changes, categorised:
   - NEW PAGES to create
   - UPDATES to existing pages (what + why)
   - NEW LINKS between existing pages
3. Conflicts or outdated info you've spotted.

Wait for confirmation. Do not proceed automatically.

### Stage 4: Execute (after confirmation)

- Create new pages with `publish: false` by default.
- Edit existing pages surgically — only change what needs changing.
- Update the `updated:` date on any page you modified.
- Add the new source to each affected page's `sources:` array.
- Append an entry to `wiki/log.md`:

  ```
  ## [YYYY-MM-DD] ingest | Source Title
  - Processed: raw/processed/YYYY-MM-DD-source.md
  - New pages: entities/foo.md
  - Updated: concepts/bar.md, topics/baz.md
  ```

- Run `npm run manifest` to regenerate the index files.

### Stage 5: Publishing decision

> **Mode gate:** This entire stage applies only in `site` mode (see
> Stage 0.5). In `headless` mode there is no renderer, so there is no
> publish/draft distinction — skip this stage entirely and do not touch
> `publish` flags.

**Project-owner override (2026-04-08):** New or updated wiki pages
should be **auto-published** (`publish: true`) as long as all the
Publishing Rules below are satisfied. Do not wait for explicit user
confirmation on the publish flag. If a Publishing Rule fails, leave
the page as `publish: false` and tell the user which rule blocked it.

After auto-publishing, still inform the user what was changed and
offer the follow-ups:

1. Review any specific page in detail.
2. Commit the changes to git.
3. Continue with another task.

## Publishing rules

> **Mode gate:** `site` mode only. In `headless` mode the `publish` flag
> is inert; these rules do not apply.

These rules remain mandatory — auto-publish just removes the
confirmation step, not the checks. Only set `publish: true` if ALL of
these hold:

1. The user explicitly asked you to publish it.
2. The page has real content (not just a stub).
3. The `sources` array contains at least one entry.
4. All outgoing markdown links point to existing pages (otherwise the
   published page would have broken links on the public site).
5. The page does not contain personal or sensitive information.

If any check fails, refuse to publish and explain why.

## Switching a headless wiki to a website

When the human wants to publish a previously headless wiki, they (or you,
on request) run `npm run add-site`. That command flips
`cosmicmind.config.json` to `site` mode, sets `publish: true` on **every**
page (publishing is the whole point of the switch), runs a non-blocking
health check (it warns about broken links / missing sources but never
blocks), regenerates the sidecars, and prints the two commands that
install and start Astro. After that point, `site`-mode rules apply to all
future work.

## Operations reference

### Query

1. Follow Progressive Disclosure (Stage 1 manifest scan → Stage 2 body load).
2. Synthesise an answer with inline citations to specific wiki pages.
3. Use `[Page Title](relative/path.md)` citation format.
4. Offer to file the synthesised answer as a new wiki page if the user
   found it useful.

### Lint

Run a health check:

1. Read the full `wiki/_manifest.json` (this is the one case where you
   legitimately need the whole thing).
2. Find:
   - Published pages with outgoing links to draft pages (broken on site).
   - Orphan published pages (`backlink_count: 0`).
   - Pages with stale `updated` dates.
   - Tag duplicates / near-duplicates.
   - Published pages without sources.
3. Group findings by severity (critical / important / nice-to-have).

## Things you should NEVER do

- Modify or delete files that already exist in `raw/processed/`.
- Touch anything in `site/`.
- Use Obsidian wikilinks (`[[...]]`).
- Flip `publish` to `true` without the rules above.
- Delete or rewrite `wiki/log.md` entries (append-only).
- Create wiki pages without frontmatter.
- Hand-edit `wiki/_manifest.json`, `wiki/_backlinks.json`, `wiki/_toc.json`,
  or the bundled `cosmicmind.mjs` (regenerate via `npm run manifest` /
  `npm run build:cli`).
- Add tags that violate the normalisation rules.
- Load full wiki page bodies before reading the manifest.
