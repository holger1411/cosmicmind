import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Structured source-citation schema.
// Zod 4: z.url() replaces z.string().url(); other validators stay stable.
const sourceSchema = z.object({
  type: z.enum(['url', 'paper', 'book', 'local', 'video', 'other']).optional(),
  title: z.string(),
  url: z.url().optional(),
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
    // Ignore `log.md` (append-only human-readable log, no frontmatter)
    // and any file starting with an underscore (auto-generated).
    pattern: ['**/*.md', '!log.md', '!_*.md', '!**/_*.md'],
    // Relative to the site/ project root (NOT to src/).
    base: '../wiki',
  }),
  schema: z.object({
    // Core identifying fields
    title: z.string(),
    publish: z.boolean().default(false),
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
