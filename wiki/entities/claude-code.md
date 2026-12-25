---
title: "Claude Code"
publish: true
type: entity
tags: [tool, llm-agent, workflow, stack]
summary: "Anthropic's CLI coding agent — the LLM implementation that reads CLAUDE.md and actually maintains the wiki day-to-day."
covers:
  - claude-md-contract
  - anthropic-cli
  - tool-use-pattern
  - progressive-disclosure-consumer
  - opus-sonnet-haiku
aliases:
  - "Claude Code CLI"
created: 2026-04-08
updated: 2026-12-25
sources:
  - type: url
    title: "Claude Code"
    url: "https://claude.com/claude-code"
    authors: ["Anthropic"]
    accessed: 2026-04-08
---

**Claude Code** is Anthropic's official CLI coding agent, powered by
the Claude model family. Inside [CosmicMind](../topics/cosmicmind.md)
it plays the role of the **maintaining LLM** — the actor described
abstractly in
[Andrej Karpathy's LLM Wiki gist](./andrej-karpathy.md) and
concretely in `CLAUDE.md`. Claude Code reads the agent contract,
follows the Progressive Disclosure loading protocol, ingests new
sources from `raw/inbox/`, writes pages in `wiki/`, runs
`node cosmicmind.mjs manifest`, and appends log entries. CosmicMind's design does
not strictly require Claude Code specifically — any LLM agent with
comparable tool use and file-access capabilities could execute the
contract — but Claude Code is the reference implementation the
project is developed against.

## Quick Reference

- Anthropic's official CLI coding agent; the **reference maintaining LLM** for CosmicMind.
- Reads `CLAUDE.md` as a normative contract: Progressive Disclosure, ingest workflow, publishing rules.
- Required capabilities: file-level tool use (`Read`/`Edit`/`Write`), command execution (`Bash`), persistent session context.
- Model tiers: Opus for ambiguous ingests and lint passes, Sonnet for routine updates, Haiku for mechanical jobs.
- Not strictly required — any agent with comparable tool use can run the contract after translating the tool vocabulary.

## What Claude Code brings to the contract

Three capabilities that make CosmicMind's workflow possible:

- **File-level tool use.** The agent can read, edit, and create files
  directly via dedicated tools (`Read`, `Edit`, `Write`), not just
  through a terminal.
- **Running commands in place.** `Bash` execution lets the agent run
  `node cosmicmind.mjs manifest`, `git status`, etc. without handing control
  back to a human.
- **Persistent session context.** The session carries enough state
  across many tool calls that a multi-stage workflow (manifest scan
  → TOC consult → body read → edit → regenerate → commit) can run
  without losing its place.

The combination is what turns a "chat with an LLM about a project"
into a "project an LLM actually works on."

## How it consumes `CLAUDE.md`

At session start, Claude Code loads `CLAUDE.md` from the project
root as normative instructions. The file defines:

- The directory structure and role of each folder.
- The 3-stage [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md)
  loading protocol.
- The [ingest workflow](../notes/ingest-workflow.md) in five
  numbered stages.
- The publishing rules (when `publish: false` → `true` is allowed).
- The frontmatter and tag conventions.
- Things the agent should never do (modify `raw/processed/`,
  hand-edit generated JSON, bypass the scope file, etc.).

Crucially, `CLAUDE.md` is written for Claude Code's tool vocabulary
(`Read`, `Edit`, `Grep`, `Bash`, `WebFetch`, `Write`). Porting the
contract to a different agent means either mapping those tool names
or rewriting the contract — the concepts transfer, but the verbs
need adjusting.

## Model tier

Claude Code can run on any model in the Claude family. For
CosmicMind maintenance, the relevant trade-off is:

| Model | When it's the right choice |
|---|---|
| **Opus** | Ingesting ambiguous sources, writing new concept pages, deciding spinoff boundaries, lint/audit passes |
| **Sonnet** | Routine ingests, well-defined page updates, backlink fixes |
| **Haiku** | Mechanical jobs (tag renames, link rewrites, manifest regenerations) |

The 1M-token context window available on Opus and Sonnet 4.6 is
relevant for CosmicMind specifically: it means the whole `wiki/`
directory usually fits in context even for medium-sized wikis,
reducing the pressure on Progressive Disclosure — though the
protocol remains the correct discipline at scale.

## Not strictly required

CosmicMind's design is **agent-neutral at the contract level**. The
folder layout, manifest schema, Progressive Disclosure protocol,
and publishing rules are all described in language that does not
assume Claude Code. If you want to maintain a CosmicMind wiki with
a different agent (Cursor, Aider, a custom OpenAI-based CLI), you
can — but you will need to:

1. Rewrite or translate `CLAUDE.md` to that agent's tool vocabulary.
2. Make sure the agent has file-level tool use comparable to
   `Read`/`Edit`/`Write`.
3. Give it a way to run `node cosmicmind.mjs manifest`.

Everything else transfers unchanged.

## Connections

- The contract Claude Code reads is [`CLAUDE.md`](../notes/claude-md-anatomy.md).
- Its role in the workflow is framed by the
  [LLM-maintained wiki](../concepts/llm-maintained-wiki.md) pattern
  and the [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md)
  loading protocol.
- It is the day-to-day implementation of the abstract "maintaining
  LLM" described in [Karpathy's gist](./andrej-karpathy.md).
