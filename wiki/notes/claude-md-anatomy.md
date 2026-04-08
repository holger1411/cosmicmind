---
title: "Anatomy of CLAUDE.md"
publish: true
type: note
tags: [reference, workflow, agent, claude-md]
summary: "Section-by-section walkthrough of CLAUDE.md — the normative agent contract that turns CosmicMind from a directory layout into a working system."
covers:
  - agent-contract
  - stage-0-scope
  - progressive-disclosure-sections
  - ingest-workflow-stages
  - publishing-rules
  - never-do-list
aliases:
  - "CLAUDE.md"
created: 2026-04-08
updated: 2026-04-08
---

`CLAUDE.md` at the project root is the **normative workflow
contract** that the maintaining LLM (reference implementation:
[Claude Code](../entities/claude-code.md)) loads as instructions at
session start. Without it, CosmicMind is just a directory layout;
with it, CosmicMind is a system the agent can actually operate. This
note walks through each section of the file so you understand what
the agent is obligated to do and why.

## Role statement

The first section declares the agent's authority:

- The agent **writes and maintains** `wiki/`.
- The agent **reads but never modifies** existing files in
  `raw/processed/`. It may add new files.
- The agent **ignores `site/` entirely** — that's a build tool.
- The agent **never hand-edits** `wiki/_manifest.json` or
  `wiki/_backlinks.json` — those are generated.

Role statements are useful because they give the agent a clear
answer to "may I touch this file?" at any point in the workflow.

## Directory structure

A literal listing of the repo layout with one-line purposes. This
is what lets the agent navigate a freshly-cloned repo without
exploration.

## Stage 0 — Read the scope

Normative rule: **before anything**, read `wiki/_scope.md`. This is
where the wiki declares its title, subject, granularity rules,
spinoff rules, in/out-of-scope lists, and `on_out_of_scope` policy.
See the [scope-file pattern](../concepts/scope-file-pattern.md).

The section is short but load-bearing. Every drift problem in an
LLM-maintained wiki comes from someone (or something) skipping
this step.

## Progressive Disclosure loading

The file's longest section: a 3-stage loading protocol the agent
follows whenever it needs to find relevant pages. This is
[Progressive Disclosure for Machines](../concepts/progressive-disclosure-for-machines.md)
in its operational form:

- **Stage 1:** Read `wiki/_manifest.json`, narrow to 3–10
  candidates.
- **Stage 2:** Read `wiki/_toc.json`, drop irrelevant candidates
  without loading bodies.
- **Stage 3:** Load the 2–5 confirmed relevant bodies.

Plus explicit "when you may skip stages" rules — so the agent
doesn't run the full protocol for trivial mechanical operations.

## Frontmatter conventions

What every wiki page's frontmatter must contain: `title`, `publish`,
`type`, `tags`, `summary`, `covers`, `aliases`, `created`, `updated`,
optional `author`, and (for published pages) `sources`. Field rules
like "`summary` max 200 chars" and "tags: 2–4 per page."

This section is what makes the [manifest](./manifest-schema.md)
useful — the agent can only produce good manifest entries if every
page follows the conventions.

## Tag conventions

Normalisation rules: lowercase, kebab-case, singular, no near-
synonyms, 2–4 per page. Plus the instruction to **check existing
tags in `_manifest.json#tags` before creating new ones** — the
single most effective drift prevention.

## Link format

"Use relative Markdown links, never Obsidian wikilinks." The remark
plugin in `site/src/lib/remark-rewrite-links.mjs` rewrites
`./other-page.md` → site URLs at build time, and wikilinks
(`[[...]]`) are not handled.

## The Ingest Workflow

Five numbered stages the agent follows when processing sources:

1. **Capture.** Scan `raw/inbox/`, extract clean Markdown captures
   into `raw/processed/`.
2. **Load wiki context.** Run the Progressive Disclosure loading
   protocol against the new source's topics.
3. **Analyse and propose.** Present suggested new pages, updates,
   and cross-links to the user. Wait for confirmation (or skip
   this in projects where auto-publish is enabled).
4. **Execute.** Write the pages, update the `updated:` date, add
   sources to the affected pages' `sources[]` arrays, append a
   `wiki/log.md` entry, run `npm run manifest`.
5. **Publishing decision.** Apply the publishing rules.

This is the operational heart of the file — the thing the agent
actually does day to day.

## Publishing rules

Five mandatory checks before a page may flip to `publish: true`:

1. The user explicitly asked, or auto-publish is enabled for the
   project.
2. The page has real content (not a stub).
3. `sources[]` contains at least one entry.
4. All outgoing Markdown links point to existing pages.
5. The page contains no personal or sensitive information.

Any check fails → `publish: false` and a note explaining why.

## Operations reference

Query, lint, and other operations the agent supports outside of
ingests. Query follows the same Progressive Disclosure protocol
as ingest context loading. Lint reads the full manifest and looks
for structural problems (broken links, orphan pages, stale dates,
tag duplicates, missing sources on published pages).

## "Things you should NEVER do"

A short bulleted deny-list at the end:

- Never modify files that already exist in `raw/processed/`.
- Never touch anything in `site/`.
- Never use Obsidian wikilinks.
- Never flip `publish: true` without satisfying the publishing
  rules.
- Never delete or rewrite `wiki/log.md` entries (append-only).
- Never create wiki pages without frontmatter.
- Never hand-edit `wiki/_manifest.json` or `wiki/_backlinks.json`.
- Never add tags that violate the normalisation rules.
- Never load full wiki page bodies before reading the manifest.

Deny-lists are useful because they give the agent explicit
permission to **refuse** requests that would violate the contract,
even if the human asks.

## Why `CLAUDE.md` matters

Without it, CosmicMind's philosophy is just words. With it, the
philosophy becomes a set of concrete, testable rules the agent can
actually follow — and that the project owner can edit when the
rules change. It is the cheapest possible way to get deterministic
behaviour out of an LLM on a project that runs for months.

## Connections

- The file is consumed by [Claude Code](../entities/claude-code.md)
  at session start.
- It enforces the
  [scope-file pattern](../concepts/scope-file-pattern.md) at
  Stage 0.
- It implements the
  [Progressive Disclosure loading protocol](../concepts/progressive-disclosure-for-machines.md)
  in its most detailed form.
- The ingest workflow it describes is
  [the ingest workflow](./ingest-workflow.md).
