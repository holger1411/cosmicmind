# CLAUDE.md — CosmicMind Wiki Maintenance Schema

<!-- This repository only; `npm run build:cli` leaves the next line out of new wikis. -->
Qualitätsstufe: Produktiv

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
  `cosmicmind.mjs` — they are produced by `node cosmicmind.mjs manifest`
  and, in the CosmicMind repository itself, `npm run build:cli`.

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
- `wiki/_contradictions.md` — **Contradictions ledger.** Authored (not
  generated): conflicts between sources and pages, or between pages,
  are parked here instead of being silently overwritten. See the
  Contradictions Ledger section.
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
If `cosmicmind.config.json` is absent, this folder is not a wiki yet:
`node cosmicmind.mjs init <dir>` creates one.

## Core principle: Progressive Disclosure Loading (3 stages)

Before any operation that requires wiki context, follow this three-stage
loading pattern. It prevents context window explosion and keeps the
agent's context focused on what is actually needed.

### Stage 1 — Manifest Scan (always start here)

**Preferred (token-cheap): query instead of read.** The CLI filters the
manifest for you, so you never load entries you don't need:

```bash
node cosmicmind.mjs find --tag astro                  # by tag (repeatable, ANDed)
node cosmicmind.mjs find ingest workflow              # words, best match first
node cosmicmind.mjs find ingest --type entity --json  # filters, full entries
```

Every word must occur in a page's `title`, `aliases`, `id`, `tags`,
`covers`, `summary`, or headings. If no page has them all, you get the best
partial matches and a note on stderr saying so. The default output is one compact line per hit
(id, type, title, summary, tags) — usually all you need to pick
candidates. Reserve the full `wiki/_manifest.json` read for tasks that
genuinely need the whole picture (lint, stats, tag-vocabulary work).

Entries marked `(unreviewed capture)` (`captured: true` in the manifest)
were written automatically and nobody has checked them. Use them, but say so
when an answer rests on one.

To see what links to a page, for example before renaming it:
`node cosmicmind.mjs backlinks entities/astro`.

Reading the manifest gives you the relevance signals for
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

The cheapest way to get one page's section list is the CLI (no slug
arg = mini-TOC):

```bash
node cosmicmind.mjs section entities/die-hard
```

For wikis under ~500 pages you can instead load the entire `_toc.json`
cheaply (~30K tokens) when you're comparing many candidates at once.
For larger wikis query per page with the CLI as above (or `jq` on
`_toc.json` if you also need heading levels/texts).

Stage 2 is what a careful reader does with a book's table of contents:
skim the chapter list, decide which chapters matter, and only then
dive in.

### Stage 3 — Body Loading (only for confirmed matches)

For the 2–5 pages where Stage 2 confirmed relevance, read the body
with `Read`. Three patterns, cheapest first:

**Quick Reference read** (try this first for routine queries):
Every `entity`/`concept`/`topic` page carries a `## Quick Reference`
section — 5–10 bullet lines directly after the lead paragraph,
written to be sufficient for routine interactions. Extract it
without loading the body:
```bash
node cosmicmind.mjs section entities/die-hard quick-reference
```
If the Quick Reference answers the question, **stop here**. This is
the content-bearing middle tier: unlike the TOC (which only tells
you what sections exist), the Quick Reference often replaces the
full read entirely.

**Full body read** (default for deep work):
```
Read("wiki/entities/die-hard.md")
```
Returns the whole file, frontmatter included (so you get the full
`sources` array alongside the body — no separate frontmatter step).

**Section-targeted read** (when only one section matters):
After picking the heading slug (Stage 2), let the CLI cut the section
out precisely — from the heading to the next same-level heading,
subsections included, no `-A 30` guesswork:
```bash
node cosmicmind.mjs section entities/die-hard casting-history
```
On an unknown slug the command lists the page's available slugs.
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

**Never hand-type a new page's frontmatter.** Scaffold it:

```bash
node cosmicmind.mjs new <entity|concept|topic|note> <kebab-slug> --title "..."
```

This creates a conventions-compliant skeleton (frontmatter below,
plus lead-paragraph placeholder and `## Quick Reference` stub for
entity/concept/topic pages), refuses near-duplicates of existing
titles/aliases/slugs (`--force` overrides), and regenerates the
sidecars so the page is immediately discoverable. You then fill in
the content and the empty fields (`tags`, `summary`, `sources`, …).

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
    url: "https://..."      # http(s) only; use local_id for files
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

## Page structure: lead paragraph + Quick Reference

Every `entity`, `concept`, and `topic` page follows this body layout
(`notes/` pages are exempt — they stay ceremony-free by design):

1. **Lead paragraph** — a self-contained scan of what the page is
   about, naming its primary cross-references via inline links
   (see `lead_paragraph_principle` in `_scope.md`).
2. **`## Quick Reference`** — 5–10 bullet lines that suffice for
   routine queries without reading the rest of the page: the key
   facts, numbers, relationships, and one-line definitions. Hard
   cap: 10 lines. If it grows past that, move detail into the body
   sections and condense. Write it for a reader (or agent) who will
   read *nothing else* on the page.
3. Further `##` sections as the content requires.

The Quick Reference is what makes the cheapest read in Stage 3
possible — treat it as a contract, not decoration.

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

1. Run `node cosmicmind.mjs manifest` to ensure the sidecars are fresh.
2. Identify relevant tags from the source content, then query for
   candidates instead of reading the whole manifest:
   `node cosmicmind.mjs find <keywords> --tag <tag>`.
   Narrow by `summary` / `covers` keywords to 2–5 candidate pages.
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
3. Conflicts or outdated info you've spotted. If the new source
   contradicts existing wiki content, record the conflict in
   `wiki/_contradictions.md` (see Contradictions Ledger) and
   surface it here — never resolve it by silently overwriting.

Wait for confirmation. Do not proceed automatically.

### Stage 4: Execute (after confirmation)

- Create new pages with `node cosmicmind.mjs new <type> <slug> --title "..."`
  (scaffolds the frontmatter and Quick Reference stub, guards against
  duplicates), then write the content. `publish` stays `false` by default.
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

- Run `node cosmicmind.mjs manifest` to regenerate the index files, then
  `node cosmicmind.mjs check` and fix any error you introduced.

### Stage 5: Publishing decision

> **Mode gate:** This entire stage applies only in `site` mode (see
> Stage 0.5). In `headless` mode there is no renderer, so there is no
> publish/draft distinction — skip this stage entirely and do not touch
> `publish` flags.

New or updated pages are **published automatically** as long as the
Publishing Rules below are satisfied. Do not wait for a separate
confirmation. Use the CLI, which enforces the mechanical rules and says
exactly what is missing:

```bash
node cosmicmind.mjs publish entities/foo concepts/bar   # --dry-run to test
```

If it refuses a page, leave the page as `publish: false` and tell the user
which rule blocked it.

After auto-publishing, still inform the user what was changed and
offer the follow-ups:

1. Review any specific page in detail.
2. Commit the changes to git.
3. Continue with another task.

## Publishing rules

> **Mode gate:** `site` mode only. In `headless` mode the `publish` flag
> is inert; these rules do not apply.

A page may only be published if ALL of these hold. The `publish` command
checks 1 to 5; rule 6 needs your judgement before you run it.

1. The page has real content (not just a stub).
2. The `sources` array contains at least one entry.
3. All outgoing markdown links point to existing pages or files.
4. The frontmatter is valid for the site.
5. It is not an unreviewed capture, and holds nothing that looks like a
   secret.
6. The page does not contain personal or sensitive information.

If any check fails, refuse to publish and explain why.

## Switching a headless wiki to a website

When the human wants to publish a previously headless wiki, they (or you,
on request) run `node cosmicmind.mjs add-site`. It publishes the wiki
(publishing is the whole point of the switch): every page gets
`publish: true`, **except** unreviewed captures and pages with text that
looks like a secret, which become or stay drafts and are listed. Then it switches
`cosmicmind.config.json` to `site` mode, regenerates the sidecars, and
prints a non-blocking health check and the commands that start Astro.

Always show the human `add-site --dry-run` first: a headless wiki is often
internal, and the list is their chance to object. `--keep-drafts` switches
the mode without publishing anything. After that point, `site`-mode rules
apply to all future work.

## Captured knowledge

`node cosmicmind.mjs capture --transcript <file>` lets a separate agent turn
a finished session into wiki pages (see `capture-contract.md`). Its output is
a proposal:

- New pages carry `captured: auto` and `publish: false`.
- Additions to existing pages stand below a line that reads
  `<!-- cosmicmind:captured -->`. The website ends a page at that line.

Reviewing is a human decision. When the user approves a page, delete its
`captured`, `captured_at`, `captured_from` and `capture_confidence` lines;
for an addition, move the facts into the right section and delete the marker.
Never remove these marks on your own.

## Contradictions Ledger

`wiki/_contradictions.md` is an authored (never generated) ledger of
factual conflicts. The rule: **never silently overwrite a claim that
contradicts existing wiki content** — neither during ingest (source
vs. page) nor during maintenance (page vs. page). Instead:

1. Append an entry to the ledger:

   ```
   ### <short title>
   - **Pages involved:** [Page A](entities/a.md), [Page B](concepts/b.md)
   - **Conflict:** <what each side claims, one line per side>
   - **Status:** open
   - **Resolution:** —
   ```

2. Surface the conflict to the user (ingest Stage 3, or immediately
   when found during other work).
3. Only after the user decides: apply the fix to the affected pages,
   set the entry's status to `resolved`, and record the decision in
   the `Resolution:` line. Resolved entries stay in the ledger as a
   record — do not delete them.

Resolving an entry is always a user decision, never an autonomous one.

## Operations reference

### Query

1. Follow Progressive Disclosure (Stage 1 manifest scan → Stage 2 body load).
2. Synthesise an answer with inline citations to specific wiki pages.
3. Use `[Page Title](relative/path.md)` citation format.
4. Offer to file the synthesised answer as a new wiki page if the user
   found it useful.

### Lint

Run a health check:

1. Run `node cosmicmind.mjs check` (`--json` for structured output). The
   CLI implements the mechanical checks deterministically — do NOT
   re-derive them by reading the manifest yourself. **Errors** (exit code 1)
   are defects:
   - **unreadable frontmatter** — invalid YAML, by page.
   - **broken-links** — links to pages or files that don't exist.
   - **(site mode only)** frontmatter that would stop the site build.

   **Warnings** (exit code 0, or 1 with `--strict`) are advisory:
   - **missing headings** — `page.md#anchor` where the anchor is gone.
   - **captured text to review** — see "Captured knowledge".
   - **missing-quick-ref** — `entity`/`concept`/`topic` pages without
     a `## Quick Reference` section (`notes/` exempt).
   - **quick-ref-bloat** — Quick Reference longer than 10 lines →
     condense, push detail into body sections.
   - **missing/overlong summary** — no `summary`, or over 200 chars.
   - **orphans** — pages with no incoming links that are not
     top-level topic pages. Integrate or flag.
   - **stale** — `updated` more than 90 days old on a page with
     incoming links (someone depends on it; is it still right?).
   - **tag-chaos** — plural/singular duplicates, casing and
     kebab-case violations.
   - **open-contradictions** — count of ledger entries with
     `Status: open`.
   - **(site mode only)** published pages linking to drafts or to files
     the site does not serve; published pages without sources.
2. Add the judgment-only checks the CLI cannot do: near-synonym tags
   beyond mechanical detection (e.g. `film` vs `movie`), pages that
   drifted out of scope under the current `_scope.md`, open
   contradictions that have been open too long (read
   `wiki/_contradictions.md` for context).
3. Group findings by severity (critical / important / nice-to-have).
4. Report: append a `## [YYYY-MM-DD] lint` entry to `wiki/log.md`
   listing the findings (no separate report files). Propose fixes to
   the user before applying them.

**Never changed automatically by a lint pass:**

- Resolutions in `wiki/_contradictions.md` (user decision only).
- `wiki/log.md` entries (append-only).
- Anything in `raw/processed/`.
- `wiki/_scope.md`.
- `sources:` arrays (a lint may flag a missing source, never invent one).

## Things you should NEVER do

- Modify or delete files that already exist in `raw/processed/`.
- Touch anything in `site/`.
- Use Obsidian wikilinks (`[[...]]`).
- Flip `publish` to `true` without the rules above.
- Delete or rewrite `wiki/log.md` entries (append-only).
- Create wiki pages without frontmatter.
- Hand-edit `wiki/_manifest.json`, `wiki/_backlinks.json`, `wiki/_toc.json`,
  or the bundled `cosmicmind.mjs` (regenerate via
  `node cosmicmind.mjs manifest`).
- Add tags that violate the normalisation rules.
- Load full wiki page bodies before reading the manifest.
- Silently overwrite a claim that contradicts existing wiki content —
  park the conflict in `wiki/_contradictions.md` and ask.
- Approve captured text (delete `captured: auto` or the capture marker)
  without an explicit user decision.
- Resolve a contradictions-ledger entry without an explicit user decision.
- Create an `entity`/`concept`/`topic` page without a `## Quick Reference`
  section.
