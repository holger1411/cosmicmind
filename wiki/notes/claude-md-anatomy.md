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
updated: 2026-12-25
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
- The agent **never hand-edits** the three JSON sidecars — those are
  generated.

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

- **Stage 1:** Query the manifest (`cosmicmind find`), narrow to 3–10
  candidates.
- **Stage 2:** Look at section lists (`cosmicmind section <page>`), drop irrelevant candidates
  without loading bodies.
- **Stage 3:** Read the Quick Reference, one section, or the body of the
  2–5 confirmed pages.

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
   and cross-links to the user. Wait for confirmation.
4. **Execute.** Write the pages, update the `updated:` date, add
   sources to the affected pages' `sources[]` arrays, append a
   `wiki/log.md` entry, regenerate the sidecars, run `check`.
5. **Publishing decision.** Apply the publishing rules.

This is the operational heart of the file — the thing the agent
actually does day to day.

## Publishing rules

Pages that satisfy the rules are published without asking again. The
`cosmicmind publish` command enforces the mechanical ones: real content, at
least one source, no broken links, valid frontmatter, no unreviewed capture,
nothing that looks like a secret. Whether a page holds personal or sensitive
information is the agent's judgement.

Any check fails → the page stays a draft, with the reason.

## Captured knowledge

What [session capture](../concepts/session-capture.md) writes is a proposal.
The agent may use it but must never approve it on its own.

## Operations reference

Query, lint, and other operations the agent supports outside of
ingests. Query follows the same Progressive Disclosure protocol
as ingest context loading. Lint starts with `cosmicmind check`, which
separates defects (broken links, unreadable frontmatter) from advice (orphan
pages, stale dates, tag duplicates), and adds what only judgement can find.

## "Things you should NEVER do"

A short bulleted deny-list at the end:

- Never modify files that already exist in `raw/processed/`.
- Never touch anything in `site/`.
- Never use Obsidian wikilinks.
- Never flip `publish: true` without satisfying the publishing
  rules.
- Never delete or rewrite `wiki/log.md` entries (append-only).
- Never create wiki pages without frontmatter.
- Never hand-edit the generated sidecars.
- Never approve captured text without the user.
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
