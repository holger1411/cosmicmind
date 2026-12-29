---
title: "Progressive Disclosure for Machines"
publish: true
type: concept
tags: [concept, architecture, protocol, progressive-disclosure]
summary: "How an agent reads a large wiki step by step: first the index, then the headings, then only the text it needs."
covers:
  - three-stage-loading
  - manifest-scan
  - toc-consult
  - section-targeted-read
  - context-window-discipline
  - heading-count-signal
  - catalog-granularity-interaction
  - stage-0-scope-read
  - quick-reference-tier
  - agent-skills
aliases:
  - "Progressive Disclosure"
  - "3-stage loading"
created: 2026-04-08
updated: 2026-12-29
sources:
  - type: url
    title: "CLAUDE.md — Progressive Disclosure section"
    url: "https://github.com/holger1411/cosmicmind/blob/main/CLAUDE.md"
    authors: ["CosmicMind contributors"]
    accessed: 2026-04-08
  - type: url
    title: "LLM Wiki (Andrej Karpathy, Gist)"
    url: "https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f"
    authors: ["Andrej Karpathy"]
    year: 2026
    accessed: 2026-04-08
    local_id: "raw/processed/2026-04-08-karpathy-llm-wiki-gist.md"
  - type: url
    title: "Agent Skills overview"
    url: "https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview"
    authors: ["Anthropic"]
    accessed: 2026-12-29
---

**Progressive Disclosure for Machines** is [CosmicMind](../topics/cosmicmind.md)'s
core architectural idea and its main addition to
[Karpathy's LLM Wiki gist](../entities/andrej-karpathy.md): an
agent maintaining or querying the wiki should load content in
**three sequential stages** — the manifest, then per-page tables of
contents, then bodies — instead of reading any bodies until it
actually knows which to read. The protocol keeps an LLM agent's
context window focused on what's genuinely relevant and makes the
whole system scale past a few hundred pages without degrading
quality. It is implemented in `CLAUDE.md` as a normative contract
and realised technically by three generated sidecar files:
[`_manifest.json`](../notes/manifest-schema.md), `_backlinks.json`,
and [`_toc.json`](../notes/toc-sidecar.md).

## Quick Reference

- Core protocol: load wiki content in stages — **manifest → TOC → body** — never everything at once.
- Stage 0 (always first): read `wiki/_scope.md`; Stage 1: scan `_manifest.json`; Stage 2: consult `_toc.json`; Stage 3: read 2–5 confirmed bodies.
- Stage 3 is itself tiered: a page's `## Quick Reference` section (grep-extractable, 5–10 lines) often replaces the full body read.
- `heading_count` in the manifest signals whether a Stage 2 TOC consult is worth it.
- Skip rules exist: explicitly named page → straight to body; aggressive-granularity wikis usually skip Stage 2.
- Pays off most in catalog wikis with large, section-rich pages; essential past ~500 pages.

## The three stages

![Three stages, each with fewer pages. The manifest shows all pages at a glance, the lists of headings narrow them to three to ten candidates, and only two to five bodies are read.](../assets/progressive-disclosure.svg)

### Stage 0 — Read the scope (always first)

Before any operation the agent reads [`wiki/_scope.md`](./scope-file-pattern.md).
This file declares what the wiki is for, what granularity it uses,
and what belongs in it. It is the answer to *"what is this wiki
for?"* and it is mandatory — not an optional prelude.

### Stage 1 — Manifest scan

The agent reads `wiki/_manifest.json`. This gives it the relevance
signals for every page in the wiki **without touching any body**:

- Site-wide stats (total pages, word count, tag count).
- Every page's `id`, `title`, `type`, `tags`, `summary`, `covers`,
  `aliases`, and metadata (`created`, `updated`, `word_count`,
  `heading_count`, `backlink_count`, `has_sources`, `publish`).
- Tag co-occurrence data (`tags[X].related`) showing which tags
  cluster together.

The `heading_count` field is a **depth indicator**: a page with 0–2
headings is a stub or short note; a page with 8+ headings is a deep
dive that warrants a TOC consult before reading.

The agent uses the manifest alone to narrow from hundreds of
candidates down to 3–10 potentially relevant pages. **It does not
load any bodies yet.**

### Stage 2 — TOC consult

The agent reads `wiki/_toc.json`. This sidecar maps each page ID to
its ordered list of headings, each with a slug that matches
`rehype-slug`'s output on the rendered site.

For each candidate from Stage 1, the agent looks up the TOC and
decides:

- *"None of this page's sections match what I'm looking for"* →
  **drop** the candidate. Its body is never loaded.
- *"This page has a 'Casting history' section that's exactly what I
  need"* → mark for **section-targeted** body read in Stage 3.
- *"This page is broadly relevant — I want most of it"* → mark for
  **full body read**.

For wikis under ~500 pages, `_toc.json` can be loaded whole for
roughly 30K tokens. For larger wikis the agent asks per page:
`node cosmicmind.mjs section <page>`.

### Stage 3 — Body load (only for confirmed matches)

For the 2–5 pages where Stage 2 confirmed relevance, the agent
reads the body with its `Read` tool. Two patterns exist:

- **Full body read** — default. The whole file including frontmatter
  comes back in one tool call.
- **Section-targeted read** — when only one section matters. The
  agent uses `Grep` with context lines to extract just that
  heading's content. The heading slug from Stage 2's TOC lookup
  tells the agent exactly what to grep for.

## Why three stages (and not two)

An earlier version of the protocol collapsed Stage 2. The middle
stage was originally "read the frontmatter" — which turned out to
offer nothing that the manifest didn't already include, since the
manifest already contains every frontmatter field that drives
relevance decisions. The stage was dead weight.

The TOC stage is different: **the heading list is genuinely new
information** that lives in `_toc.json` and nowhere else, and
section-level filtering is impossible without it. The trade-off
(one extra small read per ingest) buys the ability to drop
irrelevant candidates without ever loading their bodies — which
becomes essential as the wiki grows past ~500 pages.

## The content-bearing middle tier: Quick Reference

Since 2026-06-11 the protocol has a refinement inside Stage 3,
adopted from a sibling experiment (a markdown-only LLM gamemaster
wiki that ran the same lazy-loading idea with zero tooling): every
`entity`, `concept`, and `topic` page carries a `## Quick Reference`
section — 5–10 bullet lines directly after the lead paragraph,
written to be sufficient for routine interactions on their own.

The difference from the TOC stage is what the tier *carries*:

- `_toc.json` describes **structure** — it tells the agent which
  sections exist, so it can decide what to read.
- The Quick Reference carries **content** — it often makes reading
  the rest of the page unnecessary.

Because the section heading is a fixed string, the agent can extract
it without loading the body at all:

```
Grep "^## Quick Reference" wiki/entities/die-hard.md -A 12
```

The hard 10-line cap is enforced by the lint pass (`quick-ref-bloat`),
which keeps the tier cheap enough to grep speculatively. The two
middle tiers compose rather than compete: TOC decides *whether and
where* to read; Quick Reference frequently ends the read early.

## When to skip stages

You may skip directly to Stage 3 only when:

- The user explicitly names a page by path or title.
- You are working on a page you just created in the same session.
- The task is purely mechanical ("add this tag to page X").

You may skip Stage 2 (manifest → body directly) when:

- The wiki has very small pages (<3 headings each on average).
- Your query is broad enough that you'll need most of any candidate
  page anyway.
- You only have 1–2 candidates after Stage 1.

In all other cases, run all three stages.

## Interaction with granularity

Progressive Disclosure pays off the most in **catalog wikis** where
queries are typically section-specific ("how did the director get
cast in this film?" is a single section, not a whole-page read).
For aggressive-granularity docs wikis like this one, each page is
smaller and more self-contained, so section targeting matters less
and the protocol is usually: Stage 0 → 1 → 3, skipping the TOC
consult.

The agent's choice of when to apply Stage 2 is a function of the
wiki's granularity declared in [`_scope.md`](./scope-file-pattern.md).

## Why it matters

Without Progressive Disclosure, an LLM agent maintaining a wiki has
two bad options at scale:

1. **Load everything** — burns the context window, degrades
   reasoning, costs more per operation.
2. **Load nothing and guess** — produces broken cross-links,
   duplicated pages, and tag drift.

Progressive Disclosure is the middle path: **load as much as you
need, then stop**. The manifest-TOC-body staging mirrors how a
careful human reader approaches a reference book — skim the
chapter list, skim the section headings in the interesting
chapters, then actually read only the one section you came for.

## The same idea elsewhere

CosmicMind did not invent the principle. Interface designers have used the term
for decades, and Anthropic describes its **Agent Skills** with it: a skill's
name and description are always loaded, its instructions only when it is
needed, and bundled files only when the instructions call for them.

| Loaded | Agent Skills | CosmicMind |
|---|---|---|
| First | Name and description | Manifest entry |
| When relevant | `SKILL.md` | Section list, Quick Reference |
| When needed | Bundled files and scripts | Section or full page |

The difference is what is being staged. Skills are instructions that someone
wrote for the agent. A wiki is knowledge that grows, so CosmicMind generates
the upper stages from the pages instead of asking anyone to maintain them.

## Connections

- The protocol is implemented in the 3-stage section of
  [`CLAUDE.md`](../notes/claude-md-anatomy.md).
- Its sidecar data structures are
  [`_manifest.json`](../notes/manifest-schema.md),
  `_backlinks.json`, and [`_toc.json`](../notes/toc-sidecar.md).
- It complements the upstream
  [LLM-maintained wiki](./llm-maintained-wiki.md) pattern
  articulated by [Karpathy](../entities/andrej-karpathy.md).
- The granularity trade-offs are discussed in
  [`_scope.md`](./scope-file-pattern.md) and in the **aggressive vs
  catalog** section of that page.
