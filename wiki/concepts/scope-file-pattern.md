---
title: "The Scope-File Pattern"
publish: true
type: concept
tags: [concept, architecture, scoping, schema]
summary: "The idea that every LLM-maintained wiki should carry an explicit, human-authored 'what is this wiki for?' declaration — read as Stage 0 of every operation."
covers:
  - wiki-scope-md
  - stage-0
  - granularity-rules
  - spinoff-rules
  - in-scope-out-of-scope
  - on-out-of-scope-policy
  - tag-namespace-hint
  - default-types
  - lead-paragraph-principle
  - aggressive-vs-catalog
aliases:
  - "_scope.md"
  - "Scope declaration"
created: 2026-04-08
updated: 2026-06-11
sources:
  - type: url
    title: "wiki/_scope.md (this wiki)"
    url: "https://github.com/holger1411/cosmicmind/blob/main/wiki/_scope.md"
    authors: ["CosmicMind contributors"]
    accessed: 2026-04-08
  - type: url
    title: "CLAUDE.md — Stage 0 section"
    url: "https://github.com/holger1411/cosmicmind/blob/main/CLAUDE.md"
    authors: ["CosmicMind contributors"]
    accessed: 2026-04-08
---

The **scope-file pattern** is [CosmicMind](../topics/cosmicmind.md)'s
answer to a quiet failure mode of LLM-maintained wikis: without an
explicit, normative declaration of **what the wiki is for**, the
maintaining agent drifts — every new source produces slightly
different granularity, slightly different tag vocabulary, slightly
different spinoff decisions, and over time the wiki stops being
coherent. The fix is a single human-authored file, `wiki/_scope.md`,
that the agent reads as **Stage 0** of every ingest operation —
before the manifest, before any body loading, before any decisions.
The scope file is the answer to *"is this in scope?"*, *"should this
be its own page?"*, *"what tags does this belong under?"*, and
*"what do we do with material that doesn't fit?"* — and the agent
defers to it rather than improvising.

## Quick Reference

- Pattern: every LLM-maintained wiki carries a human-authored `wiki/_scope.md` declaring **what the wiki is for**.
- Read as **Stage 0** of every operation — before the manifest, before any body.
- Declares: subject, granularity (`catalog` / `aggressive` / custom), `default_types`, `spinoff_rules`, in/out of scope, `on_out_of_scope` policy, tag hints.
- Purpose: prevents granularity and tag drift across ingests by making those decisions deterministic.
- Changing the scope repivots **future** work only; existing pages stay untouched until an explicit lint.
- If missing: the wiki is treated as "experimental / no fixed subject" and the agent asks at proposal time.

## Why scope files exist

Early CosmicMind experiments ran into a recurring problem: the
**same source material** produced wildly different wikis depending
on how the agent felt about granularity that day. A Wikipedia article
about a film might spawn:

- A single film entity page (catalog approach)
- …or an entity page plus four character pages plus a concept page
  about the film's formula (aggressive approach)
- …or a mix of both, with the granularity drifting across ingests

Neither approach is wrong. But a wiki that contains **both** in a
drifted mix is incoherent and becomes harder to maintain over time.

The fix is not to legislate a single granularity into the tool —
different wikis legitimately want different approaches. The fix is
to require each wiki to **commit to a granularity up front**, in a
file the agent actually reads.

## What goes in a scope file

A scope file is a YAML-frontmatter Markdown file with the following
fields:

| Field | Purpose |
|---|---|
| `title` | Human-readable name of the wiki |
| `subject` | One-paragraph description of what the wiki covers |
| `granularity` | `catalog`, `aggressive`, or a custom value |
| `default_types` | Map from content kind → page type (`entity`, `concept`, `topic`, `note`) |
| `spinoff_rules` | Bullet list of when to create new pages vs. update existing ones |
| `in_scope` | Bullet list of what belongs |
| `out_of_scope` | Bullet list of what does not belong |
| `on_out_of_scope` | Policy: `ask_user`, `drop`, or `park_in_drafts` |
| `tag_namespace_hint` | Which tag families the wiki prefers |
| `proactive_suggestion` | How aggressively the agent should propose new pages (`low`, `medium`, `high`) |
| `lead_paragraph_principle` | A writing rule the agent enforces on new pages |

The body of the file can expand on any of these in prose. The
frontmatter is the machine-readable part; the prose is the
human-readable part.

## Stage 0 — always first

Before **any** operation — manifest scan, inbox processing, spinoff
decision, ingest — the agent reads `wiki/_scope.md`. This is
normative, specified in `CLAUDE.md` as the first workflow stage.

If `wiki/_scope.md` is missing, the agent treats the wiki as
"experimental / no fixed subject" and falls back to asking the user
about granularity at Stage 3 (proposal time) — a deliberate friction
point to encourage scope file creation.

## Aggressive vs catalog granularity

The two most common granularity values are:

### Catalog

*"One page per film, one page per multi-film person, no sub-film
splits."*

Catalog wikis prioritise breadth and cross-referencing. Their
`spinoff_rules` typically look like:

- "Each film gets exactly one entity page"
- "A director gets a page only if they directed ≥2 in-scope films"
- "Do NOT create sub-pages for characters, scenes, weapons within
  a single film"

The [Progressive Disclosure](./progressive-disclosure-for-machines.md)
Stage 2 TOC consult is most valuable in catalog wikis, where each
entity page has many sections and queries are typically
section-specific.

### Aggressive

*"Every distinct idea gets its own page so it can be linked from
anywhere it's mentioned."*

Aggressive wikis prioritise linkability. Each concept is atomic and
reusable. The scope file you are inside right now is aggressive —
because documentation benefits from each architectural idea being
its own page that can be referenced from many others.

Aggressive wikis tend to skip Stage 2 and go straight from manifest
to body, because the pages are small and self-contained.

### Custom

A wiki can also declare a custom granularity value with a prose
description of what it means. The `_scope.md` file is the source
of truth; the agent reads whatever is there.

## The `on_out_of_scope` policy

When the agent encounters a source that doesn't fit the wiki's
declared scope, it follows the policy declared in the scope file:

- **`ask_user`** — the agent stops and asks what to do. Default for
  subject-matter wikis where the judgement call is high-stakes.
- **`drop`** — the agent silently ignores the source (noting the
  decision in the log). Default for documentation wikis where
  out-of-scope material would be distracting.
- **`park_in_drafts`** — the agent files the source as a
  `publish: false` page in `notes/` so it can be revisited later.
  Useful for wikis that are still figuring out their scope.

## Changing the scope

The scope file is the **single source of truth** for what the wiki
is. Changing it is how you repivot the wiki. The agent will pick up
the new rules on the next ingest and use them for all future
decisions.

**Existing pages do not auto-update.** A scope change makes some
existing pages suddenly look borderline or out-of-scope, but the
agent leaves them alone unless a lint pass is run explicitly. This
is deliberate: the scope file governs **future work**, not a
retroactive purge of past work.

## Connections

- Reading the scope file is formalised as
  [Stage 0 of the Progressive Disclosure protocol](./progressive-disclosure-for-machines.md).
- The scope file is the schema layer in the
  [three-layer LLM-maintained wiki pattern](./llm-maintained-wiki.md)
  articulated by [Karpathy](../entities/andrej-karpathy.md).
- The agent contract that enforces scope-file reading is
  [`CLAUDE.md`](../notes/claude-md-anatomy.md).
