---
title: "The LLM-Maintained Wiki Pattern"
publish: true
type: concept
tags: [concept, architecture, pattern, llm-agent]
summary: "The idea behind CosmicMind: an agent compiles knowledge into a wiki once and keeps it current, instead of searching raw documents again for every question."
covers:
  - compilation-over-retrieval
  - three-layer-architecture
  - ingest-query-lint
  - write-back-from-queries
  - schema-as-configuration
  - karpathy-gist
  - human-llm-division
  - rag-alternative
aliases:
  - "LLM wiki"
  - "LLM-managed knowledge base"
created: 2026-04-08
updated: 2026-12-29
sources:
  - type: url
    title: "LLM Wiki (Andrej Karpathy, Gist)"
    url: "https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f"
    authors: ["Andrej Karpathy"]
    year: 2026
    accessed: 2026-04-08
    local_id: "raw/processed/2026-04-08-karpathy-llm-wiki-gist.md"
---

The **LLM-maintained wiki pattern** is the general architectural
idea that a knowledge base should be a **persistent, compounding
artefact** an LLM agent reads *and writes*, rather than a corpus of
raw documents that an LLM searches on every query. Articulated most
directly in [Karpathy's April 2026 gist](../entities/andrej-karpathy.md),
the pattern positions itself as an alternative — or complement — to
classical RAG (retrieval-augmented generation). Where RAG re-derives
knowledge on demand from unchanging source material, the
LLM-maintained wiki **compiles** knowledge once and keeps it
current, folding each new source into the existing structure.
[CosmicMind](../topics/cosmicmind.md) is one of
[several implementations](../entities/andrej-karpathy.md#other-implementations); [Progressive Disclosure](./progressive-disclosure-for-machines.md)
is CosmicMind's specific extension that makes the pattern scalable
past a few hundred pages.

## Quick Reference

- Pattern: a knowledge base as a **persistent, compounding artefact** an LLM reads *and writes* — compile once instead of re-retrieving per query (vs. RAG).
- Three layers (Karpathy): raw sources (immutable) → wiki (LLM-maintained Markdown) → schema/config.
- Three canonical operations: **ingest** (fold sources in), **query** (answer from the wiki), **lint** (find contradictions, gaps, drift).
- Key move: durable query answers are **written back** as new pages — the wiki grows through use, not just ingestion.
- Division of labour: humans curate and ask; LLMs summarise, cross-reference, file.
- Trade-off: higher write/maintenance cost, much cheaper reads — and the setup compounds.
- CosmicMind adds: scope file, rich manifest, backlinks, TOC sidecar, Progressive Disclosure.

## Compilation vs retrieval

![Two ways to an answer. With search, the AI goes back to the raw sources for every question. With a wiki, the AI works through the sources once, and questions are answered from the wiki, which also takes in answers worth keeping.](../assets/compile-or-search.svg)

Classical RAG answers questions by:

1. Taking the user's query.
2. Searching a vector store of document chunks.
3. Stuffing the top-k matches into the LLM's context.
4. Generating an answer grounded in those chunks.

The LLM-maintained wiki pattern inverts this:

1. When new sources arrive, an LLM **ingests** them and folds their
   content into the existing wiki — creating new pages, updating
   old ones, adding cross-references.
2. When a query arrives, the LLM answers **from the compiled wiki**,
   not from the raw sources.
3. If the answer turns out to be durable and non-trivial, it can be
   **filed back** into the wiki as a new page — so the next query
   on the same topic doesn't re-derive it.

The trade-off is **write cost vs read cost**. RAG is cheap to set
up but expensive per query. An LLM-maintained wiki is expensive to
set up and maintain but cheap per query — and the setup compounds.

## The three-layer architecture

Karpathy's gist decomposes the pattern into three layers:

| Layer | Role | CosmicMind equivalent |
|---|---|---|
| **Raw sources** | Immutable originals | `raw/inbox/` + `raw/processed/` |
| **The wiki** | LLM-maintained Markdown | `wiki/` (Markdown + frontmatter) |
| **Schema / config** | Governs how the LLM edits | `wiki/_scope.md` + `CLAUDE.md` |

The schema layer is the one that makes the pattern reliable across
many ingest operations. Without an explicit "what is this wiki
for?" declaration (see the [scope-file pattern](./scope-file-pattern.md)),
the agent drifts — every new source produces a slightly different
granularity, a slightly different tag vocabulary, a slightly
different sense of what deserves its own page. With an explicit
schema, those decisions become deterministic.

## Operations

The pattern has three canonical operations:

### Ingest

A new source (URL, PDF, note, image) arrives in `raw/inbox/`. The
agent:

1. Extracts a clean Markdown capture into `raw/processed/`.
2. Loads the relevant wiki pages via
   [Progressive Disclosure](./progressive-disclosure-for-machines.md).
3. Proposes changes: new pages, updates, cross-links.
4. Executes the changes once approved (or auto-publishes them if
   the project rules allow).
5. Appends an entry to `wiki/log.md`.
6. Regenerates the manifest.

### Query

A question arrives. The agent:

1. Scans the manifest for relevant pages.
2. Reads the 2–5 most relevant bodies.
3. Synthesises an answer with inline citations.
4. Optionally files the answer back into the wiki as a new page
   if the user found it useful.

### Lint

Periodically (manually or on a schedule) the agent:

1. Reads the full manifest.
2. Finds contradictions between pages, broken outgoing links,
   orphaned pages, stale dates, and tag near-duplicates.
3. Groups findings by severity.
4. Proposes fixes.

## Write-back as the key move

The most striking feature of the pattern is that **query answers
become new wiki pages**. A user asks "what's the difference between
X and Y?" — the agent answers — the answer is filed as
`wiki/concepts/x-vs-y.md`. Next time the question comes up, the
page is already there.

This is where the knowledge base **grows through use**, not just
ingestion. Over time the wiki accumulates the specific
cross-cutting questions that actually matter to the people using
it, rather than just whatever was in the original sources.

## Human / LLM division of labour

| Humans | LLMs |
|---|---|
| Choose what sources to ingest | Read, summarise, cross-reference |
| Ask questions | Synthesise answers |
| Lint for contradictions | File, update, delete pages |
| Set the scope and schema | Follow the scope and schema |
| Judge when a query answer is worth keeping | Do the filing |

The humans are the curators and the readers. The LLMs do the
bookkeeping. The pattern only works if both sides hold up their
end — a human who dumps sources and never reads the wiki will get
a wiki that drifts; an LLM that writes without reading the scope
file will produce a wiki that doesn't match its declared purpose.

## What CosmicMind adds on top

The pattern as articulated in the gist is **abstract**. CosmicMind
adds the concrete parts you need to actually run it at scale:

- [`_scope.md`](./scope-file-pattern.md) — the schema layer made
  explicit, read as Stage 0 of every operation.
- [`_manifest.json`](../notes/manifest-schema.md) — a rich
  topology-level index for the Stage 1 scan.
- `_backlinks.json` — generated incoming-link graph.
- [`_toc.json`](../notes/toc-sidecar.md) — per-page heading index
  for section-level filtering.
- [`CLAUDE.md`](../notes/claude-md-anatomy.md) — the agent contract
  that turns abstract operations into concrete tool calls.
- The [Progressive Disclosure](./progressive-disclosure-for-machines.md)
  loading protocol that makes the pattern scalable.

## Connections

- The pattern's origin is [Karpathy's gist](../entities/andrej-karpathy.md).
- The specific scaling discipline is
  [Progressive Disclosure for Machines](./progressive-disclosure-for-machines.md).
- The configuration-as-code layer is the
  [scope-file pattern](./scope-file-pattern.md).
- The rendering side — how the compiled wiki becomes a website —
  uses [Astro](../entities/astro.md).
- The reference maintaining agent is [Claude Code](../entities/claude-code.md).
