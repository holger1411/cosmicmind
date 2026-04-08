# /raw — Immutable source material

This directory holds the original sources that the agent ingests into
`wiki/`. Nothing in here is served on the deployed site — `/raw` is
excluded from the Vercel build via `.vercelignore`.

## Layout

- **`inbox/`** — New sources the agent has not yet processed. Drop URL
  stubs, PDFs, Markdown clippings, or any other file here.
- **`processed/`** — Sources the agent has already turned into wiki
  pages. Append-only: the agent never modifies or deletes existing files.

## Conventions

A URL stub looks like `raw/inbox/2026-04-08-article.url` and contains
just the URL on one line. The agent will fetch it, extract the content,
and move a cleaned Markdown version to `raw/processed/`.
