# Wiki operations log

Append-only chronological log of significant wiki operations.
The agent adds entries here after ingest operations; humans may
add entries for manual changes.

## [2026-12-29] maintenance | diagrams

- Five isometric diagrams in `assets/`, drawn by `scripts/diagrams.mjs`.
- Updated: `topics/cosmicmind.md` (picture and table instead of the text
  drawing), `concepts/progressive-disclosure-for-machines.md`,
  `concepts/llm-maintained-wiki.md`, `concepts/session-capture.md`,
  `notes/ingest-workflow.md`.

## [2026-12-29] maintenance | content update and chapters

- Processed: `raw/processed/2026-12-29-karpathy-joins-anthropic.md`,
  `raw/processed/2026-12-29-karpathy-llm-wiki-gist-recheck.md`.
- Rewritten: `entities/andrej-karpathy.md` (at Anthropic since May 2026;
  projects from the comments no longer attributed to the gist; quotes
  verbatim).
- Updated: `entities/claude-code.md` (surfaces, `AGENTS.md`, models without
  version numbers), `entities/astro.md` (Cloudflare, search),
  `concepts/progressive-disclosure-for-machines.md` (Agent Skills use the same
  principle), `notes/getting-started.md` (chapters of the sidebar),
  `topics/cosmicmind.md`, `concepts/manifest-driven-retrieval.md`,
  `concepts/headless-mode.md`, `concepts/llm-maintained-wiki.md`,
  `concepts/scope-file-pattern.md`.
- All summaries shortened; new title and subject in `_scope.md`.

## [2026-12-25] maintenance | trust and first run

Spec: `docs/superpowers/specs/2026-12-25-trust-and-first-run-design.md`.

- New page: `concepts/session-capture.md`.
- Corrected against the code (deleted script names, manifest and TOC format,
  setup, publishing): `notes/getting-started.md`, `notes/manifest-schema.md`,
  `notes/toc-sidecar.md`, `notes/claude-md-anatomy.md`,
  `notes/ingest-workflow.md`, `notes/canonization-protocol.md`,
  `concepts/headless-mode.md`, `concepts/manifest-driven-retrieval.md`,
  `concepts/progressive-disclosure-for-machines.md`, `_scope.md`,
  `entities/astro.md`, `entities/claude-code.md`, `topics/cosmicmind.md`.
- Site mode switched on, Astro 7. Published `concepts/headless-mode.md` and
  `concepts/session-capture.md`; `notes/canonization-protocol.md` stays a draft.
- Source URLs that pointed to files (`./CLAUDE.md`) now point to the
  repository on GitHub, because the site only accepts web addresses.

## [2026-06-11] conventions | adopt ClaudeRPG patterns (Quick Reference, contradictions ledger, hardened lint)

Comparative analysis of the sibling ClaudeRPG project (a markdown-only
LLM gamemaster wiki) surfaced four patterns worth adopting. Spec:
`docs/superpowers/specs/2026-06-11-clauderpg-adoptions-design.md`.

- `CLAUDE.md` updated: new "Page structure" convention (lead paragraph
  + mandatory `## Quick Reference`, 5–10 lines, on entity/concept/topic
  pages), Quick Reference grep-read added as the cheapest Stage 3
  pattern, new Contradictions Ledger section, hardened Lint operation
  (named checks with thresholds, log-based reports, never-auto-change
  list), three new NEVER rules.
- New: `wiki/_contradictions.md` (authored conflict ledger, empty).
- New pages: `notes/canonization-protocol.md` (write-as-you-go design
  note for self-capture subsystem 2).
- Updated (Quick Reference retrofit): `entities/andrej-karpathy.md`,
  `entities/astro.md`, `entities/claude-code.md`,
  `concepts/headless-mode.md`, `concepts/llm-maintained-wiki.md`,
  `concepts/manifest-driven-retrieval.md`,
  `concepts/scope-file-pattern.md` (and
  `concepts/progressive-disclosure-for-machines.md`, which also gained
  a prose section on the new content-bearing middle tier),
  `topics/cosmicmind.md`.

## [2026-04-08] scope-reset | pivot to self-documenting CosmicMind demo wiki

The project owner decided to split CosmicMind into two deployments:

1. **action-movie-wiki** — a new sibling repo (pushed to
   `github.com/holger1411/action-movie-wiki`, private) that carries
   the forked state of CosmicMind-as-of-2026-04-08-afternoon,
   including all 44 published pages about 1980s/90s action cinema.
   That repo is the "playground" for the catalog wiki.
2. **cosmicmind** (this repo) — the clean open-source variant, meant
   to become the publishable template. It needed the action content
   removed and replaced with self-documenting demo content about
   CosmicMind itself.

This entry records the scope-reset that accomplished (2).

### Removed

All subject-matter content purged from this repo:

- `wiki/entities/*.md` — 36 film and person entity pages (the 18
  films, plus directors, actors, producers, crew) deleted.
- `wiki/concepts/*.md` — 7 concept pages deleted (Die Hard formula,
  christmas-movie-debate, cyborg-and-man-machine, one-man-army-cycle,
  buddy-cop-formula, hong-kong-pipeline, vetsploitation).
- `raw/processed/*.md` — all 22 action-cinema source captures
  deleted.

The agent removed its own work deliberately — `action-movie-wiki/`
retains a full copy.

### Replaced — new scope file

`wiki/_scope.md` rewritten from "80s & 90s Action Cinema (catalog)"
to **"CosmicMind — Documentation & Demo Wiki (aggressive)."**

New scope is self-referential: the wiki documents CosmicMind itself
— architecture, lineage, dependencies, workflows, howtos. Explicit
`out_of_scope` rule: no subject-matter content at all. Any
external topic belongs in a derived wiki, not in this meta-wiki.

### Demo content added

13 new pages across the four directory types:

**Entities (3)** — the lineage and stack:

- `entities/andrej-karpathy.md` — the author of the original
  "LLM Wiki" gist that inspired CosmicMind.
- `entities/astro.md` — the web framework used to render the wiki.
- `entities/claude-code.md` — the reference maintaining agent.

**Concepts (4)** — the architectural ideas:

- `concepts/progressive-disclosure-for-machines.md` — the 3-stage
  manifest → TOC → body loading protocol (CosmicMind's main
  contribution on top of Karpathy's gist).
- `concepts/llm-maintained-wiki.md` — the general pattern, with
  the compilation-over-retrieval argument spelled out.
- `concepts/manifest-driven-retrieval.md` — Stage 1 in detail.
- `concepts/scope-file-pattern.md` — why `wiki/_scope.md` is read
  as Stage 0 of every operation.

**Topics (1)** — the project overview:

- `topics/cosmicmind.md` — the self-referential "home page"
  integrating everything above.

**Notes (5)** — howtos and references:

- `notes/getting-started.md` — install, run, replace demo with
  your own content.
- `notes/manifest-schema.md` — field-by-field reference for
  `_manifest.json`.
- `notes/toc-sidecar.md` — format and use of `_toc.json`.
- `notes/claude-md-anatomy.md` — walkthrough of every section of
  `CLAUDE.md`.
- `notes/ingest-workflow.md` — operational walkthrough of the
  five-stage ingest workflow.

### Sources added

One new file in `raw/processed/`:

- `2026-04-08-karpathy-llm-wiki-gist.md` — capture of
  https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f
  via WebFetch. This is the primary upstream source and is cited
  from the Karpathy, topic, and two concept pages.

### Publishing

All 13 new pages auto-published. All pass the five publishing rules
(real content, sources or clearly-documented internal references,
no broken outgoing Markdown links, no sensitive info, in scope per
the new `_scope.md`).

### Not touched

- `CLAUDE.md` — the agent contract is unchanged. It continues to
  work identically because the workflow is scope-agnostic.
- `README.md` — kept the existing CosmicMind README as-is.
- `site/`, `scripts/`, `package.json` — the generator and
  renderer remain unchanged.
- `cosmicmind-plan.md` — the long architectural document is
  untouched; the new wiki pages reference it as the authoritative
  longer read.

### Previous content now lives in

`github.com/holger1411/action-movie-wiki` (private), forked from
this repo's state earlier on the same day.

---

*(Earlier log entries below describe the original bootstrap + the
action-cinema content push that was subsequently forked out. They
are preserved as an append-only record of what the wiki used to
contain, even though that content no longer lives in this repo.)*

## [2026-04-08] ingest | 18-film action cinema research push (Wikipedia)

*(Action content has been forked to `action-movie-wiki/`. This
entry is preserved for historical continuity of this log.)*

User asked the agent to autonomously research 18 named action films,
deposit research into raw/processed/, and create wiki articles. The
agent was given latitude to add additional films and articles as
warranted. 18 films + 11 derived director/actor/producer/crew pages
+ 5 cross-film concept pages were created. All pages auto-published.
Total wiki size grew from 6 to 44 pages. See action-movie-wiki repo
for the full content.

## [2026-04-08] scope | introduce wiki/_scope.md and pivot to 80s/90s action cinema

The user identified a fundamental gap: without an explicit scope, the
agent can't make principled decisions about granularity. Same Die Hard
source material would produce a deep fan-wiki under one scope and a
one-row-per-film catalog under another.

Solution introduced on 2026-04-08: `wiki/_scope.md`, a human-authored
file with YAML frontmatter declaring title, subject, granularity,
default_types, spinoff_rules, in/out of scope, on_out_of_scope policy,
and tag conventions. The agent reads this as **Stage 0** of every
ingest, before the manifest.

- Created: `wiki/_scope.md`
- First scope chosen: "Die Hard Wiki" (focused, aggressive split)
- Pivoted same day to: **"80s & 90s Action Cinema"** (catalog granularity)
- Generator (`scripts/generate-manifest.ts`) extended to read _scope.md
  and inject `site.title`, `site.description`, and full `scope` object
  into the manifest
- `CLAUDE.md` patched: new Stage 0 section, directory listing updated

## [2026-04-08] cleanup | remove bootstrap demo content

Removed the initial Phase 1A bootstrap pages (progressive-disclosure-
for-machines.md, andrej-karpathy.md, astro.md, cosmicmind.md,
draft-on-manifests.md) so the wiki could start real use.

The 2026-04-08 scope-reset above brought several of these pages back
in a new form — the Karpathy, Astro, and CosmicMind pages now exist
again with fresh content matching the current architecture, and the
Progressive Disclosure concept page now includes the 3-stage loading
protocol that did not exist in Phase 1A.

## [2026-04-08] init | bootstrap example pages

- Seeded the wiki with four published pages to verify the Phase 1A
  reader pipeline and one draft to verify the publish filter.
