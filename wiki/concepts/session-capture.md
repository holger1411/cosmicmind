---
title: "Session Capture"
publish: true
type: concept
tags: [workflow, llm-agent, authoring]
summary: "Turn a finished agent session into draft pages. Nothing becomes public until a person has read it."
covers: [staging-copy, secret-redaction, provenance, review-flow, capture-marker]
aliases: ["Self-capture", "cosmicmind capture"]
created: 2026-12-25
updated: 2026-12-29
sources:
  - type: local
    title: "Self-capture core design"
    local_id: "docs/superpowers/specs/2026-05-31-self-capture-core-design.md"
    accessed: 2026-12-25
  - type: local
    title: "Trust and first run design"
    local_id: "docs/superpowers/specs/2026-12-25-trust-and-first-run-design.md"
    accessed: 2026-12-25
---

**Session capture** turns a finished [Claude Code](../entities/claude-code.md)
session into wiki pages, so that decisions made in a conversation are not lost
with it. It is the second way knowledge enters the wiki, next to the
[ingest workflow](../notes/ingest-workflow.md). A separate agent reads the
transcript and proposes pages; deterministic code decides what of that reaches
the wiki.

## Quick Reference

- Run by hand: `node cosmicmind.mjs capture --transcript <file.jsonl>`; `--dry-run` shows what would be sent.
- Claude Code keeps transcripts in `~/.claude/projects/<project>/<session>.jsonl`.
- The agent works in a temporary copy with file tools only: no shell, no network, no access to the real wiki.
- Accepted: new Markdown pages, and text added at the end of existing pages. Everything else is discarded and reported.
- Known secret formats are redacted before the agent sees the transcript and again in what it writes.
- New pages get `captured: auto` and `publish: false`; additions stand below `<!-- cosmicmind:captured -->`.
- Approve by deleting those marks. Until then `check` lists the page and the website does not show the text.
- A transcript is captured once; `--force` repeats it.

## The way into the wiki

![Six steps. The transcript of a session, known secrets redacted, the agent working in a temporary copy, a check that lets only additions through, a draft that is not public yet, and your approval after reading it.](../assets/session-capture.svg)

## Why a copy

An agent that writes for minutes in a live folder can delete or overwrite
things, and cleaning up after it cannot tell its changes from yours. In a copy,
neither problem exists: the wiki only ever receives additions that passed the
checks, and what you edit in the meantime stays.

## Why review

A transcript is untrusted text. It can contain a pasted web page with
instructions, a half-finished idea that sounds like a decision, or a secret in
a format no pattern knows. Redaction and isolation lower the risk; reading the
page is what settles it. That is also why capture is not run by a hook, a
question the [canonization protocol](../notes/canonization-protocol.md) note
leaves open.
