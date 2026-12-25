---
title: "TOC Sidecar Reference"
publish: true
type: note
tags: [reference, manifest, architecture, toc]
summary: "Format and use of wiki/_toc.json — per-page heading index powering Stage 2 of Progressive Disclosure."
covers:
  - per-page-toc
  - heading-slugs
  - github-slugger
  - rehype-slug-match
  - section-targeted-read
aliases:
  - "_toc.json"
created: 2026-04-08
updated: 2026-12-25
---

`wiki/_toc.json` is the per-page heading index that powers
**Stage 2** of [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md).
It lets the agent decide — without loading any body text — whether
a candidate page has sections that match what the query is
actually about.

## Shape

```jsonc
{
  "entities/astro": [
    { "level": 2, "slug": "why-astro", "text": "Why Astro…" },
    { "level": 2, "slug": "how-cosmicmind-uses-astro", "text": "How CosmicMind uses Astro" },
    { "level": 2, "slug": "version", "text": "Version" },
    { "level": 2, "slug": "connections", "text": "Connections" }
  ],
  "concepts/progressive-disclosure-for-machines": [
    { "level": 2, "slug": "the-three-stages", "text": "The three stages" },
    { "level": 3, "slug": "stage-0-read-the-scope-always-first", "text": "Stage 0 — Read the scope (always first)" },
    …
  ]
}
```

Keys are page `id`s (the same identifiers used in the manifest).
Values are ordered arrays of heading objects, each with:

- **`level`** — 2, 3 or 4. The page title is level 1 and lives in the
  frontmatter; deeper levels are too fine to navigate by.
- **`slug`** — the URL anchor slug, produced with `github-slugger`.
- **`text`** — the rendered heading text.

## Slug compatibility with the rendered site

The generator uses [`github-slugger`](https://www.npmjs.com/package/github-slugger)
to produce slugs identical to what `rehype-slug` generates during
the Astro build. This means:

1. An agent can construct in-page URLs like
   `https://your-wiki.example.com/concepts/progressive-disclosure-for-machines/#the-three-stages`
   without running the build.
2. Cross-references that include fragment identifiers don't break
   between the raw Markdown and the rendered site.

## How the agent uses it

For each candidate page from Stage 1, the agent looks up its TOC
in `_toc.json` and makes one of three decisions:

- **Drop** — none of the headings match what the agent is looking
  for. The body is never loaded.
- **Section-targeted read** — one specific heading is exactly
  what's needed. The agent notes the slug and has the CLI cut out just
  that section: `node cosmicmind.mjs section entities/astro version`.
- **Full body read** — the page is broadly relevant. The agent
  will read the whole file in Stage 3.

The distinction between dropping and section-targeted reading is
the whole reason the TOC sidecar exists. Without it, the agent
would have to load the full body of every candidate just to find
out whether it was worth reading — defeating the purpose of
[Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md).

## Size at scale

- **< 500 pages:** ~30K tokens for the full `_toc.json`. Fits
  comfortably in context; the agent loads it whole.
- **500–2000 pages:** ~100K tokens. Still fits for large-context
  models, but asking per page is cheaper:
  ```bash
  node cosmicmind.mjs section entities/astro
  ```
- **2000+ pages:** The agent only asks per page.

## Regeneration

`_toc.json` is regenerated together with `_manifest.json` and
`_backlinks.json` every time you run `node cosmicmind.mjs manifest`. It is
not hand-editable — edit Markdown headings in the `wiki/` files
instead.

## Connections

- Consumed by the agent in Stage 2 of
  [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md).
- Companion sidecar to
  [`_manifest.json`](./manifest-schema.md).
- Produced by the CLI (`scripts/lib/manifest.ts`), which reads Markdown
  with a CommonMark parser, so headings inside code blocks do not count.
