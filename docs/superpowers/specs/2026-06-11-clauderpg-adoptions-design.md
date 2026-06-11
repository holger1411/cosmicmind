# ClaudeRPG Adoptions — Design

**Date:** 2026-06-11
**Status:** approved
**Origin:** Comparative analysis of `~/Documents/claude/ClaudeRPG` (a
markdown-only, zero-tooling LLM gamemaster wiki) against CosmicMind.
Four patterns from ClaudeRPG are adopted; everything else (wikilinks,
hand-maintained indexes) was evaluated and rejected as a regression.

## Goals

Adopt four proven patterns from ClaudeRPG into CosmicMind without
touching any code: markdown, conventions, and the agent contract only.
The working tree's uncommitted capture changes are left alone.

## 1. Quick Reference convention

Every `entity`, `concept`, and `topic` page carries a
`## Quick Reference` section directly after the lead paragraph:
5–10 bullet lines that suffice for routine queries without a full
body read. `notes/` pages are exempt (the scope file deliberately
keeps them ceremony-free).

This adds a content-bearing middle tier to Progressive Disclosure:

- Tier 1: manifest `summary` (one sentence)
- **Tier 2.5: Quick Reference via `Grep "^## Quick Reference" <file> -A 12`**
  — often replaces the body read entirely
- Tier 3: full body

Unlike `_toc.json` (which only describes structure), Quick Reference
carries content. The two complement each other: TOC decides *what to
read*, Quick Reference often makes reading unnecessary.

Rollout: convention documented in `CLAUDE.md`; all 9 existing
entity/concept/topic pages retrofitted (3 entities, 5 concepts,
1 topic), `updated:` bumped, `npm run manifest` regenerated.
`concepts/progressive-disclosure-for-machines.md` additionally gains
prose documenting the new tier (self-referential docs wiki).

## 2. Contradictions ledger

New authored file `wiki/_contradictions.md` (underscore prefix =
skipped by the manifest walker, same class as `_scope.md`). Entry
format: title, pages involved, conflicting claims, status
(`open`/`resolved`), resolution.

Rule added to `CLAUDE.md`: when a new source contradicts existing
wiki content (or two pages contradict each other), the agent never
silently overwrites — it records the conflict in the ledger and
surfaces it in ingest Stage 3. Resolving an entry requires a user
decision. Added to the NEVER list.

## 3. Hardened lint

The Lint operation in `CLAUDE.md` gets:

- Named checks with concrete thresholds, including: missing or
  oversized (>10 lines) Quick Reference; `updated` older than 90 days
  on pages with incoming links; orphan pages; tag near-duplicates;
  open ledger entries older than 30 days; (site mode only) published
  pages linking to drafts / missing sources.
- Report convention: findings appended to `wiki/log.md` as a
  `## [YYYY-MM-DD] lint` entry — no separate report files.
- A "never changed automatically" guardrail list: ledger resolutions,
  `log.md` entries, `raw/processed/`, `_scope.md`, `sources` arrays.

No code changes; `npm run check` stays as-is.

## 4. Canonization blueprint for self-capture (subsystem 2)

New page `wiki/notes/canonization-protocol.md` documenting the
write-as-you-go pattern proven in ClaudeRPG, as the design basis for
the PreCompact capture hook: canonize immediately, append-only session
log, lint cleans up afterwards, contradictions go to the ledger
instead of being overwritten. Memory file
`project_cosmicmind_self_capture.md` updated with a pointer.

## Verification

`npm run manifest` and `npm run check` pass; Quick Reference sections
grep-extractable on all retrofitted pages; `wiki/log.md` entry written.
