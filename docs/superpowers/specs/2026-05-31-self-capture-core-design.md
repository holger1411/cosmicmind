# CosmicMind: Self-Capture Core — Design

**Date:** 2026-05-31
**Status:** Approved (brainstorming complete, ready for implementation plan)

## Problem

Today a CosmicMind wiki only grows when a human drops a source into
`raw/inbox/` and an agent ingests it. The project owner wants the wiki to
become a **self-maintaining project/product context memory**: when
something new about the project is learned during a working session, it
should be captured into the wiki automatically — so knowledge persists
across sessions for teammates and for the LLM, instead of being lost to
context compaction.

This spec covers the **capture core** only: a single, manually-runnable
command that takes a session transcript and autonomously turns confirmed
project knowledge into wiki pages, safely. The autonomous wiring (the
PreCompact hook, host installation, recursion guards, subtree-scoped
contract) is a **separate second subsystem**, designed and built after
this one. The seam between them is exactly the command this spec defines.

## Decisions made during brainstorming

| # | Decision |
|---|---|
| Trigger (overall feature) | PreCompact hook — but that is subsystem 2. This spec is the command the hook will call. |
| Mechanism | Fully autonomous: spawn a headless `claude -p` that writes directly. |
| Provenance | Entries placed at their logical location, marked with `captured: auto` frontmatter so they are auditable/prunable. |
| Reach | Portable capability (this spec stays host-agnostic; install mechanics are subsystem 2). |
| Sensitivity | Conservative: explicit don't-capture contract rules **plus** a deterministic secret pre-filter before the LLM sees the transcript. |
| Git | Working-tree only — no stage, no commit. A notice surfaces the change. |
| Internal architecture | **Approach C** — the agent authors pages per a contract; the wrapper enforces deterministic output guards (secret re-scan, human-content protection, provenance stamping). |
| Scope split | Capture core first (this spec); autonomous wiring second. Seam = `cosmicmind capture --transcript <path>`. |

## Architecture

`cosmicmind capture --transcript <path> [--dry-run]` is a new CLI
subcommand implemented in `scripts/lib/capture.ts`. Deterministic,
safety-critical mechanics live in JS; judgment lives in a headless
`claude -p` agent run; deterministic guards wrap the agent's output.

The headless agent invocation is **injectable** (`runAgent`) so the
deterministic pipeline is unit-testable without invoking a real model.

### Pipeline (one capture run)

1. **Load:** config (mode), `_scope.md`, manifest.
2. **Read transcript:** parse the Claude Code transcript JSONL → the
   conversational text (user + assistant turns), dropping tool noise.
3. **Input secret pre-filter (deterministic):** run `redact()` over the
   transcript → a redacted transcript. Secrets never reach the LLM.
4. **Snapshot:** capture the current state of the `wiki/` directory
   (file list + full file contents) to diff against afterward.
5. **Agent run:** spawn `claude -p` with the capture contract + redacted
   transcript + scope/manifest. The agent extracts confirmed, in-scope
   project knowledge, dedups against the manifest, and writes pages with
   its normal file tools. The spawned process has `COSMICMIND_CAPTURE=1`
   set (forward-compat for subsystem 2's recursion guard).
6. **Diff:** compare `wiki/` against the snapshot → new + modified files.
7. **Output guards (deterministic):** containment → human-content
   protection → secret re-scan → provenance stamping (see Output Guards).
8. **Manifest + check:** regenerate sidecars in-process
   (`collectPages`/`buildSidecars`/`writeSidecars`); run `check`
   (non-blocking).
9. **Notice:** summary to stdout + an append-only entry in `wiki/log.md`.
   **No git.** `--dry-run` stops before any write and reports what would
   happen.

## The deterministic secret filter (two-layer defense)

Module `scripts/lib/secret-filter.ts` — purely deterministic (no LLM),
the most safety-critical unit. Used at two points.

- `redact(text) → { text, hits[] }` — replaces each match with
  `[REDACTED:<type>]`. Used on the **input** transcript (step 3).
- `scan(text) → hits[]` — detection only. Used on the **output** files
  (step 7); a single hit aborts the run.

Pattern set (one central list of `{ name, re, replacement }`,
conservative — over-redact rather than under):

| Category | Examples |
|---|---|
| Prefixed provider keys | `sk-…`, `AKIA[0-9A-Z]{16}` (AWS), `ghp_/gho_/github_pat_…`, `xox[baprs]-…` (Slack), `AIza…` (Google) |
| Private-key blocks | `-----BEGIN … PRIVATE KEY-----` … `END` |
| Bearer / JWT | `Bearer\s+\S+`, `eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.…` |
| Connection strings | `postgres://user:pass@…`, `mongodb+srv://…`, `redis://…@…` |
| `.env`-like assignments | lines `^[A-Z][A-Z0-9_]{3,}=\S{8,}` whose key contains `SECRET/TOKEN/KEY/PASSWORD/PRIVATE` |
| Generic high-entropy (optional) | long base64/hex sequences (≥ 32 chars); heuristic, toggle-able, false-positive-prone |

Design choices:
- **Asymmetric strictness:** the input filter may over-redact (the agent
  just loses a few tokens); the output scan is the hard boundary — any
  suspicion aborts.
- **PII handled by the contract, not the regex filter:** emails/names are
  not blanket-redacted (too destructive of legitimate knowledge); the
  deterministic filter targets machine-recognizable secrets.
- **Central, extensible, testable:** one pattern list so each rule is
  covered by a test; a clean text yields zero hits (false-positive guard).

## The capture contract & provenance

`capture-contract.md` at the unit root is read at runtime and passed to
`claude -p`; `capture.ts` carries a **built-in default contract** used
when the file is absent, so the feature works out of the box but stays
per-instance overridable. Contract contents:

- **Role & input:** autonomous capture agent; input is a *redacted*
  transcript; extract confirmed, stable project knowledge that belongs in
  this wiki per `_scope.md`.
- **Progressive Disclosure:** read Stage 0 scope + Stage 1 manifest to
  know scope and dedup against existing pages.
- **Capture ONLY:** architecture decisions, conventions, the *why* behind
  decisions, confirmed domain facts, stable gotchas.
- **NEVER capture:** secrets/credentials/PII (even if redaction left
  remnants), speculation, half-formed/unresolved ideas, transient task
  chatter, anything out of scope. When in doubt, do not capture.
- **Where:** if a dedup target exists → append below the sentinel (see
  below); else create a new page at the right type/location per the
  scope's `default_types`/`spinoff_rules`.
- **Mode-aware:** in `headless`, `publish` is inert.

### Human-content protection — the sentinel rule

So the autonomous agent never rewrites human prose, an enforceable rule:
on an **existing** page the agent may only append below a sentinel marker:

```markdown
<!-- cosmicmind:captured -->
### Captured 2026-05-31 (session a1b2c3)
- <confirmed fact> …
```

Everything **above** the sentinel is off-limits. Output Guard 1 compares
the above-sentinel region byte-for-byte against the snapshot; any change
there aborts. New pages are fully auto-captured; existing pages mix human
(above) and auto (below, dated/marked).

### Provenance frontmatter

For **new** pages the wrapper **deterministically stamps** the frontmatter
(not left to the agent, so values are guaranteed correct):

```yaml
captured: auto                     # the audit marker
captured_at: 2026-05-31T14:03:00Z  # wrapper timestamp
captured_from: a1b2c3              # session id, from the transcript filename
capture_confidence: high           # high|medium — agent-proposed, default medium
```

`captured: auto` is the single marker by which a later audit (subsystem 2
/ a human) can list, confirm (remove the flag), or delete autonomous
pages.

### Scope extension

The contract references an optional `_scope.md` block `capture_rules`
(what to capture / what never), so each wiki instance can tune capture
policy; falls back to conservative defaults when unset.

## Output guards & failure handling

From the `wiki/`-vs-snapshot diff (step 6): new + modified files. Guards
run in order; the first to fire aborts.

**Guard 0 — containment.** The agent must only create/modify files under
`wiki/`. The snapshot records the unit's content paths outside `wiki/`
(the unit root listing + `raw/`, excluding `site/`, `node_modules`,
`.git`, and the generated `cosmicmind.mjs`/sidecars). If any file outside
`wiki/` was created or modified, abort: delete agent-created stray files
and report. This deterministically prevents a secret (or any output) from
landing in an unscanned location, since Guards 1–2 only inspect `wiki/`.

**Guard 1 — human-content protection (sentinel check).** For each
*modified existing* file: compare the region above the
`<!-- cosmicmind:captured -->` sentinel byte-for-byte against the
snapshot. Any change above → abort. If the file had no sentinel before,
the entire prior content must be unchanged above the newly inserted
sentinel.

**Guard 2 — secret re-scan.** `scan()` over each new/modified file's
content. Any hit → abort (the hard boundary).

**Guard 3 — provenance stamp (apply deterministically, not just check).**
For each *new* page: parse frontmatter (gray-matter) and set
`captured/captured_at/captured_from/capture_confidence`. A new file
lacking required frontmatter (`title`/`type`) entirely → abort (broken
page).

**Abort = full rollback:**
- New files the agent created → deleted.
- Modified files → restored from snapshot content.
- `wiki/` ends byte-identical to its pre-run state. No secret or partial
  result ever remains.
- A quarantine notice (reason + affected files + which guard) → stdout +
  `wiki/log.md`; exit code ≠ 0.

Because we snapshot **file contents** (not just hashes) and never touch
git, rollback is independent of the user's git state — it works mid-way
through their uncommitted work.

**Success path (all guards pass):**
1. Regenerate the manifest (sidecars reflect new pages).
2. Run `check` (mode-aware); its result is included in the notice but is
   **non-blocking** (broken links in a freshly captured page are reported,
   not rolled back — consistent with `add-site`).
3. Success notice: counts of new/appended pages, their ids, confidence,
   any `check` warnings → stdout + a `wiki/log.md` entry:
   ```
   ## [2026-05-31] capture | session a1b2c3
   - New: concepts/foo.md, entities/bar.md
   - Appended: notes/baz.md
   - check: 0 issues
   ```

**Other failure modes (all non-fatal, cleanly reported):**
- `claude` binary missing / agent run fails / timeout → no writes, notice
  "capture skipped: <reason>", exit ≠ 0, `wiki/` untouched.
- Agent captures nothing → "nothing captured", exit 0, no noise.
- Empty/unreadable transcript → skipped.

## File structure

New files (small, focused, matching the existing `scripts/lib/` pattern):

- `scripts/lib/secret-filter.ts` — `redact()` + `scan()` over a central
  pattern list. Pure, no I/O.
- `scripts/lib/transcript.ts` — parse the Claude Code transcript JSONL →
  conversational plain text. Small, isolated.
- `scripts/lib/capture.ts` — orchestration (pipeline + guards). Exports
  `capture(config, opts)` with an injectable `runAgent` (default spawns
  `claude -p`; tests inject a fake).
- `scripts/cli.ts` — new `capture` subcommand (`--transcript`,
  `--dry-run`), wiring `loadConfig` + `capture()`.
- `capture-contract.md` — the agent contract at the unit root, read at
  runtime, with a built-in default in `capture.ts` as fallback.

Reuse: `capture.ts` uses existing `loadConfig`, `collectPages` /
`buildSidecars` / `writeSidecars` (manifest in-process, not via shell),
and `check`. No duplication.

### The `runAgent` seam

`runAgent({ contract, transcript, wikiDir, env }) → Promise<void>`. In
production it spawns `claude -p` with `COSMICMIND_CAPTURE=1` set; in tests
a fake writes specific files to simulate agent behavior.

## Testing (`node --test`, fakes instead of a real `claude`)

- `secret-filter.test.mjs` — one fake secret per category → `redact`
  replaces, `scan` detects; a clean text → zero hits (false-positive
  guard).
- `transcript.test.mjs` — a JSONL fixture → expected plain text; tool
  noise filtered.
- `capture.test.mjs` — the guards end-to-end with an injected fake agent:
  - **Clean run:** fake creates a new page + appends below the sentinel of
    an existing page → provenance stamped, sentinel guard passes, manifest
    regenerated, `log.md` appended, exit 0.
  - **Secret in output:** fake writes a page containing a fake AWS key →
    Guard 2 aborts, file deleted, `wiki/` byte-restored, quarantine notice,
    exit ≠ 0.
  - **Human-prose violation:** fake changes content *above* the sentinel
    of an existing page → Guard 1 aborts + restore.
  - **Containment violation:** fake writes a file outside `wiki/` →
    Guard 0 aborts, stray file removed, `wiki/` untouched.
  - **Agent failure/timeout:** fake throws → skipped, `wiki/` untouched.
  - **`--dry-run`:** nothing written.
- Fixtures: a transcript JSONL with an embedded fake secret (tests the
  input pre-filter end-to-end), a small wiki fixture.

The real `claude -p` invocation is verified manually/integration and
documented, not unit-tested (injected in tests).

## Out of scope (YAGNI / later subsystems)

- The PreCompact hook, `install-capture`/`uninstall-capture`, recursion
  guard, subtree-scoped `CLAUDE.md` → **subsystem 2**.
- The audit listing (`check --captured` / listing pages with
  `captured: auto`) → later addition; the provenance frontmatter is
  written now, so the data already exists for it.
- Intelligent merging of captured facts into existing human prose (beyond
  append-below-sentinel).

## Residual risks (documented, accepted for this subsystem)

- **No sandbox around the agent.** Containment (Guard 0) detects writes
  under the unit (configDir) and below; an agent writing to an absolute
  path *outside* the repo (e.g. `/tmp`, `~/.ssh`) is not caught by the
  snapshot approach. The contract forbids it ("write ONLY inside `wiki/`"),
  but it is not deterministically enforced. A real OS sandbox is a
  subsystem-2 concern.
- **Tool-only knowledge is dropped.** The transcript parser keeps only
  user/assistant text turns; a fact that appeared solely inside a tool
  result is not seen by the capture agent. This is safe (dropped ≠ leaked)
  and usually desirable (tool output is noisy), but it means some signal is
  invisible to capture by design.
- **The real `claude -p` spawn is not unit-tested** (the `runAgent` seam is
  injected with fakes in tests). It is de-risked by a 5-minute timeout,
  non-zero-exit/spawn-error rejection → rollback, and a documented manual
  integration check. Tuning its CLI flags is expected on first real use.

## Open questions

None — all resolved during brainstorming.
