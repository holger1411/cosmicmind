---
title: "Headless Mode"
publish: true
type: concept
tags: [architecture, protocol, authoring]
summary: "Run CosmicMind without a website, as documentation inside another project. The website can be added later."
covers: [cosmicmind-config, add-site, mode-switch, embeddable-docs]
aliases: ["Headless CosmicMind", "Docs-only mode"]
created: 2026-05-31
updated: 2026-12-29
sources:
  - type: local
    title: "Headless Mode design spec"
    local_id: "docs/superpowers/specs/2026-05-31-headless-mode-design.md"
    accessed: 2026-05-31
---

**Headless mode** lets a CosmicMind wiki run without its
[Astro](../entities/astro.md) delivery layer: the same inbox-and-Markdown
workflow, the same [manifest-driven retrieval](./manifest-driven-retrieval.md)
and [Progressive Disclosure](./progressive-disclosure-for-machines.md)
sidecars, but no website. It exists so the wiki can be embedded as a
subfolder inside an ordinary code repository and used as an internal,
agent-navigable documentation layer — see the
[LLM-maintained wiki](./llm-maintained-wiki.md) pattern it specialises.

## Quick Reference

- Two operating modes, declared in `cosmicmind.config.json`: `headless` (no website) and `site` (Astro renderer active).
- In headless mode the `publish` flag and all Publishing Rules are **inert**; the sidecars are still generated, for the agent.
- The generator ships as one bundled, dependency-free file (`cosmicmind.mjs`) — headless mode needs no `npm install`.
- Paths resolve from the config, so the same unit works standalone or embedded as a subfolder in a host repo.
- `node cosmicmind.mjs init docs-wiki` creates a headless wiki inside any repository.
- `node cosmicmind.mjs add-site` switches to `site` mode and publishes the wiki, except unreviewed captures and pages with secret-shaped text. `--dry-run` shows the list first.

## The mode switch

A `cosmicmind.config.json` file at the unit root declares the mode
(`headless` or `site`), the content paths, and optionally `site.url`, the
public address, `site.image`, a picture for link previews, and `site.nav`,
the chapters of the sidebar. Tooling and the maintaining agent both read it. Because the
generator resolves its paths from this file (not from a repo root), the
identical unit works as a standalone repo or as a `docs-wiki/` subfolder
in someone else's project, without colliding with the host `package.json`.

## Zero install footprint

The generator ships as a single bundled, dependency-free file,
`cosmicmind.mjs`. In headless mode you run `node cosmicmind.mjs manifest`
with no `npm install` at all — the only layer that ever installs
dependencies is the optional website.

## Becoming a website

Running `node cosmicmind.mjs add-site` marks the pages `publish: true`
(publishing is the explicit intent of the switch), flips the config to
`site` mode, regenerates the sidecars, runs a non-blocking health check, and
prints the two commands that start Astro. Pages written by
[session capture](./session-capture.md) that nobody has reviewed stay drafts,
and so do pages containing something that looks like a secret. Because a
headless wiki is often internal, look at `add-site --dry-run` first;
`--keep-drafts` switches the mode without publishing anything. The renderer
lives in the `site/` folder of the CosmicMind repository; a wiki made with
`init` needs a copy of it before the switch. A headless wiki is forward-compatible:
pages already carry the full frontmatter the renderer expects, so no
content migration is needed.
