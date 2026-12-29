# Contradictions Ledger

Authored (never generated) ledger of factual conflicts found during
ingest or maintenance. Conflicts are parked here and surfaced to the
user — never resolved by silently overwriting a page. Resolving an
entry is always a user decision. Resolved entries stay here as a
record; do not delete them.

## Entry format

```
### <short title>
- **Pages involved:** [Page A](entities/a.md), [Page B](concepts/b.md)
- **Conflict:** <what each side claims, one line per side>
- **Status:** open | resolved
- **Resolution:** <if resolved: what was decided, and when>
```

---

### Which projects the LLM Wiki gist mentions
- **Pages involved:** [Andrej Karpathy](entities/andrej-karpathy.md)
- **Conflict:** The page and the capture of 2026-04-08 said that the gist
  names SwarmVault, sage-wiki, quicky-wiki, llm-context-base and codesight.
  The gist names only qmd; the projects were presented by their authors in the
  comments below it.
- **Status:** resolved
- **Resolution:** 2026-12-29, page corrected during the content update the
  owner asked for. Checked against the gist and the dates of its comments, see
  `raw/processed/2026-12-29-karpathy-llm-wiki-gist-recheck.md`.

_No open contradictions._
