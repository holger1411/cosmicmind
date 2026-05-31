# CosmicMind: Headless Mode — Design

**Date:** 2026-05-31
**Status:** Approved (brainstorming complete, ready for implementation plan)

## Problem

CosmicMind today is framed and wired as an Astro-rendered web wiki. The
LLM-maintained content layer (`wiki/`, `raw/`, the manifest generator,
the `CLAUDE.md` agent contract) is conceptually the core, but the project
presents the website as inseparable from it.

We want CosmicMind to run in **two modes**:

1. **Headless** — the wiki is maintained exactly as today (inbox →
   processed sources, cross-referencing Markdown pages, generated
   sidecars) but with **no delivery layer**. Used as an internal
   documentation tool, embedded as a subfolder inside a foreign code
   repository. No website, no Astro install footprint.
2. **Site** — the optional Astro delivery layer is added on top when the
   content needs to be published as a public docs/wiki website.

The intended progression: start an OSS project, embed the CosmicMind
wiki structure as a subfolder and use it during development; later, when
the project is published and needs a public docs site, activate the
Astro layer additionally.

## Key facts about the current codebase

- The manifest generator (`scripts/generate-manifest.ts`) depends only
  on `gray-matter` + `github-slugger` — **no Astro**. Astro lives
  entirely in `site/`. The decoupling is already mostly structural.
- Coupling that blocks pure-headless today is **conceptual** (README and
  `CLAUDE.md` tell the Astro story as the core) and in the **npm scripts**
  (`dev`/`build`/`install:all` always pull in the Astro layer).
- The generator resolves paths from the repo root via `import.meta.url`
  (`new URL('..', import.meta.url)` → parent of `scripts/`). This hard
  coupling to repo-root is what prevents embedding as a subfolder.
- The repo currently has **no tests**.

## Decisions made during brainstorming

| # | Decision |
|---|---|
| Distribution | **Not** an npm package. Self-contained, copy/embed model. `site/` always present, ignored when headless. |
| Mode switch | **Explicit**, read by both tooling and agent. |
| Project relationship | Wiki is embedded as a **subfolder in a foreign repo**; must coexist with the host `package.json` without collision. |
| Generator strategy | **Zero runtime dependencies via a bundled committed artifact** (B2), not a hand-rolled YAML/slug parser (B1). |
| CLI | Build all three subcommands now: `manifest`, `add-site`, `check`. |
| Mode semantics | `publish`/auto-publish ceremony applies only in `site` mode; sidecars + Progressive Disclosure are mode-independent. |
| Astro activation | `add-site` bulk-sets all pages to `publish: true` (publishing is the explicit intent of switching). Health-check **warns, never blocks**. No `disable-site`. |
| Test runner | `node --test` (built-in, zero-dep). |
| Repo default mode | **`headless`** — a fresh clone starts headless; the Astro renderer is a deliberate opt-in. |

## Architecture

### The relocatable unit

CosmicMind becomes a *relocatable unit* whose paths come from a config
file rather than from the repo root. The same unit can be a repo root
**or** a subfolder in a foreign repo — the generator runs identically.

```
Standalone (this repo)             Embedded (foreign repo)
─────────────────────────          ───────────────────────────
repo-root/                         host-repo/
  cosmicmind.config.json             src/ ...          (host code, untouched)
  cosmicmind.mjs       (CLI)         package.json       (host, untouched)
  CLAUDE.md            (contract)    docs-wiki/         <- the CosmicMind unit
  raw/  wiki/  site/                   cosmicmind.config.json
                                       cosmicmind.mjs
                                       CLAUDE.md         (nested contract)
                                       raw/  wiki/  site/
```

- The unit is copied in as **one** subfolder.
- `site/` is **always present but inert in headless mode** (never
  installed). Matches the owner's mental model: "`site/` stays, ignored."
- No nested `node_modules` while headless, because the generator is
  dependency-free.

### `cosmicmind.config.json` (the switch)

Lives at the unit root. The single source of truth for mode + content
location.

```json
{
  "mode": "headless",
  "paths": { "wiki": "wiki", "raw": "raw" },
  "site": { "enabled": false }
}
```

- `mode`: `"headless"` | `"site"` — read by tooling **and** agent.
- `paths`: relative to the config file → the unit knows where its content
  lives regardless of where it sits in the host repo. The generator walks
  **only** these paths, so it never touches the host repo.
- `site.enabled`: flipped to `true` by `add-site`.

Content-scope concerns stay in `wiki/_scope.md`; deployment-mode concerns
live here. The two are deliberately kept separate.

### Agent contract in a foreign repo

The host repo may have its own root `CLAUDE.md`. Claude Code reads nested
`CLAUDE.md` files when working in a subtree, so `docs-wiki/CLAUDE.md`
applies when the agent maintains the wiki. Recommend (document, don't
automate) an optional `@docs-wiki/CLAUDE.md` import line in the host root
contract as a pointer.

## The zero-dependency generator (B2)

Goal: a **single file (`cosmicmind.mjs`) that runs on bare `node` — no
`npm install` in headless mode.**

- Source stays clean TypeScript using the robust libraries
  (`gray-matter`, `github-slugger`).
- A **dev-time esbuild bundle** inlines those deps into one committed,
  dependency-free `cosmicmind.mjs`. Consumers get only this artifact and
  run `node cosmicmind.mjs <cmd>` — zero install.
- `esbuild` is a **dev dependency of this repo only**; the host never
  sees it.
- Chosen over a hand-rolled parser because `wiki/_scope.md` frontmatter
  uses YAML block scalars (`|`) and nested maps/arrays, and the whole
  scope block is passed verbatim into the manifest — too much surface for
  a mini-parser to get right. Bundling also preserves exact `rehype-slug`
  slug fidelity for later Astro activation.
- Trade-off: the committed `.mjs` must be rebuilt after generator
  changes; guarded by a `prepare` script + CI check against stale
  bundles.

### CLI subcommands (one file)

- `manifest` — regenerate sidecars (today's behavior, paths from config).
- `add-site` — activate the Astro layer (see below).
- `check` — lint/health-check (broken links, missing sources),
  mode-aware.

Path resolution: the CLI finds `cosmicmind.config.json` (walking up from
cwd) and resolves `wiki`/`raw` relative to it — identical behavior
standalone vs. embedded.

## The two modes

The mode changes the ceremony around the wiki, not what the wiki is.

| Aspect | `headless` | `site` |
|---|---|---|
| `publish:` flag & auto-publish | **N/A** — no renderer, no draft/published split. Agent neither sets nor checks it. | Publishing rules apply as today (auto-publish when rules pass). |
| Link integrity | still checked (broken cross-refs are real), framed as "internal docs". | "would break on the public site" — as today. |
| `sources:` requirement | optional/recommended, non-blocking. | required before `publish: true`. |
| Sidecars | still generated — they are the **agent's navigation aid**, independent of any website. | additionally read by the Astro renderer. |
| `site/` | present, ignored by the agent (already mandated today). | active. |

Core principle stated at the top of `CLAUDE.md`: **sidecars and
Progressive Disclosure are mode-independent — they exist for the agent,
not for the website.** This is what makes headless meaningful.

### Contract mechanics

- New **Stage 0.5** right after "Read the scope": *Read
  `cosmicmind.config.json` → determine the mode.* All mode-dependent
  sections reference it.
- "Publishing rules" and "Stage 5: Publishing decision" become a
  `site`-only block with a headless note in front.
- The "Things you should NEVER do" list stays mode-independent
  (`raw/processed` immutable, no hand-editing generated JSON, etc.).

### Forward compatibility

`publish:` remains an allowed frontmatter field in headless mode (schema
compatibility) but is not treated as a gate. A headless-maintained wiki
is therefore forward-compatible: activating Astro later requires no
content migration.

## The Astro activation path (`add-site`)

`node cosmicmind.mjs add-site` runs an idempotent sequence:

1. **Precondition** — `site/` present (always is). If `site.enabled`
   already `true`: report and no-op.
2. **Flip mode** — config: `mode → "site"`, `site.enabled → true`.
3. **Bulk publish** — set `publish: true` on every page in `wiki/`
   (surgical single-field edit; do **not** touch `updated:`, to avoid
   spurious change dates).
4. **Health-check (non-blocking)** — run `check` and **warn** instead of
   block: broken internal links (these *would* break on the site),
   missing `sources`. Output "these N pages are now public but have X" —
   still publishes, because that is the stated intent.
5. **Deps hint** — the only place anything is ever installed: print (or
   offer to run) `npm --prefix site install` + `npm run dev`. Astro /
   `node_modules` enters **only here**.
6. **Rebuild manifest** — run `manifest` so sidecars reflect the new
   `publish` flags.

No `disable-site` (YAGNI) — reverting to headless is a one-line `mode`
edit.

### Site layer must also become relocatable

Today `site/` reads the manifest via fixed relative paths, and
`vercel.json`/`.vercelignore` assume repo root. Embedded
(`host/docs-wiki/site/`) those break. Part of this work: feed `site/`'s
manifest resolution from `cosmicmind.config.json` so the site layer also
builds as a subfolder in a foreign repo. Deployment config (`vercel.json`)
stays a standalone/root concern — documented, not automated.

## Changes to this repo

1. **Path decoupling in the generator** — resolve from
   `cosmicmind.config.json` (found by walking up from cwd) instead of
   `import.meta.url`/repo root. Core logic (link extraction, TOC,
   backlinks, tag co-occurrence) unchanged.
2. **CLI shell** — generator becomes a subcommand dispatcher (`manifest`
   / `add-site` / `check`). `manifest` = today's logic; `add-site` +
   `check` new.
3. **Build pipeline** — esbuild dev-dependency; `npm run build:cli`
   bundles `scripts/` → committed dependency-free `cosmicmind.mjs`. A
   `prepare` script + CI check guard against a stale bundle.
4. **`cosmicmind.config.json`** at repo root with `mode: "headless"` as
   the shipped default — a fresh clone starts headless.
5. **`package.json` scripts** — `manifest`/`dev`/`build` call the CLI;
   `dev`/`build` check `mode` and cleanly skip Astro when headless.
   `install:all` stays but is only needed for site mode.
6. **Docs** — README + `wiki/notes/getting-started.md` + a new concept
   page `wiki/concepts/headless-mode.md` (the self-referential demo wiki
   documents the new feature about itself). `CLAUDE.md` gets Stage 0.5 +
   the mode-branched blocks.

## Testing (`node --test`, introduced by this work)

- **Regression golden test:** the bundled `cosmicmind.mjs` produces
  sidecars **identical** to today's tsx generator on the demo wiki, after
  excluding the volatile `manifest.generated` timestamp (and normalizing
  any other non-deterministic fields). The safety anchor for the
  gray-matter/slugger → bundle transition.
- **Slug fidelity:** a table of heading strings → expected slugs, checked
  against `rehype-slug` behavior (guarantees later Astro correctness).
- **Path resolution / embedding smoke:** place the unit in a temp dir with
  unrelated sibling files, run `manifest`, assert **only** the unit
  content is processed (host repo untouched).
- **Mode logic:** `add-site` flips config + sets all `publish: true` +
  health-check warns rather than blocks; `check` finds known broken links.

## Out of scope (YAGNI)

- No npm package / registry publish.
- No `init` scaffolder.
- No `disable-site`.
- No automatic `vercel.json` adjustment for embedding.

## Open questions

None — all resolved during brainstorming.
