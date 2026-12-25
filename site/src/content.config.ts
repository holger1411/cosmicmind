import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// `cosmicmind check` reports violations of this schema before a build does
// (schemaIssues in scripts/lib/frontmatter.ts). Keep the two in step.

// Structured source-citation schema.
// Zod 4: z.url() replaces z.string().url(); other validators stay stable.
const sourceSchema = z.object({
  type: z.enum(['url', 'paper', 'book', 'local', 'video', 'other']).optional(),
  title: z.string(),
  // Web addresses only. z.url() alone would accept `javascript:`.
  url: z.url({ protocol: /^https?$/ }).optional(),
  authors: z.array(z.string()).optional(),
  year: z.number().int().optional(),
  venue: z.string().optional(),
  accessed: z.coerce.date().optional(),
  // Reference to a file under raw/processed/, for traceability
  local_id: z.string().optional(),
  doi: z.string().optional(),
  isbn: z.string().optional(),
});

const wiki = defineCollection({
  loader: glob({
    // The same files and ids as walkMarkdownFiles() and pageId() in
    // scripts/lib/manifest.ts. A page that only one side knows would escape
    // the checks that `check`, `publish` and `add-site` make.
    pattern: ['**/*.md', '!log.md', '!**/_*.md', '!**/_*/**', '!**/assets/**'],
    // Astro's default would take a `slug` from the frontmatter instead.
    generateId: ({ entry }) => entry.replace(/\.md$/, ''),
    // Set by astro.config.mjs from cosmicmind.config.json.
    base: process.env.COSMICMIND_WIKI_DIR,
  }),
  schema: z.object({
    // Core identifying fields
    title: z.string(),
    publish: z.boolean().default(false),
    // 'auto' while a page written by `cosmicmind capture` awaits review.
    captured: z.unknown().optional(),
    type: z.enum(['entity', 'concept', 'topic', 'note']).optional(),

    // Discovery signals (manifest + feed)
    tags: z.array(z.string()).optional(),
    summary: z.string().max(200).optional(),
    covers: z.array(z.string()).optional(),
    aliases: z.array(z.string()).optional(),

    // Temporal metadata
    created: z.coerce.date().optional(),
    updated: z.coerce.date().optional(),

    // Attribution
    author: z.string().optional(),
    sources: z.array(sourceSchema).optional(),
  }),
});

export const collections = { wiki };
