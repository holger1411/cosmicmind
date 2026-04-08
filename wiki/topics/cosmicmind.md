---
title: "CosmicMind"
publish: true
type: topic
tags: [topic, architecture, overview, project]
summary: "An open-source LLM-maintained wiki compiler: the same Markdown directory is edited by an agent (via CLAUDE.md) and rendered by Astro, with no sync step in between."
covers:
  - llm-maintained-wiki
  - progressive-disclosure
  - scope-file-pattern
  - manifest-driven-retrieval
  - astro-content-collections
  - claude-code-agent
  - karpathy-gist-lineage
  - auto-publish-rules
  - tag-conventions
  - three-layer-architecture
aliases:
  - "CosmicMind wiki compiler"
  - "cosmicmind"
created: 2026-04-08
updated: 2026-04-08
sources:
  - type: url
    title: "CosmicMind README"
    url: "./README.md"
    authors: ["CosmicMind contributors"]
    accessed: 2026-04-08
  - type: url
    title: "cosmicmind-plan.md"
    url: "./cosmicmind-plan.md"
    authors: ["CosmicMind contributors"]
    accessed: 2026-04-08
  - type: url
    title: "LLM Wiki (Andrej Karpathy, Gist)"
    url: "https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f"
    authors: ["Andrej Karpathy"]
    year: 2026
    accessed: 2026-04-08
    local_id: "raw/processed/2026-04-08-karpathy-llm-wiki-gist.md"
---

**CosmicMind** is an open-source LLM-maintained wiki compiler built
on [Astro](../entities/astro.md). A directory of Markdown files in
`wiki/` is edited by an LLM agent (reference implementation:
[Claude Code](../entities/claude-code.md)) following the contract in
`CLAUDE.md`, and the same directory is rendered by Astro into a
fast static site — no sync step, no intermediate database, no
symlinks. The project is a direct descendant of
[Andrej Karpathy's April 2026 "LLM Wiki" gist](../entities/andrej-karpathy.md),
extended with a single new idea —
[Progressive Disclosure for Machines](../concepts/progressive-disclosure-for-machines.md) —
that makes the pattern scalable past a few hundred pages. The wiki
you are reading is a self-referential instance of CosmicMind
documenting CosmicMind: the demo content that ships with a fresh
clone of the repo.

## What CosmicMind is

At its core, CosmicMind is three things in the same directory:

1. **A collection of Markdown files** that a human (or an LLM)
   writes and edits directly.
2. **A set of generated sidecar files** (`_manifest.json`,
   `_backlinks.json`, `_toc.json`) that give an LLM agent enough
   topology information to navigate the wiki without reading every
   page.
3. **An Astro project** that renders the same Markdown files into a
   fast static site — for human readers.

There is no separate "content database" or "rendering cache." The
`.md` files are the source of truth for both the LLM and the
renderer.

## What problem it solves

The pattern of an LLM maintaining a long-lived knowledge base runs
into two problems very quickly:

1. **Context window pressure.** Past ~100 pages, you can't load
   everything into context, and naive RAG-style retrieval degrades
   the LLM's ability to reason about cross-page relationships.
2. **Drift.** Without explicit rules, every ingest produces slightly
   different granularity, slightly different tag vocabulary, and
   slightly different spinoff decisions — the wiki becomes
   incoherent over time.

CosmicMind addresses (1) with
[Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md)
and the [manifest-driven retrieval](../concepts/manifest-driven-retrieval.md)
protocol, and (2) with the
[scope-file pattern](../concepts/scope-file-pattern.md) and the
agent contract in `CLAUDE.md`.

## The three-layer architecture

Inherited from [Karpathy's gist](../entities/andrej-karpathy.md):

```
┌──────────────────────────────────────────────┐
│  raw/                                        │
│    inbox/      ← new, unprocessed sources    │
│    processed/  ← ingested sources (immutable)│
└──────────────────────────────────────────────┘
                       │
                       ▼
┌──────────────────────────────────────────────┐
│  wiki/                                       │
│    entities/   concepts/   topics/  notes/   │
│    assets/                                   │
│    _scope.md   ← schema (human-authored)     │
│    _manifest.json  _backlinks.json           │
│    _toc.json   ← sidecars (generated)        │
│    log.md      ← append-only operations log  │
└──────────────────────────────────────────────┘
                       │
                       ▼
┌──────────────────────────────────────────────┐
│  site/        ← Astro project                │
│    builds a static site from wiki/           │
└──────────────────────────────────────────────┘
```

The arrows go one way. Sources flow into the wiki via the agent.
The wiki flows into the site via the Astro build. The site is a
derived artefact; so are the sidecars. Only `raw/inbox/` and
`wiki/` receive writes in the normal workflow.

## The agent contract

`CLAUDE.md` is the normative workflow document for the maintaining
LLM. It specifies:

- The [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md)
  3-stage loading protocol.
- A 5-stage [ingest workflow](../notes/ingest-workflow.md).
- Publishing rules — when a page may flip from `publish: false` to
  `publish: true`.
- Frontmatter and tag conventions.
- Operations the agent must never perform (modify
  `raw/processed/`, hand-edit the generated JSON, skip Stage 0, etc.).

The contract is written for [Claude Code](../entities/claude-code.md)'s
tool vocabulary but is otherwise agent-neutral at the conceptual
level.

## How the renderer works

The `site/` directory is a stock [Astro 6](../entities/astro.md)
project with one twist: it points its Content Collections at the
sibling `wiki/` directory. The custom remark plugin
`site/src/lib/remark-rewrite-links.mjs` rewrites
`./entities/foo.md` links to site URLs at build time. Heading slugs
come from `rehype-slug` and match the slugs stored in `_toc.json`
— meaning the agent can construct in-page anchor URLs without
needing to run the build.

## Relationship to Karpathy's gist

CosmicMind implements the architecture
[Karpathy](../entities/andrej-karpathy.md) proposed in his April 2026
gist almost 1:1. The main additions are:

| Gist concept | CosmicMind addition |
|---|---|
| "An index file helps navigation" | A **rich** `_manifest.json` schema designed specifically for LLM scanning |
| "Operations: ingest, query, lint" | A numbered 5-stage ingest workflow, explicit query protocol, and lint reference |
| (Not in gist) | [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md) — 3-stage manifest → TOC → body protocol |
| (Not in gist) | [Scope-file pattern](../concepts/scope-file-pattern.md) — explicit, human-authored schema |
| (Not in gist) | Generated backlink graph (`_backlinks.json`) |
| "Schema / configuration document" | `CLAUDE.md` + `wiki/_scope.md` as separate, complementary files |

The gist is the philosophy. CosmicMind is one concrete way to run
that philosophy in practice.

## This demo wiki

The wiki you are reading now is a **self-referential demo**: an
instance of CosmicMind whose content is about CosmicMind itself.
The intended workflow is:

1. Clone the repo.
2. Run `npm run install:all && npm run dev`.
3. Browse this demo wiki to understand how CosmicMind works.
4. Replace `wiki/_scope.md` with a scope declaration for your own
   topic.
5. Delete or archive the demo pages in `wiki/`.
6. Drop sources into `raw/inbox/` and start ingesting.

See the [getting started walkthrough](../notes/getting-started.md).

## Connections

- Intellectual lineage: [Andrej Karpathy](../entities/andrej-karpathy.md)
  and his [LLM Wiki gist](../entities/andrej-karpathy.md).
- Rendering framework: [Astro](../entities/astro.md).
- Reference maintenance agent: [Claude Code](../entities/claude-code.md).
- Core architectural concepts:
  [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md),
  [manifest-driven retrieval](../concepts/manifest-driven-retrieval.md),
  [scope-file pattern](../concepts/scope-file-pattern.md), and
  the [LLM-maintained wiki pattern](../concepts/llm-maintained-wiki.md)
  more broadly.
