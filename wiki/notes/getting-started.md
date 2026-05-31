---
title: "Getting Started with CosmicMind"
publish: true
type: note
tags: [howto, workflow, installation, reference]
summary: "Install, run, and produce your first wiki page — the five minutes from git clone to an agent editing your content."
covers:
  - npm-install-all
  - npm-run-manifest
  - npm-run-dev
  - first-scope-file
  - first-ingest
  - agent-setup
  - production-build
aliases:
  - "Installation"
  - "Quickstart"
created: 2026-04-08
updated: 2026-05-31
---

Start here if you have just cloned CosmicMind and want to go from
an empty repo to a working wiki maintained by an LLM agent. The
full architectural picture is in the
[CosmicMind topic page](../topics/cosmicmind.md); this note is the
operational walkthrough.

## Prerequisites

- **Node.js 20+** (the Astro 6 site requires a modern Node).
- **npm** (or a compatible package manager — CosmicMind is tested
  with npm).
- An **LLM agent** with file-level tool use. The reference
  implementation is [Claude Code](../entities/claude-code.md); any
  agent that can read `CLAUDE.md` and call comparable tools will
  work.

## Installation

```bash
git clone <your-fork-url> my-wiki
cd my-wiki

# Installs the root dependencies AND the Astro site's dependencies.
npm run install:all
```

The project has two `package.json` files: one at the root (for the
manifest generator and shared scripts) and one in `site/` (for the
Astro renderer). The `install:all` script handles both.

## First run

```bash
npm run manifest   # regenerate _manifest.json, _backlinks.json, _toc.json
npm run dev        # start the Astro dev server at http://localhost:4321
```

Open <http://localhost:4321> in your browser. You should see the
demo wiki pages — this documentation.

## Scripts reference

The root `package.json` exposes four scripts:

| Script | What it does |
|---|---|
| `npm run install:all` | Installs root + `site/` dependencies in one step. |
| `npm run manifest` | Runs `scripts/generate-manifest.ts`, which (re)creates `wiki/_manifest.json`, `wiki/_backlinks.json`, and `wiki/_toc.json`. Safe to run any time. |
| `npm run dev` | Regenerates the manifest and starts the Astro dev server on port 4321. |
| `npm run build` | Regenerates the manifest and runs the Astro production build. Outputs to `site/dist/`. |
| `npm run preview` | Serves the production build locally for testing. |

## Replacing the demo with your own content

The demo wiki is a self-referential documentation of CosmicMind.
To make it *your* wiki:

### 1. Rewrite `wiki/_scope.md`

This is the most important step. Open `wiki/_scope.md` and replace
its frontmatter and body with a declaration of what your wiki is
about. The schema is documented in the
[scope-file pattern concept page](../concepts/scope-file-pattern.md).

At minimum you need:

- `title` — your wiki's name
- `subject` — one paragraph on what it covers
- `granularity` — `catalog`, `aggressive`, or a custom string
- `in_scope` / `out_of_scope` — bullet lists

### 2. Archive or delete the demo pages

The demo lives in:

- `wiki/entities/` — Karpathy, Astro, Claude Code
- `wiki/concepts/` — Progressive Disclosure, the LLM-maintained wiki
  pattern, manifest-driven retrieval, the scope-file pattern
- `wiki/topics/cosmicmind.md` — the project overview
- `wiki/notes/getting-started.md` — this file
- `raw/processed/2026-04-08-karpathy-llm-wiki-gist.md` — the one
  demo source

You can delete these outright (simplest) or move them to a
`demo-archive/` directory outside `wiki/` if you want to keep them
as examples without rendering them.

### 3. Start ingesting

Drop your first source into `raw/inbox/`:

```bash
# Example: a URL stub
echo "https://en.wikipedia.org/wiki/<your-topic>" > raw/inbox/first-source.md
```

Then tell your agent (Claude Code) to ingest it:

> *"Process the inbox."*

The agent will:

1. Read `wiki/_scope.md` (Stage 0).
2. Fetch the source and save a capture in `raw/processed/`.
3. Scan the (empty) manifest (Stage 1).
4. Propose new pages.
5. Write the pages with `publish: true` (if your scope rules are
   set up for auto-publish) or `false` (if not).
6. Run `npm run manifest`.
7. Append a log entry to `wiki/log.md`.

## Headless vs. site mode

CosmicMind ships in **headless** mode by default: the inbox, Markdown,
and JSON sidecars all work without installing or running a website.
You can embed the wiki as a subfolder inside any project and use it
purely as an AI-navigable documentation layer. When you are ready to
publish, run `npm run add-site` to activate the Astro renderer.
See [Headless mode](../concepts/headless-mode.md) for the full picture.

## Setting up the agent

If you are using Claude Code:

1. Make sure `CLAUDE.md` is present in the project root.
2. Launch Claude Code from the project root: `claude-code`.
3. The session will load `CLAUDE.md` as normative context.
4. You can now ask the agent to "ingest the inbox," "add a page
   about X," "lint the wiki for broken links," etc.

If you are using a different agent, you will need to either
rewrite `CLAUDE.md` for your agent's tool vocabulary or make sure
the agent has comparable file-level tool use (read, write, grep,
bash).

## Publishing your wiki

The Astro build in `site/` produces a standard static site that
can be hosted on:

- **Vercel** — `vercel.json` is included; point Vercel at the repo
  and it will run `npm run build`.
- **Netlify** — use `npm run build` as the build command and
  `site/dist/` as the publish directory.
- **GitHub Pages** — run `npm run build` in CI and publish
  `site/dist/`.
- **Any static host** — `site/dist/` is just HTML, CSS, and
  optionally some JS.

The `.vercelignore` file in the repo root keeps `raw/`, `planning/`,
and other non-render content out of the deploy.

## Common issues

### The manifest is empty

You forgot to run `npm run manifest`. The sidecars are generated,
not hand-written, so they don't exist until you run the script.

### The site renders but links are broken

Check that your outgoing Markdown links use relative paths
(`./other-page.md`, `../concepts/foo.md`) rather than Obsidian
wikilinks (`[[other-page]]`). The remark plugin in
`site/src/lib/remark-rewrite-links.mjs` only handles relative
Markdown links.

### The agent keeps proposing out-of-scope pages

Your `wiki/_scope.md` is probably too vague. Add more concrete
`out_of_scope` examples and set `on_out_of_scope: drop` if you
don't want the agent to ask about every borderline case.

## Next reading

- The [CosmicMind topic page](../topics/cosmicmind.md) — the full
  architectural picture.
- [Progressive Disclosure for Machines](../concepts/progressive-disclosure-for-machines.md)
  — how the agent navigates the wiki without reading everything.
- The [scope-file pattern](../concepts/scope-file-pattern.md) —
  how `_scope.md` governs every ingest decision.
- `CLAUDE.md` — the full agent contract, for when you want to
  understand or edit the agent's behaviour.
- `cosmicmind-plan.md` — the complete architectural rationale.
