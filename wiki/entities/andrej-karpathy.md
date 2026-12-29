---
title: "Andrej Karpathy"
publish: true
type: entity
tags: [influence, llm-agent, prior-art]
summary: "AI researcher and OpenAI co-founder, at Anthropic since May 2026. His gist 'LLM Wiki' is the idea CosmicMind implements."
covers:
  - llm-wiki-gist
  - three-layer-architecture
  - compilation-over-retrieval
  - persistent-compounding-artefact
  - human-llm-division-of-labor
  - anthropic-pretraining
  - eureka-labs
  - community-implementations
aliases:
  - "Karpathy"
created: 2026-04-08
updated: 2026-12-29
sources:
  - type: url
    title: "LLM Wiki (GitHub Gist)"
    url: "https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f"
    authors: ["Andrej Karpathy"]
    year: 2026
    accessed: 2026-12-29
    local_id: "raw/processed/2026-12-29-karpathy-llm-wiki-gist-recheck.md"
  - type: url
    title: "OpenAI co-founder Andrej Karpathy joins Anthropic's pre-training team"
    url: "https://techcrunch.com/2026/05/19/openai-co-founder-andrej-karpathy-joins-anthropics-pre-training-team/"
    authors: ["TechCrunch"]
    year: 2026
    accessed: 2026-12-29
    local_id: "raw/processed/2026-12-29-karpathy-joins-anthropic.md"
---

**Andrej Karpathy** is an AI researcher who co-founded OpenAI, led AI at Tesla,
and joined Anthropic in May 2026. On 4 April 2026 he published the gist
**"LLM Wiki"**, the idea that [CosmicMind](../topics/cosmicmind.md) implements:
instead of searching raw documents for every question, an LLM builds and
maintains a [persistent wiki](../concepts/llm-maintained-wiki.md) of Markdown
files that gets richer with every source and every question.

## Quick Reference

- At **Anthropic** since May 2026, in the pre-training team.
- Before: co-founder of OpenAI, head of AI at Tesla (until 2022), OpenAI again, then his education startup Eureka Labs (2024).
- Author of the gist **"LLM Wiki"** (4 April 2026), written before he joined Anthropic.
- Core claim: *compile* knowledge into a wiki once and keep it current, instead of retrieving it again for every question.
- Three layers: raw sources, the wiki, the schema. Three operations: **ingest**, **query**, **lint**.
- Division of labour: people choose sources and ask questions; the LLM does the bookkeeping.
- He has no part in CosmicMind; the project builds on his published idea.

## Career

| When | What |
|---|---|
| Until 2017 | Co-founder of OpenAI; deep learning and computer vision |
| 2017 to 2022 | Tesla, leading Autopilot and Full Self-Driving |
| 2023 to 2024 | OpenAI again |
| 2024 | Founded Eureka Labs, AI assistants for education |
| Since May 2026 | Anthropic, pre-training |

At Anthropic he is starting a team that uses Claude to speed up pre-training
research. He has said that he plans to return to his work on education "in
time".

## The LLM Wiki gist

The gist describes an idea, not a program. It is meant to be pasted into a
coding agent, which then works out the details with you. It has three layers:

1. **Raw sources**, which nobody changes.
2. **The wiki**, Markdown that the LLM writes.
3. **The schema**, a file such as `CLAUDE.md` or `AGENTS.md` that tells the
   LLM how the wiki is structured and how to work on it.

And three operations. *Ingest* folds a new source into the existing pages.
*Query* answers from the wiki, and good answers are filed as new pages. *Lint*
looks for contradictions, stale claims and orphaned pages.

> The wiki is a persistent, compounding artifact.
>
> Andrej Karpathy, *LLM Wiki*

## From the gist to CosmicMind

| In the gist | In CosmicMind |
|---|---|
| Raw sources | `raw/inbox/` and `raw/processed/` |
| The wiki | `wiki/` |
| The schema | `CLAUDE.md` for the rules, `wiki/_scope.md` for the subject |
| `index.md`, one line per page | `wiki/_manifest.json`, generated, with more signals per page |
| `log.md` | `wiki/log.md` |
| Ingest | The [ingest workflow](../notes/ingest-workflow.md) |
| Query | [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md) |
| Lint | `node cosmicmind.mjs check`, plus the agent's judgement |

By the gist's own account, reading the index first works well up to about 100
sources and hundreds of pages; beyond that it suggests proper search. That is
the gap Progressive Disclosure addresses: it adds a stage between the index and
the page, so that an agent can pick a section without loading the whole text.

## Other implementations

The gist started a wave of projects. Several authors presented theirs in the
comments below it within the first days, among them **sage-wiki**, **Quicky
Wiki**, **SwarmVault** and **llm-context-base**. The gist itself names only
**qmd**, a local search engine for Markdown files.

## Connections

- The pattern as such: [the LLM-maintained wiki](../concepts/llm-maintained-wiki.md).
- The agent CosmicMind is developed with, made by Karpathy's current employer:
  [Claude Code](./claude-code.md).
- Our readings of the sources are in `raw/processed/`.
