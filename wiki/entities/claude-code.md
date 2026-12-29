---
title: "Claude Code"
publish: true
type: entity
tags: [tool, llm-agent, workflow, stack]
summary: "Anthropic's coding agent, and the one CosmicMind is developed with."
covers:
  - claude-md-contract
  - agents-md
  - tool-use-pattern
  - progressive-disclosure-consumer
  - model-choice
aliases:
  - "Claude Code CLI"
created: 2026-04-08
updated: 2026-12-29
sources:
  - type: url
    title: "Claude Code"
    url: "https://claude.com/claude-code"
    authors: ["Anthropic"]
    accessed: 2026-04-08
  - type: url
    title: "How Claude remembers your project"
    url: "https://code.claude.com/docs/en/memory"
    authors: ["Anthropic"]
    accessed: 2026-12-29
  - type: url
    title: "Model configuration"
    url: "https://code.claude.com/docs/en/model-config"
    authors: ["Anthropic"]
    accessed: 2026-12-29
---

**Claude Code** is Anthropic's coding agent. It runs in the terminal, in
IDEs, as a desktop app and on the web. Inside [CosmicMind](../topics/cosmicmind.md)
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

- Anthropic's coding agent (terminal, IDE, desktop, web); the **reference maintaining agent** for CosmicMind.
- Reads `CLAUDE.md` as a normative contract: Progressive Disclosure, ingest workflow, publishing rules.
- Required capabilities: file-level tool use (`Read`/`Edit`/`Write`), command execution (`Bash`), persistent session context.
- Model choice: a larger model for ambiguous ingests and lint passes, a smaller one for routine and mechanical work.
- Not strictly required: any agent with comparable tools can run the contract. Many read `AGENTS.md`; link it to `CLAUDE.md`.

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

At session start, Claude Code loads `CLAUDE.md` from the working directory
and the folders above it as instructions. A `CLAUDE.md` in a subfolder is
loaded once the agent works on a file there. That is what makes an embedded
`docs-wiki/` work: its contract applies when the agent opens the wiki. The
file defines:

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

## Which model

The names and versions change faster than this page; the
[model documentation](https://code.claude.com/docs/en/model-config) lists the
current ones. What stays is the kind of work:

| Work on the wiki | Model |
|---|---|
| Ambiguous sources, new concept pages, spinoff decisions, lint passes | A large one, such as Opus |
| Routine ingests, clear page updates | A medium one, such as Sonnet |
| Renaming tags, fixing links | A small one, such as Haiku |

Current models have a context window of 1 million tokens, so a medium-sized
wiki would fit in it whole. [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md)
still pays off: every token read costs time and money on each request, and an
agent that has read only what matters has less to confuse it.

## Not strictly required

The folder layout, the sidecars and the CLI do not depend on Claude Code. To
use another agent, it needs to:

1. **Find the contract.** Codex and many others read `AGENTS.md` instead of
   `CLAUDE.md`. In the wiki's folder, `ln -s CLAUDE.md AGENTS.md` serves both.
   Claude Code reads `AGENTS.md` too, if there is no `CLAUDE.md`.
2. **Read and edit files** in a way comparable to `Read`, `Edit` and `Write`.
3. **Run commands**, for `node cosmicmind.mjs`.

[Session capture](../concepts/session-capture.md) is the exception: it calls
`claude` and reads Claude Code's transcripts.

## Connections

- The contract Claude Code reads is [`CLAUDE.md`](../notes/claude-md-anatomy.md).
- Its role in the workflow is framed by the
  [LLM-maintained wiki](../concepts/llm-maintained-wiki.md) pattern
  and the [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md)
  loading protocol.
- It is the day-to-day implementation of the abstract "maintaining
  LLM" described in [Karpathy's gist](./andrej-karpathy.md).
