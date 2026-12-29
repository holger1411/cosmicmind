---
source_type: url
original_title: "LLM Wiki (Andrej Karpathy, GitHub Gist): second reading"
original_url: "https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f"
original_author: "Andrej Karpathy"
original_date: 2026-04-04
processed_date: 2026-12-29
fetch_method: web fetch of the gist, GitHub API for its comments
---

# The gist, read again

Corrects the capture of 2026-04-08, which mixed the gist with the comments
below it.

**In the gist itself**

- Three layers: raw sources, the wiki, the schema ("e.g. CLAUDE.md for Claude
  Code or AGENTS.md for Codex").
- Operations: ingest, query, lint.
- Two special files: `index.md` (a catalogue with one line per page, read
  first when answering) and `log.md` (chronological). The index "works
  surprisingly well at moderate scale (~100 sources, ~hundreds of pages)".
- Beyond that size it suggests proper search and names qmd, a local search
  engine for Markdown files with a CLI and an MCP server.
- Precedents: fan wikis like Tolkien Gateway, and Vannevar Bush's Memex (1945).
- "The wiki is a persistent, compounding artifact."
- "The LLM does all the grunt work — the summarizing, cross-referencing,
  filing, and bookkeeping that makes a knowledge base actually useful over
  time."

**Only in the comments, posted by their authors**

- sage-wiki (5 April 2026), Quicky Wiki (7 April), SwarmVault (7 April),
  codesight (7 April), llm-context-base (8 April).
- Confidence scores for claims: a feature of such projects, not part of the
  gist.
