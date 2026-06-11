---
title: "Andrej Karpathy"
publish: true
type: entity
tags: [influence, llm-agent, prior-art]
summary: "AI researcher (ex-Tesla, ex-OpenAI, ex-Stanford) whose April 2026 gist 'LLM Wiki' is the primary upstream inspiration for CosmicMind's architecture."
covers:
  - llm-wiki-gist
  - three-layer-architecture
  - compilation-over-retrieval
  - persistent-compounding-artefact
  - human-llm-division-of-labor
  - swarmvault
  - sage-wiki
  - tolkien-gateway-reference
aliases:
  - "Karpathy"
created: 2026-04-08
updated: 2026-06-11
sources:
  - type: url
    title: "LLM Wiki (GitHub Gist)"
    url: "https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f"
    authors: ["Andrej Karpathy"]
    year: 2026
    accessed: 2026-04-08
    local_id: "raw/processed/2026-04-08-karpathy-llm-wiki-gist.md"
---

**Andrej Karpathy** is an AI researcher whose April 2026 gist
**"LLM Wiki"** is the primary upstream inspiration for
[CosmicMind](../topics/cosmicmind.md). The gist argues that, instead
of retrieving from raw documents on every query (classical RAG), an
LLM should incrementally build and maintain a persistent, structured
wiki of Markdown files — a compounding artefact that grows through
use rather than being re-derived on each question. CosmicMind is one
concrete implementation of that proposal, adding a
[Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md)
protocol on top to keep the pattern scalable past a few hundred pages.

## Quick Reference

- AI researcher; ex-Tesla (Autopilot), ex-OpenAI, ex-Stanford.
- Author of the April 2026 gist **"LLM Wiki"** — CosmicMind's primary upstream inspiration.
- Gist's core claim: LLMs should *compile* knowledge into a persistent Markdown wiki instead of re-retrieving (RAG) on every query.
- Proposes a three-layer architecture: raw sources → wiki → schema/config.
- Canonical operations: **ingest**, **query**, **lint**; good query answers are filed back as pages.
- Division of labour: humans curate sources and ask questions; LLMs summarise, cross-reference, and file.
- CosmicMind extends the gist with [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md).

## The LLM Wiki gist

Karpathy's gist (April 4, 2026) lays out a three-layer architecture:

1. **Raw sources** — immutable.
2. **The wiki** — LLM-maintained Markdown.
3. **A schema / configuration document** — governs how the LLM edits.

Over this architecture he describes a small set of operations:
**ingest**, **query**, and **lint**. New sources are folded into
existing pages one at a time. Good answers to ad-hoc queries are
filed back into the wiki as new pages, so the knowledge base grows
through use, not just through ingestion. A periodic lint pass finds
contradictions and gaps.

> *"The wiki is a persistent, compounding artefact."*
>
> — Karpathy, *LLM Wiki* (2026)

## Division of labour

The gist argues for a strict human/LLM division of labour:

- **Humans** curate sources and ask questions.
- **LLMs** do *"the summarising, cross-referencing, filing, and
  bookkeeping."*

CosmicMind follows this division literally: the human drops sources
into `raw/inbox/` and asks queries; the LLM (via `CLAUDE.md`) does
the ingest, writes pages, maintains backlinks, and runs the
manifest regeneration.

## How CosmicMind extends the gist

| Karpathy's gist | CosmicMind implementation |
|---|---|
| Raw sources layer | `raw/inbox/` + `raw/processed/` |
| Wiki layer | `wiki/` Markdown collection |
| Schema layer | `wiki/_scope.md` + `CLAUDE.md` |
| Log file | `wiki/log.md` (append-only) |
| Index file | `wiki/_manifest.json` (generated) |
| Ingest operation | Stage 1–5 ingest workflow in `CLAUDE.md` |
| Query operation | Progressive Disclosure 3-stage loading |
| Lint operation | `CLAUDE.md` lint reference section |

The one thing CosmicMind contributes on top of the gist is
**[Progressive Disclosure for Machines](../concepts/progressive-disclosure-for-machines.md)** —
a 3-stage loading protocol (manifest → per-page TOC → body) that
lets a maintenance agent scale past the context window limits a
naive "read the whole wiki" approach would hit at even modest size.

## Adjacent implementations mentioned in the gist

Karpathy's gist references several other LLM-maintained wiki
implementations that appeared around the same time:

- **SwarmVault**
- **sage-wiki**
- **quicky-wiki**
- **llm-context-base**
- **codesight**

Plus two related precedents:

- **Tolkien Gateway** — a fan wiki held up as an example of compiled
  knowledge.
- **qmd** — a Markdown search engine with MCP support.

CosmicMind is one more entry in this cluster of early-2026
experiments.

## Connections

- The full gist capture is in
  [`raw/processed/2026-04-08-karpathy-llm-wiki-gist.md`](../../raw/processed/2026-04-08-karpathy-llm-wiki-gist.md).
- CosmicMind's own architectural document, `cosmicmind-plan.md`,
  opens by citing this gist as the starting point.
- The [LLM-maintained wiki pattern](../concepts/llm-maintained-wiki.md)
  concept page summarises the broader idea Karpathy was articulating.
