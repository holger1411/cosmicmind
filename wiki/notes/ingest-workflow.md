---
title: "The Ingest Workflow"
publish: true
type: note
tags: [workflow, howto, ingest]
summary: "What the agent does with a new source, in five stages from the inbox to the finished page."
covers:
  - inbox-capture
  - processed-files
  - wiki-context-load
  - propose-and-confirm
  - auto-publish
  - log-append
  - manifest-regeneration
aliases:
  - "Ingest"
  - "Ingest workflow"
created: 2026-04-08
updated: 2026-12-29
---

The **ingest workflow** is the five-stage sequence the maintaining
agent runs whenever a new source enters the wiki. It is the
operational core of day-to-day CosmicMind maintenance and is
specified normatively in `CLAUDE.md`. This note is the readable,
walkthrough-style version.

The workflow triggers on any of: *"ingest new sources,"* *"process
the inbox,"* *"add this URL to the wiki,"* or *"create a wiki page
about X."*

![The stages as a path: 0 scope, 1 capture, 2 load, 3 propose, where you confirm, 4 execute, and 5 publish, if the rules pass.](../assets/ingest-workflow.svg)

## Stage 0 — Scope check

Before even looking at the inbox, the agent reads
[`wiki/_scope.md`](../concepts/scope-file-pattern.md). This
establishes what the wiki is for, what granularity it uses, and
what the agent should do with out-of-scope material. If the scope
file is missing, the agent falls back to asking the user —
deliberately adding friction so scope files get written.

## Stage 1 — Capture

The agent scans `raw/inbox/` and, for each item, produces a clean
Markdown capture in `raw/processed/`:

- **URLs** are fetched and extracted (title, author, date, body).
- **PDFs** are extracted to text.
- **Images** are OCR'd or vision-processed.
- **Markdown files** are read directly.

Each capture is saved as `raw/processed/YYYY-MM-DD-slug.md` with a
metadata header recording the source URL, author, and capture
date. The original item is moved out of `raw/inbox/` (or deleted).

**Crucial constraint:** files already in `raw/processed/` are
**append-only**. The agent may add new captures but never modifies
or deletes existing ones. This gives the wiki an immutable record
of what was ingested when — useful for audit and lint.

## Stage 2 — Load wiki context

The agent runs the
[Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md)
loading protocol against the topics of the new source:

1. Query the manifest with the source's topics
   (`node cosmicmind.mjs find <words>`) to get candidate pages.
2. List the sections of the 3–10 candidates
   (`node cosmicmind.mjs section <page>`), filter down to the 2–5 that
   actually have relevant ones.
3. Read the bodies of the 2–5 confirmed candidates.

The point of the 3-stage loading is to avoid blowing out the
context window on large wikis. For a wiki with 10 pages you can
skip directly to Stage 3; for a wiki with 500 pages you genuinely
need all three stages.

## Stage 3 — Analyse and propose

The agent presents to the user:

1. **A summary of the new source** in 3–5 sentences.
2. **Suggested changes**, grouped by type:
   - **NEW PAGES** to create
   - **UPDATES** to existing pages (what and why)
   - **NEW LINKS** to add between existing pages
3. **Conflicts or outdated info** the agent has spotted — places
   where the new source contradicts what the wiki already says.

The agent then **waits for confirmation**.

### The scope file governs spinoff decisions

This is the stage where granularity decisions get made: does this
source warrant a new page, or does it fold into an existing one?
Catalog wikis lean toward updating; aggressive wikis lean toward
spinning off. The rule the agent follows is whatever
`wiki/_scope.md` declared in its `spinoff_rules`. **No improvising
from ingest to ingest.**

## Stage 4 — Execute

Once the proposal is confirmed, the agent:

1. **Creates new pages** with `publish: false` by default.
2. **Edits existing pages** surgically — only changing what the
   new source actually touches, never "while I'm in here" cleanups.
3. **Updates the `updated:` frontmatter date** on any page it
   modified.
4. **Adds the new source** to each affected page's `sources[]`
   frontmatter array, with a `local_id` pointing back to the
   processed file in `raw/processed/`.
5. **Appends an entry to `wiki/log.md`**:

   ```markdown
   ## [2026-04-08] ingest | Source Title

   - Processed: raw/processed/2026-04-08-source.md
   - New pages: entities/foo.md
   - Updated: concepts/bar.md, topics/baz.md
   ```

6. **Runs `node cosmicmind.mjs manifest`** to regenerate the sidecars,
   then `check`, and fixes any error it introduced.

## Stage 5 — Publishing decision

In `site` mode only, the agent publishes the new or updated pages with
`node cosmicmind.mjs publish <page...>`. The command applies the mechanical
publishing rules from `CLAUDE.md`: real content, at least one source, no
broken links, valid frontmatter, no unreviewed capture, nothing that looks
like a secret. The agent itself judges whether a page contains personal or
sensitive information. If a rule fails, the page stays a draft and the agent
explains which one blocked it.

After Stage 5, the agent reports what was changed and offers
follow-ups: review a specific page, commit the changes, or move
to the next task.

## Never-do list

Specific to the ingest workflow:

- **Never modify files that already exist in `raw/processed/`.**
  Captures are immutable. If you need to re-ingest a source,
  create a new capture with a new date.
- **Never skip Stage 0** (the scope file read). Improvising
  granularity decisions is the single biggest cause of wiki drift.
- **Never hand-edit the manifest** to reflect a new page — run
  `node cosmicmind.mjs manifest` instead. Hand-edits will be overwritten.
- **Never auto-publish a page that fails any of the rules**,
  even if the user asks. The agent's refusal is part of the
  contract.

## Connections

- The workflow's philosophical parent is
  [Karpathy's "ingest" operation](../entities/andrej-karpathy.md)
  in the [LLM-maintained wiki pattern](../concepts/llm-maintained-wiki.md).
- The loading step uses
  [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md).
- The scope check uses the
  [scope-file pattern](../concepts/scope-file-pattern.md).
- The workflow is enforced by
  [`CLAUDE.md`](./claude-md-anatomy.md).
