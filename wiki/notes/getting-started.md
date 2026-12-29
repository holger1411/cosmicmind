---
title: "Getting Started with CosmicMind"
publish: true
type: note
tags: [howto, workflow, installation, reference]
summary: "Create your own wiki with one command, add a first source, and run this demo as a website."
covers:
  - npm-install-all
  - init-command
  - npm-run-dev
  - first-scope-file
  - first-ingest
  - agent-setup
  - production-build
aliases:
  - "Installation"
  - "Quickstart"
created: 2026-04-08
updated: 2026-12-29
---

There are two ways to start: create an empty wiki inside a project you
already have, or clone the repository and look at this demo. The full
architectural picture is in the
[CosmicMind topic page](../topics/cosmicmind.md); this note is the
operational walkthrough.

## Prerequisites

- **Node.js 20+** for the CLI, **22.23.4+** for the website.
- An **LLM agent** with file-level tool use. The reference
  implementation is [Claude Code](../entities/claude-code.md); any
  agent that can read `CLAUDE.md` and call comparable tools will
  work.

## Your own wiki

The CLI is one file without dependencies. In your project:

```bash
curl -LO https://github.com/holger1411/cosmicmind/releases/latest/download/cosmicmind.mjs
node cosmicmind.mjs init docs-wiki --title "My project"
```

This creates `docs-wiki/` with the agent contract (`CLAUDE.md`), an empty
wiki, an inbox, and its own copy of the CLI. Nothing existing is
overwritten. You can delete the downloaded file afterwards.

### 1. Describe the wiki

This is the most important step. Open `wiki/_scope.md` and replace
the TODOs: what the wiki is about, and examples of what belongs in it
and what does not. The schema is documented in the
[scope-file pattern concept page](../concepts/scope-file-pattern.md).

### 2. Ingest a first source

```bash
echo "https://en.wikipedia.org/wiki/<your-topic>" > raw/inbox/first-source.md
```

Then start your agent in the folder and say *"Process the inbox."* The
agent reads the scope, saves a capture in `raw/processed/`, looks for
related pages, and proposes changes. After your confirmation it writes the
pages, regenerates the sidecars, and appends to `wiki/log.md`. The
[ingest workflow](./ingest-workflow.md) describes each step.

### 3. Keep what sessions decide

`node cosmicmind.mjs capture --transcript <file>` proposes pages from a
finished agent session. See [session capture](../concepts/session-capture.md).

## This demo as a website

```bash
git clone https://github.com/holger1411/cosmicmind
cd cosmicmind
npm run install:all   # root and site/ dependencies
npm run dev           # http://localhost:4321
```

This repository runs in site mode. A wiki made with `init` starts in
[headless mode](../concepts/headless-mode.md) and has no website until you
switch it on with `add-site`.

## Commands

`node cosmicmind.mjs --help` lists everything. The ones used daily:

| Command | What it does |
|---|---|
| `find <words>` | Pages that match, best first |
| `section <page> [slug]` | One section, or the list of sections |
| `backlinks <page>` | What links to a page |
| `new <type> <slug>` | Scaffold a page |
| `manifest` | Regenerate the sidecars |
| `check` | Health check; fails on defects, warns about the rest |

## Setting up the agent

If you are using Claude Code:

1. Make sure `CLAUDE.md` is present in the project root.
2. Launch Claude Code from the wiki's folder: `claude`.
3. The session will load `CLAUDE.md` as normative context.
4. You can now ask the agent to "ingest the inbox," "add a page
   about X," "lint the wiki for broken links," etc.

Many other agents, such as Codex, look for `AGENTS.md`. Give them the same
contract with `ln -s CLAUDE.md AGENTS.md`. They need comparable tools: read,
write, search, and run commands.

## Arranging the website

New pages appear in the sidebar on their own, grouped by type. To put them in
an order that suits your readers, name chapters in `cosmicmind.config.json`:

```json
{
  "site": {
    "nav": [
      { "title": "Start", "pages": ["notes/getting-started"] },
      { "title": "Concepts", "pages": [
        { "page": "concepts/scope-file-pattern", "label": "Scope file" }
      ] }
    ]
  }
}
```

The first page of the first chapter becomes the button on the home page. Pages
you do not list stay grouped by type below, and drafts never appear.
`"repo"` next to `"nav"` adds a link to your repository.

## Publishing your wiki

Set the public address in `cosmicmind.config.json`
(`"site": { "url": "https://…" }`) so that the feed links to it. The Astro
build in `site/` then produces a standard static site, and fails if any
internal link in it is broken. It can be hosted on:

- **Vercel** — `vercel.json` is included; point Vercel at the repo
  and it will run `npm run build`.
- **Netlify** — use `npm run build` as the build command and
  `site/dist/` as the publish directory.
- **GitHub Pages** — run `npm run build` in CI and publish
  `site/dist/`.
- **Any static host** — `site/dist/` is just HTML, CSS, and
  optionally some JS.

`vercel.json` in the repo root holds the build settings for Vercel. Only the
built site is served; `raw/` is used during the build to check links.

## Common issues

### `check` or `manifest` says a page is unreadable

Its frontmatter is not valid YAML, most often because of an unquoted
colon in a title. The message names the page and the line.

### A link shows up as plain text on the website

The target is a draft or a file the site does not serve. `check` lists
such links in site mode. Obsidian wikilinks (`[[other-page]]`) are not
supported; use relative Markdown links (`../concepts/foo.md`).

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
