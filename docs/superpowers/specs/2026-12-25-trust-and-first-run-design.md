# Trust and first run: design

**Date:** 2026-12-25
**Status:** Implemented
**Inputs:** own audit, plus two independent read-only reviews (Gemini, Codex)
that were given the code but none of our conclusions. Every claim adopted
below was reproduced before it was fixed. Two more rounds reviewed the result.

## Problem

The retrieval idea works. What surrounds it could not be trusted:

| Promise | What actually happened |
|---|---|
| `add-site`, then build, renders the demo | Build aborted: relative `sources[].url` values failed the site's own schema |
| Clone into `my-wiki` (README) | Every internal link became `/wiki/...` and returned 404 |
| Tags and search on the site | No tag route existed; the search index was built but had no UI |
| Capture never loses good work | Deletions by the agent were ignored, binaries were corrupted, files a human added meanwhile were deleted, and `paths.wiki: docs/wiki` discarded every captured page |
| Secrets never reach the wiki | `sk-ant-…`, `sk-proj-…` and ten other common formats passed through |
| Markdown pages are data | Frontmatter opened with `---js` was **executed** by `find`, `check` and `manifest` |
| `check` is a health gate | Failed on a fresh clone because of false positives, and exited 1 for advisory notes |

## Decisions

1. **Foundation before features.** No vector store, MCP server, graph view,
   daemon or always-on capture hook. Both reviewers advised against them too.
2. **One Markdown interpretation.** A real CommonMark parser (micromark via
   `mdast-util-from-markdown`) is bundled into the CLI and shared by TOC,
   links, sections and the contradictions count. Five separate regex bugs had
   this one cause. Users still install nothing.
3. **Frontmatter is passive YAML.** `gray-matter` is replaced by `js-yaml`;
   the bundle no longer contains an evaluating parser. One unreadable page is
   reported by name and no longer takes down every command.
4. **Capture works on a copy.** The agent runs in a temporary directory with
   file tools only. The wrapper then applies what it can prove safe: new
   Markdown pages, and text appended to the end of existing ones. The live
   repository is never snapshotted, restored or cleaned up.
5. **Unreviewed text is never public.** Captured pages are forced to
   `publish: false`, and the site drops everything below the capture marker.
   A human approves by deleting `captured: auto` or the marker.
6. **`add-site` still publishes the wiki.** That is the owner's documented
   decision, and `new` scaffolds `publish: false`, so preserving flags would
   produce an empty site. It now holds back unreviewed captures and pages
   with secret-shaped text (resetting their flag if it was already on), lists
   every page that will be public, and gains a working
   `--dry-run` and `--keep-drafts`. (Both reviewers wanted no bulk publish.)
7. **`check` has severities.** Errors exit 1; advisory findings exit 0
   unless `--strict` is given.
8. **`find` never trusts a cached index for facts.** Frontmatter is read
   fresh from every page. Headings and backlink counts, which need the slow
   Markdown parse, come from the sidecars as long as the page's word count
   still matches and no page was added or removed. Measured on 1012 pages: 0.33 s, against 2.3 s for parsing
   everything. The gap this leaves: a heading reworded without changing the
   number of words is found under its old text until `manifest` runs.
9. **`init` creates a unit.** Deleting fifteen demo pages by hand was the
   previous way to start.
10. **Astro 7, with the remark/rehype pipeline.** The new native Markdown
    processor would need the link, capture and sanitizing plugins rewritten.
11. **The demo repository runs in site mode.** It is deployed, and new wikis
    come from `init`, so nobody inherits the mode by cloning.

## Known limits

- The secret filter reduces risk; it cannot prove the absence of secrets.
- The agent's file tools are confined by Claude Code's permission system, not
  by an operating-system sandbox.
