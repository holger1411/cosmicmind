# Changelog

## Unreleased

- The home page shows the cover's galaxy in black and white, turning slowly. It is drawn at build time from the titles and summaries of the published pages, and stands still for readers who prefer less motion.
- Fixed: pictures used in drafts and unreviewed pages were copied to the website, unlinked but open to anyone who knew the address.
- Fixed: a local build could reuse old results after a page was withdrawn. Every build now starts from the current pages.
- Five articles of the demo wiki have isometric diagrams, drawn by `npm run diagrams`.

## 2.0.0 (2026-12-29)

The first official release of CosmicMind: a Markdown wiki that an LLM agent maintains, and that it can search without reading all of it.

**[Live demo and documentation](https://cosmicmind-wiki.vercel.app)**

### Get started

```bash
curl -LO https://github.com/holger1411/cosmicmind/releases/latest/download/cosmicmind.mjs
node cosmicmind.mjs init docs-wiki --title "My project"
```

One file, no installation. The CLI needs Node.js 20, the website 22.23.4.

### New since the spring versions

**Start in one command**
- `init` creates a wiki with the agent contract, a scope template and an inbox.
- `find` ranks pages by words, `backlinks` shows what links to a page, `publish` publishes a page only if it passes the rules.
- `check` separates errors from warnings, so it can run in CI.

**Session capture you can trust**
- The agent works on a copy of the wiki, without shell or network. Only additions reach the real one.
- Captured text stays unpublished until a person approves it.
- Known secret formats are redacted before the agent sees a transcript, and again in what it writes.
- Capture never creates files such as `CLAUDE.md` or `AGENTS.md`, which agents would load as instructions.

**A new website**
- A documentation layout in black and white: sidebar with chapters, "On this page", dark mode, phone menu, search with Cmd/Ctrl+K.
- `site.nav` in `cosmicmind.config.json` arranges the chapters. New pages appear without being listed.
- Astro 7. Page content is sanitized, a strict Content-Security-Policy is included for Vercel, and the build fails on broken internal links.
- Link previews, canonical addresses, sitemap and feed.

**Documentation**
- The demo wiki is up to date, with a [guide for the first steps](https://cosmicmind-wiki.vercel.app/notes/getting-started/).

### Upgrading

There were no numbered releases before this one. If you use an earlier copy, replace `cosmicmind.mjs` and run `node cosmicmind.mjs manifest`, then `node cosmicmind.mjs check`. The format of your pages and of the sidecars has not changed, but note:

- **`check` exits with 1 only for errors.** Use `--strict` to fail on warnings as before.
- **Without a command, the CLI prints its help.** It used to run `manifest`; call that by name. Unknown options are now refused.
- **`url` in `sources` must be a web address.** Use `local_id` for files. In site mode this stops the build.
- **The website needs Node.js 22.23.4 or newer.** Replace the `site/` folder as a whole. It no longer uses Tailwind, so your own changes to templates have to be redone.
- **Raw HTML in pages is sanitized.** Scripts, event handlers, iframes and your own CSS classes are removed.

### Known limits

- `capture` works with Claude Code only. The rest of the CLI does not depend on an agent.
- Capture lowers the risks of untrusted transcripts, it does not remove them. Read captured pages before you approve them.
