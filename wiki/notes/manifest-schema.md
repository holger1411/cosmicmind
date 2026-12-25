---
title: "Manifest Schema Reference"
publish: true
type: note
tags: [reference, manifest, architecture]
summary: "Field-by-field reference for wiki/_manifest.json — what the generator produces, why each field exists, and how agents are expected to use it."
covers:
  - manifest-command
  - site-stats
  - page-fields
  - tag-cooccurrence
  - scope-block
aliases:
  - "_manifest.json schema"
created: 2026-04-08
updated: 2026-12-25
---

This note is a reference for `wiki/_manifest.json` — the generated
JSON index that drives
[manifest-driven retrieval](../concepts/manifest-driven-retrieval.md)
and Stage 1 of [Progressive Disclosure](../concepts/progressive-disclosure-for-machines.md).
It is written by `node cosmicmind.mjs manifest`; you should never
hand-edit the manifest.

## Top-level shape

```jsonc
{
  "$schema": "https://cosmicmind-wiki.vercel.app/manifest.schema.json",
  "generated": "2026-04-08T…",
  "site":  { "title": …, "description": …, "url": … },
  "scope": { /* the full wiki/_scope.md frontmatter, inlined */ },
  "stats": { "total_pages": …, "published": …, "drafts": …,
             "total_words": …, "tag_count": … },
  "pages": [ /* page entry objects */ ],
  "tags":  { /* tag entry objects keyed by tag name */ }
}
```

### `site`

Pulled from `wiki/_scope.md` (title, subject) so the Astro build
can render a consistent header/footer without duplicating config.

### `scope`

The full frontmatter of `wiki/_scope.md`, inlined. This is how
downstream consumers — including the agent — get at the wiki's
declared granularity, in-scope rules, and tag hints without a
separate YAML parse step.

### `stats`

Aggregate counts used for dashboard-style overviews and as a
coarse growth/health signal.

## Page entry

Each entry in the `pages[]` array looks like:

```jsonc
{
  "id": "entities/astro",             // stable path, no .md extension
  "title": "Astro",
  "type": "entity",                   // entity | concept | topic | note
  "tags": ["tool", "static-site"],
  "summary": "Content-focused web framework…",
  "covers": ["content-collections", "islands-architecture", …],
  "aliases": ["Astro.js", "AstroJS"],
  "created": "2026-04-08",
  "updated": "2026-04-08",
  "word_count": 612,
  "heading_count": 5,
  "backlink_count": 4,
  "has_sources": true,
  "publish": true
}
```

| Field | Source | Why it's in the manifest |
|---|---|---|
| `id` | File path | Stable identifier for cross-references |
| `title` | Frontmatter | Human-readable scan label |
| `type` | Frontmatter | Coarse category; drives directory placement |
| `tags` | Frontmatter | Facet-level discovery signal |
| `summary` | Frontmatter | The one sentence that sells the page |
| `covers` | Frontmatter | Fine-grained sub-concept match surface |
| `aliases` | Frontmatter | Alternative names the page should match |
| `created` / `updated` | Frontmatter | Freshness signal |
| `word_count` | Body scan | Depth signal |
| `heading_count` | Body scan | Structural depth — drives Stage 2 decision |
| `backlink_count` | Generator | How connected the page is to the rest of the wiki |
| `has_sources` | Frontmatter check | Whether the page has citable sources |
| `publish` | Frontmatter | Whether the page is live on the rendered site |
| `captured` | Frontmatter | Present (`true`) only while a [captured page](../concepts/session-capture.md) awaits review |

The first six fields come directly from the page's YAML frontmatter.
`word_count` and `heading_count` are computed by reading the body
once at generation time. `backlink_count` comes from the separately
generated `_backlinks.json`.

## Tag entry

Each entry in the `tags` object looks like:

```jsonc
"progressive-disclosure": {
  "count": 5,               // how many pages carry this tag
  "related": ["architecture", "llm-agent", "protocol"]
}
```

`related` lists up to five tags that most often appear on the same
pages, the most frequent first. This is how an agent
can expand a query like "pages about `progressive-disclosure`"
into "pages about `progressive-disclosure` OR closely related
topics" without any additional reads.

## Regeneration

```bash
node cosmicmind.mjs manifest
```

The command reads every `.md` file under `wiki/`, parses its YAML
frontmatter and its headings and links, and updates three sidecar files:

- `wiki/_manifest.json`
- `wiki/_backlinks.json`
- `wiki/_toc.json` (see [TOC sidecar reference](./toc-sidecar.md))

All three are tracked as `linguist-generated` in `.gitattributes`
so they don't clutter PR diffs. A file is only written when its content
changed, so running the command twice leaves git clean. A page with
unreadable frontmatter is reported by name and indexed under its id.

## Never hand-edit

The manifest is a derived artefact. Hand-editing it will not
change the agent's behaviour on any subsequent operation that runs
the `manifest` command — the file will just be overwritten. If you
want to change what the manifest contains, edit
`scripts/lib/manifest.ts`.

## Connections

- The manifest is consumed by
  [manifest-driven retrieval](../concepts/manifest-driven-retrieval.md).
- It is Stage 1 of the
  [Progressive Disclosure loading protocol](../concepts/progressive-disclosure-for-machines.md).
- Its companion sidecars are `_backlinks.json` and
  [`_toc.json`](./toc-sidecar.md).
