---
source_type: url
original_title: "LLM Wiki (Andrej Karpathy, GitHub Gist)"
original_url: "https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f"
original_author: "Andrej Karpathy"
original_date: 2026-04-04
processed_date: 2026-04-08
fetch_method: WebFetch
---

# Karpathy: "LLM Wiki" (April 2026)

A GitHub gist by Andrej Karpathy proposing an LLM-maintained wiki
architecture as a durable alternative to classical RAG. This gist is
the primary upstream inspiration for CosmicMind's core design.

## Thesis

Instead of retrieving from raw documents on every query (RAG), an
LLM should **incrementally build and maintain a persistent,
structured wiki of markdown files**. That persistent artefact
compounds over time through cross-references and synthesis, rather
than re-deriving knowledge from scratch with each question.

> The wiki is a persistent, compounding artefact.

## Key arguments

- **Compilation over retrieval.** The wiki is written once and kept
  current, not re-derived on every query. Each new source is folded
  into existing pages rather than dropped into a vector store.
- **Three-layer architecture:**
  1. Raw sources — immutable.
  2. The wiki — LLM-maintained Markdown.
  3. Schema / configuration document — governs how the LLM edits.
- **Operations:** ingest sources one at a time, query against
  compiled pages, periodically lint for contradictions and gaps.
- **Persistent artefacts from queries.** Good answers worth keeping
  can be filed back into the wiki as new pages. The knowledge base
  grows through use, not just ingestion.
- **Index and log files.** Simple content-oriented indexing plus
  chronological logs help both human and LLM navigation.
- **Human-LLM division of labour.** Humans curate sources and ask
  questions; LLMs handle the bookkeeping — "the summarising,
  cross-referencing, filing, and bookkeeping."
- **Confidence scoring.** Claims are tracked with source citations
  and confidence levels to surface contested facts.

## Referenced precedents

Karpathy's gist mentions several related implementations and
references:

- **Tolkien Gateway** — a fan wiki held up as an example of compiled
  knowledge.
- **qmd** — a markdown search engine with MCP support.
- Other LLM-maintained wiki implementations: SwarmVault, sage-wiki,
  quicky-wiki, llm-context-base, codesight, and others.

## Why it matters for CosmicMind

CosmicMind is one concrete implementation of Karpathy's proposal.
Specifically:

- The **three-layer architecture** maps directly to `raw/` (sources),
  `wiki/` (compiled Markdown), and `wiki/_scope.md` + `CLAUDE.md`
  (schema/configuration).
- The **operations** (ingest, query, lint) correspond to the
  workflows defined in `CLAUDE.md`.
- The **log file** is `wiki/log.md`.
- The **index file** is `wiki/_manifest.json` — but CosmicMind goes
  further by making the manifest rich enough for an LLM to scan
  topology before touching any body text (the Progressive
  Disclosure protocol).

The main addition CosmicMind makes on top of Karpathy's gist is
**Progressive Disclosure for Machines**: a 3-stage loading protocol
(manifest → per-page TOC → body) that lets a maintenance agent
scale past the context window limits that a naïve "read the whole
wiki" approach would hit at even modest size.

## Notable quotations

> "The wiki is a persistent, compounding artefact."

> "The LLM does all the grunt work — the summarising,
> cross-referencing, filing, and bookkeeping."

> "Good answers can be filed back into the wiki as new pages."

---

**Source:** <https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f>
Fetched via WebFetch on 2026-04-08.
