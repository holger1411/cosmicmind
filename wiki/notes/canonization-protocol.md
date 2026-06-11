---
title: "Canonization Protocol (design note for self-capture)"
publish: false
type: note
tags: [workflow, llm-agent, authoring]
summary: "Write-as-you-go pattern for the self-capture subsystem: canonize new knowledge immediately, log append-only, let lint clean up, park conflicts in the ledger."
covers: [immediate-canonization, write-as-you-go, capture-hook, session-log, lint-cleanup]
created: 2026-06-11
updated: 2026-06-11
sources:
  - type: local
    title: "ClaudeRPG — GM schema & protocol (sibling project)"
    local_id: "~/Documents/claude/ClaudeRPG/CLAUDE.md"
    accessed: 2026-06-11
---

**Canonization** is the write-as-you-go discipline this note proposes
as the design basis for self-capture subsystem 2 (the PreCompact
capture hook): the moment a durable fact, decision, or entity is
established in a session, it is written into the wiki — not batched
"for later." The pattern is proven in a sibling project (a
markdown-only LLM gamemaster wiki, where a GM agent canonizes every
new NPC, location, and rule the instant it appears in narration) and
maps cleanly onto CosmicMind's existing machinery.

## The pattern

1. **Canonize immediately.** When a session establishes something
   durable, check the manifest for an existing page; update it or
   create a new one with full frontmatter, right then.
2. **Log append-only.** Each capture appends to `wiki/log.md` (and,
   for session capture, to the `raw/processed/` snapshot the capture
   core already writes). Logs are never rewritten.
3. **Never overwrite on conflict.** If new information contradicts
   existing canon, the conflict goes into `wiki/_contradictions.md`
   and is surfaced to the user — the page is not silently changed.
4. **Lint cleans up afterwards.** Immediate writes are allowed to be
   imperfect; the hardened lint pass (missing Quick Reference,
   orphans, tag chaos, open contradictions) is the scheduled
   correction loop, not a blocker at write time.

## Why this fits the capture hook

- The hook fires at compaction time — there is no "later" within the
  session, so write-as-you-go is not just a style choice but the only
  reliable moment to externalize knowledge.
- The capture core (`cosmicmind capture`, shipped 2026-05-31) already
  provides the deterministic safety guards and the `raw/processed/`
  snapshot; canonization is the wiki-side half of the loop.
- Imperfect-but-immediate plus scheduled lint beats perfect-but-never:
  knowledge that survives compaction in a slightly rough page can be
  refined; knowledge that wasn't written is gone.

## Open questions for subsystem 2

- How much of the proposal step (ingest Stage 3) can a hook-triggered
  capture skip? The contradictions ledger covers the risky case
  (conflicts), which suggests routine non-conflicting updates could
  be autonomous.
- Should hook-driven captures mark their pages (e.g. a `covers` value
  or tag) so a human can review automated writes separately?
