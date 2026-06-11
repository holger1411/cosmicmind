---
title: "Headless Mode"
publish: false
type: concept
tags: [architecture, protocol, authoring]
summary: "CosmicMind's two operating modes — an embeddable headless docs layer and the optional Astro website — selected by cosmicmind.config.json."
covers: [cosmicmind-config, add-site, mode-switch, embeddable-docs]
aliases: ["Headless CosmicMind", "Docs-only mode"]
created: 2026-05-31
updated: 2026-06-11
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
- `npm run add-site` switches to `site` mode: flips every page to `publish: true`, runs a non-blocking health check, regenerates sidecars.

## The mode switch

A `cosmicmind.config.json` file at the unit root declares the mode
(`headless` or `site`), the content paths, and whether the site layer is
enabled. Tooling and the maintaining agent both read it. Because the
generator resolves its paths from this file (not from a repo root), the
identical unit works as a standalone repo or as a `docs-wiki/` subfolder
in someone else's project, without colliding with the host `package.json`.

## Zero install footprint

The generator ships as a single bundled, dependency-free file,
`cosmicmind.mjs`. In headless mode you run `node cosmicmind.mjs manifest`
with no `npm install` at all — the only layer that ever installs
dependencies is the optional website.

## Becoming a website

Running `npm run add-site` flips the config to `site` mode, marks every
page `publish: true` (publishing is the explicit intent of the switch),
runs a non-blocking health check, regenerates the sidecars, and prints
the two commands that start Astro. A headless wiki is forward-compatible:
pages already carry the full frontmatter the renderer expects, so no
content migration is needed.
