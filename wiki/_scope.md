---
title: "CosmicMind — Documentation & Demo Wiki"
subject: "This wiki is a self-referential instance of CosmicMind itself. It documents the project's architecture, influences, dependencies, workflows, and usage — and it ships as the demo content that a freshly cloned repo renders out of the box. A reader who walks through the pages learns how CosmicMind works by watching CosmicMind work."
granularity: aggressive

# Default page-type assignment for new content. The agent uses these
# unless a more specific spinoff rule overrides them.
default_types:
  concept: concept       # architectural ideas, patterns, protocols
  person: entity         # inspirations, contributors, maintainers
  tool: entity           # dependencies, adjacent tools, integrations
  framework: entity      # rendering/build frameworks CosmicMind uses
  howto: note            # installation, tutorials, walkthroughs
  feature: topic         # cross-cutting capabilities of the system

# Spinoff rules. CosmicMind docs prefer aggressive splitting: each
# distinct idea gets its own page so it can be linked from any other
# page that mentions it.
spinoff_rules:
  - "Every distinct architectural concept gets its own `concept` page (e.g. Progressive Disclosure, manifest-driven retrieval, the scope-file pattern)."
  - "Every upstream influence (person, paper, gist, blog post) that directly shaped the design gets an `entity` page with the source cited in the frontmatter."
  - "Every major dependency, framework, or integration gets an `entity` page (e.g. Astro, Claude Code, github-slugger)."
  - "How-tos, installation steps, and walkthroughs live in `notes/` — they are meant to be iterated on and don't need the ceremony of entity/concept frontmatter."
  - "Cross-cutting features of the system (e.g. 'AI-friendly manifests', 'auto-publish pipeline') get `topic` pages."
  - "DO NOT create pages about subject-matter content (films, people, events, real-world topics) — that belongs in a derived wiki with its own scope file, not in this meta-wiki."
  - "DO NOT duplicate cosmicmind-plan.md or CLAUDE.md verbatim. Wiki pages should reference those documents, not re-implement them."

# What belongs in this wiki.
in_scope:
  - "CosmicMind's architecture and design decisions (Progressive Disclosure, the manifest, backlinks, TOC sidecars, scope files, auto-publish rules)."
  - "The intellectual lineage: Karpathy's LLM Wiki gist, prior art in LLM-maintained knowledge bases, static-site-generator thinking from the Astro world."
  - "The project's runtime stack: Astro, TypeScript, tsx, github-slugger, gray-matter."
  - "The agent contract (CLAUDE.md) and how a maintaining LLM reads it."
  - "Installation, usage, deployment, and workflow walkthroughs."
  - "Design rationales that ARE NOT yet written down in cosmicmind-plan.md (the wiki is allowed to document drift and new ideas)."

# What does NOT belong here.
out_of_scope:
  - "Subject-matter content — films, people, historical events, scientific concepts. This is a meta-wiki about the tool itself; instance wikis go in separate repositories with their own scope files."
  - "Political, personal, or promotional material."
  - "Anything you would not want a new user of CosmicMind to see the moment they run `npm run dev` for the first time."

# What to do with out-of-scope material.
on_out_of_scope: drop

# Tag conventions for a documentation wiki.
tag_namespace_hint: |
  Tags should function as facets of a documentation site, not as
  subject-matter categories.

  Page-kind:    concept, architecture, pattern, protocol, workflow,
                howto, reference, background
  Topical:      progressive-disclosure, llm-agent, static-site,
                manifest, scoping, publishing, authoring
  Lineage:      influence, prior-art
  Stack:        astro, typescript, node, markdown, frontmatter

  AVOID meta-generic tags like `docs`, `project`, `readme` — every
  page in this wiki is one of those by definition.

# Optional: how aggressively to suggest new pages that don't exist yet.
proactive_suggestion: high

# Lead-paragraph principle: same as the action-cinema demo had.
lead_paragraph_principle: |
  Every page's first paragraph must be a self-contained "scan" that
  surfaces what the page is about and names its primary cross-
  references via inline links. A reader should recognise the role of
  the page in one paragraph without scrolling. For a docs wiki this
  matters double: most visitors will scan rather than read.
---

# Scope of the CosmicMind Documentation Wiki

This wiki is the demo content that ships with CosmicMind. It is also
the **project's own documentation site** — the two roles are one and
the same. Every page in this wiki is either about an idea that shaped
CosmicMind (Progressive Disclosure, the manifest, scope files), about
a person or project in its lineage (Andrej Karpathy's gist, Astro,
Claude Code), or about how to actually use it (installation,
publishing rules, agent workflow).

If you cloned this repo and ran `npm run dev`, the pages you are
reading right now are what rendered. This wiki is the system
demonstrating itself.

## What "aggressive granularity" means here

Unlike a catalog wiki ("one page per film"), this documentation wiki
uses **aggressive** granularity: each distinct idea gets its own
page so that it can be linked from any other page that mentions it.
A concept like "Progressive Disclosure for Machines" is not a
paragraph inside a larger architecture page — it is a page of its
own, linked from everywhere it comes up.

## How to fork this into a real content wiki

The intended pattern is:

1. Fork this repo.
2. Replace `wiki/_scope.md` with your own scope declaration — what
   the wiki is about, what granularity it uses, what belongs in it.
3. Delete or archive the demo pages in `wiki/entities/`,
   `wiki/concepts/`, `wiki/topics/`, and `wiki/notes/`.
4. Drop new sources into `raw/inbox/` and let an LLM agent (Claude
   Code, via `CLAUDE.md`) process them against your new scope.
5. Run `npm run manifest` → `npm run dev` and watch the wiki grow.

The demo you are reading is one such fork done the other way around:
instead of replacing the scope with an external subject, it points
the scope back at the tool itself.

## Editing this file

This file is normative. The agent reads it as **Stage 0** of every
ingest operation, before the manifest. Change it when the wiki's
intent changes; existing pages will not auto-update, but new work
will follow the new rules.
